import { describe, expect, it } from 'vitest';
import {
  type MediaTranscoder,
  crc32,
  createBeat,
  createEmptyArchive,
  createMediaRef,
  createPerson,
  createSerialMediaQueue,
  createZipBytes,
  encodeUtf8,
  ingestMediaFile,
  isAllowedBackupPath,
  migrateLegacyArchive,
  packArchive,
  parseLegacyTimelineData,
  sha256Hex,
  unpackArchive,
  unzipBytes,
} from '../src/index.ts';

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
    chunks.push(chunk);
    total += chunk.length;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function buildDeflateZipEntry(name: string, raw: Uint8Array, compressed: Uint8Array): Uint8Array {
  const nameBytes = encodeUtf8(name);
  const crc = crc32(raw);
  const localLen = 30 + nameBytes.length + compressed.length;
  const centralLen = 46 + nameBytes.length;
  const out = new Uint8Array(localLen + centralLen + 22);
  const v = new DataView(out.buffer);

  // Local file header (method 8 = deflate)
  v.setUint32(0, 0x04034b50, true);
  v.setUint16(4, 20, true);
  v.setUint16(6, 0x800, true);
  v.setUint16(8, 8, true);
  v.setUint16(12, 33, true);
  v.setUint32(14, crc, true);
  v.setUint32(18, compressed.length, true);
  v.setUint32(22, raw.length, true);
  v.setUint16(26, nameBytes.length, true);
  out.set(nameBytes, 30);
  out.set(compressed, 30 + nameBytes.length);

  // Central directory header
  const cd = localLen;
  v.setUint32(cd, 0x02014b50, true);
  v.setUint16(cd + 4, 20, true);
  v.setUint16(cd + 6, 20, true);
  v.setUint16(cd + 8, 0x800, true);
  v.setUint16(cd + 10, 8, true);
  v.setUint16(cd + 14, 33, true);
  v.setUint32(cd + 16, crc, true);
  v.setUint32(cd + 20, compressed.length, true);
  v.setUint32(cd + 24, raw.length, true);
  v.setUint16(cd + 28, nameBytes.length, true);
  v.setUint32(cd + 42, 0, true);
  out.set(nameBytes, cd + 46);

  // EOCD
  const eocd = localLen + centralLen;
  v.setUint32(eocd, 0x06054b50, true);
  v.setUint16(eocd + 8, 1, true);
  v.setUint16(eocd + 10, 1, true);
  v.setUint32(eocd + 12, centralLen, true);
  v.setUint32(eocd + 16, cd, true);
  return out;
}

