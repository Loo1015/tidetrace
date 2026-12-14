import { isValidArchiveDate } from '../schema/primitives.ts';
import { resolvePlace } from './cities.ts';

const HEAD_BYTES = 131_072;
const pad2 = (n: number): string => String(n).padStart(2, '0');

export interface ExifDateParts {
  date: string;
  time: string;
  raw: string;
}

export interface ExifInfo {
  date: string;
  time: string;
  lat: number | null;
  lng: number | null;
  gpsText: string;
  place: string;
  camera: string;
  orientation: number;
}

export interface NamedExifInfo extends ExifInfo {
  name: string;
}

export interface ExifBatchSummary {
  date: string;
  time: string;
  lat: number | null;
  lng: number | null;
  gpsText: string;
  place: string;
  camera: string;
  items: NamedExifInfo[];
}

export type ExifSource =
  | Blob
  | Uint8Array
  | ArrayBuffer
  | { name?: string; blob?: Blob; bytes?: Uint8Array | ArrayBuffer };

type TagValue = string | number | number[] | null;

const TYPE_SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  9: 4,
  10: 8,
};

function readAscii(view: DataView, start: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, start + length);
  for (let i = start; i < end; i++) {
    const ch = view.getUint8(i);
    if (ch === 0) break;
    out += String.fromCharCode(ch);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, le: boolean): number {
  if (offset + 8 > view.byteLength) return NaN;
  const num = view.getUint32(offset, le);
  const den = view.getUint32(offset + 4, le);
  return den ? num / den : NaN;
}

function readTagValue(view: DataView, tiffStart: number, entryOffset: number, le: boolean): TagValue {
  const type = view.getUint16(entryOffset + 2, le);
  const count = view.getUint32(entryOffset + 4, le);
  const unitSize = TYPE_SIZES[type] ?? 0;
  const size = unitSize * count;
  if (!size || count > 65_536) return null;

  const valueOffset =
    size <= 4 ? entryOffset + 8 : tiffStart + view.getUint32(entryOffset + 8, le);
  if (valueOffset < 0 || valueOffset + size > view.byteLength) return null;

  if (type === 2) return readAscii(view, valueOffset, count);
  if (type === 3) {
    if (count === 1) return view.getUint16(valueOffset, le);
    const arr: number[] = [];
    for (let i = 0; i < count; i++) arr.push(view.getUint16(valueOffset + i * 2, le));
    return arr;
  }
  if (type === 4) {
    if (count === 1) return view.getUint32(valueOffset, le);
    const arr: number[] = [];
    for (let i = 0; i < count; i++) arr.push(view.getUint32(valueOffset + i * 4, le));
    return arr;
  }
  if (type === 5) {
    if (count === 1) return readRational(view, valueOffset, le);
    const arr: number[] = [];
    for (let i = 0; i < count; i++) arr.push(readRational(view, valueOffset + i * 8, le));
    return arr;
  }
  return null;
}

function readIfd(view: DataView, tiffStart: number, ifdRelOffset: number, le: boolean): Map<number, TagValue> {
  const tags = new Map<number, TagValue>();
  const base = tiffStart + ifdRelOffset;
  if (ifdRelOffset <= 0 || base + 2 > view.byteLength) return tags;
  const count = view.getUint16(base, le);
  for (let i = 0; i < count; i++) {
    const entry = base + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, le);
    tags.set(tag, readTagValue(view, tiffStart, entry, le));
  }
  return tags;
}

export function parseExifDate(raw: unknown): ExifDateParts | null {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/);
  if (!match) return null;
  const y = Number(match[1]);
  const mo = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const date = `${match[1]}-${pad2(mo)}-${pad2(d)}`;
  if (!isValidArchiveDate(date)) return null;
  const time = match[4] && match[5] && match[6] ? `${match[4]}:${match[5]}:${match[6]}` : '';
  return { date, time, raw };
}

export function dmsToDecimal(dms: unknown, ref: unknown): number {
  if (!Array.isArray(dms) || dms.length < 3) return NaN;
  const d = Number(dms[0]);
  const m = Number(dms[1]);
  const s = Number(dms[2]);
  if (![d, m, s].every(Number.isFinite)) return NaN;
  let val = d + m / 60 + s / 3600;
  if (ref === 'S' || ref === 'W') val = -val;
  return Number.isFinite(val) ? val : NaN;
}

