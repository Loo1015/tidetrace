import { describe, expect, it } from 'vitest';
import {
  formatGps,
  parseExif,
  parseExifDate,
  parseExifFromBuffer,
  parseExifMany,
  resolvePlace,
} from '../src/index.ts';

interface SyntheticTiffOptions {
  littleEndian: boolean;
  dateTimeOriginal?: string;
  make?: string;
  model?: string;
  orientation?: number;
  gps?: {
    latRef: 'N' | 'S';
    latDms: [number, number, number];
    lngRef: 'E' | 'W';
    lngDms: [number, number, number];
  };
}

function buildSyntheticTiff(opts: SyntheticTiffOptions): Uint8Array {
  const le = opts.littleEndian;
  const buf = new ArrayBuffer(2048);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // TIFF Header
  view.setUint16(0, le ? 0x4949 : 0x4d4d, false);
  view.setUint16(2, 0x002a, le);
  view.setUint32(4, 8, le); // IFD0 starts at offset 8

  let heap = 512;
  const writeAscii = (text: string): { offset: number; count: number } => {
    const start = heap;
    for (let i = 0; i < text.length; i++) bytes[heap++] = text.charCodeAt(i);
    bytes[heap++] = 0;
    return { offset: start, count: text.length + 1 };
  };
  const writeRationals = (values: readonly number[]): number => {
    const start = heap;
    for (const v of values) {
      const scaled = Math.round(v * 10_000);
      view.setUint32(heap, scaled, le);
      view.setUint32(heap + 4, 10_000, le);
      heap += 8;
    }
    return start;
  };

  interface Entry {
    tag: number;
    type: number;
    count: number;
    valueOrOffset: number;
    inlineBytes?: number[];
  }

  const writeIfd = (base: number, entries: Entry[]): void => {
    view.setUint16(base, entries.length, le);
    entries.forEach((e, idx) => {
      const p = base + 2 + idx * 12;
      view.setUint16(p, e.tag, le);
      view.setUint16(p + 2, e.type, le);
      view.setUint32(p + 4, e.count, le);
      if (e.inlineBytes) {
        e.inlineBytes.forEach((b, bi) => {
          bytes[p + 8 + bi] = b;
        });
      } else if (e.type === 3 && e.count === 1) {
        view.setUint16(p + 8, e.valueOrOffset, le);
      } else {
        view.setUint32(p + 8, e.valueOrOffset, le);
      }
    });
    view.setUint32(base + 2 + entries.length * 12, 0, le);
  };

  const makeAsciiEntry = (tag: number, text: string): Entry => {
    const count = text.length + 1;
    if (count <= 4) {
      const inlineBytes = [...Array.from(text, (c) => c.charCodeAt(0)), 0];
      return { tag, type: 2, count, valueOrOffset: 0, inlineBytes };
    }
    const str = writeAscii(text);
    return { tag, type: 2, count: str.count, valueOrOffset: str.offset };
  };

  const ifd0Entries: Entry[] = [];
  if (opts.make) {
    ifd0Entries.push(makeAsciiEntry(0x010f, opts.make));
  }
  if (opts.model) {
    ifd0Entries.push(makeAsciiEntry(0x0110, opts.model));
  }
  if (opts.orientation !== undefined) {
    ifd0Entries.push({ tag: 0x0112, type: 3, count: 1, valueOrOffset: opts.orientation });
  }

  const exifIfdOffset = 200;
  const gpsIfdOffset = 320;

  if (opts.dateTimeOriginal) {
    ifd0Entries.push({ tag: 0x8769, type: 4, count: 1, valueOrOffset: exifIfdOffset });
    const dt = writeAscii(opts.dateTimeOriginal);
    writeIfd(exifIfdOffset, [{ tag: 0x9003, type: 2, count: dt.count, valueOrOffset: dt.offset }]);
  }

  if (opts.gps) {
    ifd0Entries.push({ tag: 0x8825, type: 4, count: 1, valueOrOffset: gpsIfdOffset });
    const latOffset = writeRationals(opts.gps.latDms);
    const lngOffset = writeRationals(opts.gps.lngDms);
    writeIfd(gpsIfdOffset, [
      { tag: 0x0001, type: 2, count: 2, valueOrOffset: 0, inlineBytes: [opts.gps.latRef.charCodeAt(0), 0] },
      { tag: 0x0002, type: 5, count: 3, valueOrOffset: latOffset },
      { tag: 0x0003, type: 2, count: 2, valueOrOffset: 0, inlineBytes: [opts.gps.lngRef.charCodeAt(0), 0] },
      { tag: 0x0004, type: 5, count: 3, valueOrOffset: lngOffset },
    ]);
  }

  writeIfd(8, ifd0Entries);
  return bytes.slice(0, heap);
}