describe('@tidetrace/core portable ZIP & media pipeline', () => {
  it('computes standard CRC-32 and round-trips STORE and DEFLATE-RAW ZIPs with tamper guards', async () => {
    expect(crc32(encodeUtf8('123456789'))).toBe(0xcbf43926);
    expect(isAllowedBackupPath('archive.json')).toBe(true);
    expect(isAllowedBackupPath('../secret.txt')).toBe(false);

    const payload = encodeUtf8('{"hello":"tidetrace"}'.repeat(20));
    const zipStore = createZipBytes(new Map([['archive.json', payload]]));
    const extractedStore = await unzipBytes(zipStore);
    expect(extractedStore.get('archive.json')).toEqual(payload);

    // Tamper 1 byte inside payload -> CRC fails
    const tampered = zipStore.slice();
    tampered[50] = (tampered[50] ?? 0) ^ 0xff;
    await expect(unzipBytes(tampered)).rejects.toThrow('CRC');

    // Reject illegal path when creating ZIP
    expect(() => createZipBytes(new Map([['../evil.json', payload]]))).toThrow('不支持的备份路径');

    // DEFLATE-RAW (method 8) decompression round-trip
    const compressed = await deflateRaw(payload);
    const deflateZip = buildDeflateZipEntry('archive.json', payload, compressed);
    const extractedDeflate = await unzipBytes(deflateZip);
    expect(extractedDeflate.get('archive.json')).toEqual(payload);
  });

  it('packs and unpacks a full archive with media integrity checks', async () => {
    const doc = createEmptyArchive('可移植备份测试');
    const photoRaw = encodeUtf8('FAKE-JPEG-ORIGINAL');
    const photoPreview = encodeUtf8('FAKE-WEBP-PREVIEW');
    const attachmentRaw = encodeUtf8('PDF-BYTES');

    const hOrig = await sha256Hex(photoRaw);
    const hPrev = await sha256Hex(photoPreview);
    const hAtt = await sha256Hex(attachmentRaw);

    const beat = createBeat('带照片和附件');
    beat.media.push(
      createMediaRef('sunset.jpg', 'photo', hOrig, hPrev, 'image/webp'),
      createMediaRef('ticket.pdf', 'attachment', hAtt),
    );
    const person = createPerson('顾桥');
    person.avatar = createMediaRef('guqiao.webp', 'photo', hPrev, hPrev, 'image/webp');
    doc.beats.push(beat);
    doc.persons.push(person);

    const mediaStore = new Map<string, Uint8Array>([
      [hOrig, photoRaw],
      [hPrev, photoPreview],
      [hAtt, attachmentRaw],
    ]);

    const zipBytes = await packArchive(doc, async (hash) => mediaStore.get(hash));
    const unpacked = await unpackArchive(zipBytes);
    expect(unpacked.fixes).toEqual([]);
    expect(unpacked.data.meta.title).toBe('可移植备份测试');
    expect(unpacked.media.size).toBe(3);
    expect(unpacked.media.get(hOrig)).toEqual(photoRaw);
    expect(unpacked.media.get(hAtt)).toEqual(attachmentRaw);

    // Missing media fails pack
    await expect(packArchive(doc, async () => null)).rejects.toThrow('媒体缺失');
  });

  it('serializes media decoding queue and ingests photo/video/attachment via injectable transcoder', async () => {
    const queue = createSerialMediaQueue();
    let active = 0;
    let peak = 0;
    const order: number[] = [];

    const run = (id: number, shouldFail = false) =>
      queue(async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        order.push(id);
        active--;
        if (shouldFail) throw new Error('boom');
        return id;
      });

    const p1 = run(1);
    const p2 = run(2, true).catch(() => -1);
    const p3 = run(3);
    expect(await Promise.all([p1, p2, p3])).toEqual([1, -1, 3]);
    expect(peak).toBe(1);
    expect(order).toEqual([1, 2, 3]);

    const transcoder: MediaTranscoder = {
      async encodePhotoPreview(bytes) {
        return { bytes: encodeUtf8(`preview:${bytes.length}`), mime: 'image/webp' };
      },
      async captureVideoPoster() {
        return { bytes: encodeUtf8('poster-png'), mime: 'image/png', durationSec: 12 };
      },
    };

    const photoRes = await ingestMediaFile({ name: 'a.jpg', bytes: encodeUtf8('raw-photo') }, 'photo', transcoder);
    expect(photoRes.ref.previewType).toBe('image/webp');
    expect(photoRes.media.size).toBe(2);

    const videoRes = await ingestMediaFile({ name: 'v.mp4', bytes: encodeUtf8('raw-video') }, 'video', transcoder);
    expect(videoRes.ref.previewType).toBe('image/png');
    expect(videoRes.media.size).toBe(2);

    const attRes = await ingestMediaFile({ name: 'note.txt', bytes: encodeUtf8('hello') }, 'attachment');
    expect(attRes.ref.preview).toBe('');
    expect(attRes.media.size).toBe(1);

    await expect(ingestMediaFile({ name: 'empty.jpg', bytes: new Uint8Array(0) }, 'photo', transcoder)).rejects.toThrow(
      '大于 0 字节',
    );
  });

  it('migrates legacy v0.6.0 v1 and v2 TIMELINE_DATA archives with full diagnostics', async () => {
    const legacyV2 = `\uFEFFwindow.TIMELINE_DATA = ${JSON.stringify({
      version: 2,
      settings: { title: '旧版回忆录', subtitle: '副标题', hidePhotos: true },
      stages: [
        { id: 's1', name: '大学时代', start: '2010', end: '2014', desc: '四年' },
        { id: 's2', name: '日期颠倒幕', start: '2020', end: '2018' },
      ],
      persons: [
        { id: 'p1', name: '老周', category: '同学', aliases: ['周舟'], avatar: 'avatars/zhou.jpg' },
      ],
      events: [
        {
          id: 'e1',
          title: '武汉报到',
          date: '2010-09-02',
          place: '武汉',
          note: '拖着箱子进校门',
          people: ['p1', 'unknown-p'],
          tags: ['出发'],
          important: true,
          photos: [
            { file: 'photos/campus.jpg', caption: '校门', hidden: true },
            { file: '../escape.jpg' },
          ],
          attachments: ['attachments/ticket.pdf'],
        },
        {
          id: 'e1',
          title: '无日期片段',
          note: '留在收件箱',
        },
      ],
    })};`;

    expect(parseLegacyTimelineData(legacyV2).version).toBe(2);

    const transcoder: MediaTranscoder = {
      async encodePhotoPreview(bytes) {
        return { bytes: encodeUtf8(`p:${bytes.length}`), mime: 'image/webp' };
      },
    };
    const virtualFiles: Record<string, Uint8Array> = {
      'avatars/zhou.jpg': encodeUtf8('avatar-bytes'),
      'photos/campus.jpg': encodeUtf8('campus-photo'),
      'attachments/ticket.pdf': encodeUtf8('ticket-pdf'),
    };

    const res = await migrateLegacyArchive(
      legacyV2,
      async (relPath) => {
        const bytes = virtualFiles[relPath];
        return bytes ? { name: relPath.split('/').pop() ?? relPath, bytes } : null;
      },
      (file, kind) => ingestMediaFile(file, kind, transcoder),
    );

    expect(res.data.meta.title).toBe('旧版回忆录');
    expect(res.data.meta.migratedPrivacy).toBe(true);
    expect(res.data.acts[1]?.end).toBe(''); // reversed end cleared
    expect(res.data.persons[0]?.categories).toEqual(['同学']);
    expect(res.data.persons[0]?.avatar).not.toBeNull();
    expect(res.data.beats[0]?.actId).toBe(res.data.acts[0]?.id);
    expect(res.data.beats[0]?.featured).toBe(true);
    expect(res.data.beats[0]?.media[0]?.visible).toBe(false); // hidden: true respected
    expect(res.data.beats[0]?.media[0]?.caption).toBe('校门');
    expect(res.data.beats[1]?.actId).toBeNull(); // unmatched -> inbox
    expect(res.report.some((r) => r.includes('旧副标题未迁移'))).toBe(true);
    expect(res.report.some((r) => r.includes('起止日期颠倒'))).toBe(true);
    expect(res.report.some((r) => r.includes('无法识别媒体路径'))).toBe(true);

    // Legacy v1 promotes plain string people names into PersonRecord
    const legacyV1 = JSON.stringify({
      version: 1,
      stages: [],
      events: [{ id: 1, title: '老友', note: '喝酒', people: ['老唐'] }],
    });
    const v1Res = await migrateLegacyArchive(
      legacyV1,
      async () => null,
      (file, kind) => ingestMediaFile(file, kind, transcoder),
    );
    expect(v1Res.data.persons.map((p) => p.name)).toEqual(['老唐']);
    expect(v1Res.data.beats[0]?.people).toEqual([v1Res.data.persons[0]?.id]);
  });
});