export function formatGps(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}°${ns}, ${Math.abs(lng).toFixed(4)}°${ew}`;
}

function parseTiff(view: DataView, tiffStart: number): ExifInfo | null {
  if (tiffStart + 8 > view.byteLength) return null;
  const endian = view.getUint16(tiffStart, false);
  if (endian !== 0x4949 && endian !== 0x4d4d) return null;
  const le = endian === 0x4949;
  if (view.getUint16(tiffStart + 2, le) !== 0x002a) return null;
  const ifd0Offset = view.getUint32(tiffStart + 4, le);
  const ifd0 = readIfd(view, tiffStart, ifd0Offset, le);

  const exifPtr = ifd0.get(0x8769);
  const gpsPtr = ifd0.get(0x8825);
  const exifIfd = typeof exifPtr === 'number' ? readIfd(view, tiffStart, exifPtr, le) : new Map<number, TagValue>();
  const gpsIfd = typeof gpsPtr === 'number' ? readIfd(view, tiffStart, gpsPtr, le) : new Map<number, TagValue>();

  const dateInfo =
    parseExifDate(exifIfd.get(0x9003)) ??
    parseExifDate(exifIfd.get(0x9004)) ??
    parseExifDate(ifd0.get(0x0132));

  const lat = dmsToDecimal(gpsIfd.get(0x0002), gpsIfd.get(0x0001));
  const lng = dmsToDecimal(gpsIfd.get(0x0004), gpsIfd.get(0x0003));
  const hasGps = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);

  const make = typeof ifd0.get(0x010f) === 'string' ? (ifd0.get(0x010f) as string) : '';
  const model = typeof ifd0.get(0x0110) === 'string' ? (ifd0.get(0x0110) as string) : '';
  const camera = [make, model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const orientationVal = ifd0.get(0x0112);
  const orientation = typeof orientationVal === 'number' ? orientationVal : 1;

  if (!dateInfo && !hasGps && !camera) return null;
  return {
    date: dateInfo?.date ?? '',
    time: dateInfo?.time ?? '',
    lat: hasGps ? Number(lat.toFixed(6)) : null,
    lng: hasGps ? Number(lng.toFixed(6)) : null,
    gpsText: hasGps ? formatGps(lat, lng) : '',
    place: hasGps ? resolvePlace(lat, lng) : '',
    camera,
    orientation,
  };
}

function findJpegExifOffset(view: DataView): number {
  if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) return -1;
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }
    const segLen = view.getUint16(offset + 2, false);
    if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;
    if (marker === 0xe1 && segLen >= 8 && readAscii(view, offset + 4, 6) === 'Exif') {
      return offset + 10;
    }
    offset += 2 + segLen;
  }
  return -1;
}

function findPngExifOffset(view: DataView): number {
  if (view.byteLength < 16 || view.getUint32(0, false) !== 0x89504e47) return -1;
  let offset = 8;
  while (offset + 12 <= view.byteLength) {
    const len = view.getUint32(offset, false);
    const type = readAscii(view, offset + 4, 4);
    if (type === 'eXIf' && offset + 8 + len <= view.byteLength) return offset + 8;
    if (type === 'IEND') break;
    offset += 12 + len;
  }
  return -1;
}

export function parseExifFromBuffer(input: Uint8Array | ArrayBuffer): ExifInfo | null {
  try {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.byteLength < 16) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, Math.min(bytes.byteLength, HEAD_BYTES));
    let tiffStart = findJpegExifOffset(view);
    if (tiffStart < 0) tiffStart = findPngExifOffset(view);
    if (tiffStart < 0) return null;
    return parseTiff(view, tiffStart);
  } catch {
    return null;
  }
}

export async function parseExif(source: ExifSource): Promise<ExifInfo | null> {
  try {
    if (source instanceof Uint8Array || source instanceof ArrayBuffer) {
      return parseExifFromBuffer(source);
    }
    if (source instanceof Blob) {
      if (source.size < 16) return null;
      const buf = await source.slice(0, Math.min(source.size, HEAD_BYTES)).arrayBuffer();
      return parseExifFromBuffer(buf);
    }
    if (source.bytes) return parseExifFromBuffer(source.bytes);
    if (source.blob) return parseExif(source.blob);
    return null;
  } catch {
    return null;
  }
}

function getSourceName(source: ExifSource): string {
  if (source instanceof Uint8Array || source instanceof ArrayBuffer) return '';
  if ('name' in source && typeof source.name === 'string') return source.name;
  return '';
}

export async function parseExifMany(sources: Iterable<ExifSource>): Promise<ExifBatchSummary | null> {
  const items: NamedExifInfo[] = [];
  for (const source of sources) {
    const info = await parseExif(source);
    if (info) items.push({ name: getSourceName(source), ...info });
  }
  if (!items.length) return null;

  const dates = items.map((x) => x.date).filter(Boolean).sort();
  const earliestDate = dates[0] ?? '';
  const withPlace = items.find((x) => x.place);
  const withGps = withPlace ?? items.find((x) => x.gpsText);
  const withCam = items.find((x) => x.camera);

  return {
    date: earliestDate,
    time: earliestDate ? (items.find((x) => x.date === earliestDate)?.time ?? '') : '',
    lat: withGps?.lat ?? null,
    lng: withGps?.lng ?? null,
    gpsText: withGps?.gpsText ?? '',
    place: withPlace?.place ?? '',
    camera: withCam?.camera ?? '',
    items,
  };
}