function wrapInJpeg(tiff: Uint8Array): Uint8Array {
  const segLen = 2 + 6 + tiff.length;
  const out = new Uint8Array(2 + 4 + 6 + tiff.length + 2);
  const view = new DataView(out.buffer);
  out[0] = 0xff;
  out[1] = 0xd8; // SOI
  out[2] = 0xff;
  out[3] = 0xe1; // APP1
  view.setUint16(4, segLen, false);
  out.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6); // "Exif\0\0"
  out.set(tiff, 12);
  out[out.length - 2] = 0xff;
  out[out.length - 1] = 0xd9; // EOI
  return out;
}

function wrapInPng(tiff: Uint8Array): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const out = new Uint8Array(sig.length + 12 + tiff.length + 12);
  const view = new DataView(out.buffer);
  out.set(sig, 0);
  // eXIf chunk
  view.setUint32(8, tiff.length, false);
  out.set([0x65, 0x58, 0x49, 0x66], 12); // "eXIf"
  out.set(tiff, 16);
  // IEND chunk
  const iendPos = 16 + tiff.length + 4;
  view.setUint32(iendPos, 0, false);
  out.set([0x49, 0x45, 0x4e, 0x44], iendPos + 4);
  return out;
}

describe('@tidetrace/core EXIF & GPS parser', () => {
  it('parses little-endian JPEG EXIF with DateTimeOriginal, Shanghai GPS, camera and orientation', () => {
    const tiff = buildSyntheticTiff({
      littleEndian: true,
      dateTimeOriginal: '2024:03:19 16:42:08',
      make: 'FUJIFILM',
      model: 'X100V',
      orientation: 6,
      gps: {
        latRef: 'N',
        latDms: [31, 13, 49.44],
        lngRef: 'E',
        lngDms: [121, 28, 25.32],
      },
    });
    const info = parseExifFromBuffer(wrapInJpeg(tiff));
    expect(info).not.toBeNull();
    expect(info?.date).toBe('2024-03-19');
    expect(info?.time).toBe('16:42:08');
    expect(info?.camera).toBe('FUJIFILM X100V');
    expect(info?.orientation).toBe(6);
    expect(info?.place).toBe('上海');
    expect(info?.gpsText).toContain('°N');
    expect(info?.gpsText).toContain('°E');
  });

  it('parses big-endian PNG eXIf chunk with southern/western hemisphere GPS', async () => {
    const tiff = buildSyntheticTiff({
      littleEndian: false,
      dateTimeOriginal: '2023:11:05 09:15:00',
      make: 'Apple',
      model: 'iPhone 15 Pro',
      gps: {
        latRef: 'S',
        latDms: [33, 52, 7.68],
        lngRef: 'E',
        lngDms: [151, 12, 33.48],
      },
    });
    const pngBytes = wrapInPng(tiff);
    const info = await parseExif(new Blob([pngBytes], { type: 'image/png' }));
    expect(info?.date).toBe('2023-11-05');
    expect(info?.place).toBe('悉尼');
    expect(info?.lat).toBeLessThan(0);
    expect(info?.gpsText).toContain('°S');
  });

  it('aggregates multiple EXIF sources via parseExifMany picking earliest date and resolved place', async () => {
    const jpegLate = wrapInJpeg(
      buildSyntheticTiff({
        littleEndian: true,
        dateTimeOriginal: '2024:06:01 12:00:00',
        gps: { latRef: 'N', latDms: [39, 54, 15], lngRef: 'E', lngDms: [116, 24, 26] },
      }),
    );
    const jpegEarly = wrapInJpeg(
      buildSyntheticTiff({
        littleEndian: true,
        dateTimeOriginal: '2024:05:28 08:30:00',
        make: 'Leica',
        model: 'Q3',
      }),
    );

    const summary = await parseExifMany([
      { name: 'beijing.jpg', bytes: jpegLate },
      { name: 'early.jpg', bytes: jpegEarly },
      { name: 'plain.txt', bytes: new Uint8Array(32) },
    ]);
    expect(summary).not.toBeNull();
    expect(summary?.date).toBe('2024-05-28');
    expect(summary?.time).toBe('08:30:00');
    expect(summary?.place).toBe('北京');
    expect(summary?.camera).toBe('Leica Q3');
    expect(summary?.items.map((x) => x.name)).toEqual(['beijing.jpg', 'early.jpg']);
  });

  it('handles offline city resolution, GPS formatting, invalid dates, and malformed files safely', () => {
    expect(resolvePlace(30.2741, 120.1551)).toBe('杭州');
    expect(resolvePlace(40.7128, -74.006)).toBe('纽约');
    expect(resolvePlace(0, -160)).toBe(''); // Mid Pacific
    expect(formatGps(31.2304, 121.4737)).toBe('31.2304°N, 121.4737°E');
    expect(formatGps(-33.8688, -74.006)).toBe('33.8688°S, 74.0060°W');
    expect(parseExifDate('2024:02:30 10:00:00')).toBeNull();
    expect(parseExifFromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
    expect(parseExifFromBuffer(new Uint8Array(8))).toBeNull();
  });
});
