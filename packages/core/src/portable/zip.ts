import {
  type BinaryInput,
  assertDomain,
  decodeUtf8,
  encodeUtf8,
  toUint8Array,
} from '../schema/primitives.ts';

// Product limit for a ZIP created and verified in memory.
export const MAX_PACKAGE = 512 * 1024 * 1024;
export const MAX_MEDIA = 64 * 1024 * 1024;
export const MAX_ENTRIES = 16_000;

const BACKUP_PATH_PATTERN = /^(?:archive\.json|manifest\.json|media\/[a-f0-9]{64}\.[a-z0-9]{1,10})$/;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, start) => {
  let c = start;
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  return c;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) {
    c = (c >>> 8) ^ (CRC_TABLE[(c ^ byte) & 255] ?? 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function isAllowedBackupPath(path: string): boolean {
  return BACKUP_PATH_PATTERN.test(path);
}

function makeView(data: Uint8Array): DataView {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

function makeHeader(size: number, magic: number): Uint8Array {
  const block = new Uint8Array(size);
  makeView(block).setUint32(0, magic, true);
  return block;
}

function concatChunks(chunks: readonly Uint8Array[], totalLength: number): Uint8Array {
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function createZipBytes(entries: Map<string, Uint8Array>): Uint8Array {
  assertDomain(entries.size <= MAX_ENTRIES, '备份文件数超出上限');
  let offset = 0;
  let centralSize = 0;
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];

  for (const [name, data] of entries) {
    assertDomain(isAllowedBackupPath(name), '不支持的备份路径');
    const filename = encodeUtf8(name);
    const crc = crc32(data);

    const file = makeHeader(30, 0x04034b50);
    const f = makeView(file);
    f.setUint16(4, 20, true);
    f.setUint16(6, 0x800, true);
    f.setUint16(12, 33, true);
    f.setUint16(26, filename.length, true);
    f.setUint32(14, crc, true);
    f.setUint32(18, data.length, true);
    f.setUint32(22, data.length, true);

    const dir = makeHeader(46, 0x02014b50);
    const d = makeView(dir);
    d.setUint16(4, 20, true);
    d.setUint16(6, 20, true);
    d.setUint16(8, 0x800, true);
    d.setUint16(14, 33, true);
    d.setUint16(28, filename.length, true);
    d.setUint32(16, crc, true);
    d.setUint32(20, data.length, true);
    d.setUint32(24, data.length, true);
    d.setUint32(42, offset, true);

    local.push(file, filename, data);
    central.push(dir, filename);
    offset += file.length + filename.length + data.length;
    centralSize += dir.length + filename.length;
    assertDomain(offset + centralSize + 22 <= MAX_PACKAGE, '备份超过 512 MiB');
  }

  const end = makeHeader(22, 0x06054b50);
  const e = makeView(end);
  e.setUint16(8, entries.size, true);
  e.setUint16(10, entries.size, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);

  return concatChunks([...local, ...central, end], offset + centralSize + 22);
}

export function createZipBlob(entries: Map<string, Uint8Array>): Blob {
  const bytes = createZipBytes(entries);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: 'application/zip' });
}

async function inflateDeflateRaw(data: Uint8Array, expectedSize: number): Promise<Uint8Array> {
  assertDomain(typeof DecompressionStream === 'function', '当前运行环境不支持 deflate-raw 解压');
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const output = new Uint8Array(expectedSize);
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      assertDomain(at + chunk.length <= expectedSize, '压缩文件解包超过声明长度');
      output.set(chunk, at);
      at += chunk.length;
    }
    assertDomain(at === expectedSize, '压缩文件解包长度不符');
    return output;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function unzipBytes(input: BinaryInput): Promise<Map<string, Uint8Array>> {
  const data = await toUint8Array(input);
  assertDomain(data.byteLength >= 22 && data.byteLength <= MAX_PACKAGE, 'ZIP 长度不符或超过 512 MiB');

  const v = makeView(data);
  const u16 = (at: number) => v.getUint16(at, true);
  const u32 = (at: number) => v.getUint32(at, true);

  const end = data.length - 22;
  assertDomain(
    u32(end) === 0x06054b50 && u16(end + 4) === 0 && u16(end + 6) === 0 && u16(end + 20) === 0,
    'ZIP 尾部无效（支持汐迹单卷备份）',
  );

  const count = u16(end + 10);
  const central = u32(end + 16);
  assertDomain(
    count > 0 && count <= MAX_ENTRIES && count === u16(end + 8) && central + u32(end + 12) === end,
    'ZIP 目录无效',
  );

  let at = central;
  let total = 0;
  const entries = new Map<string, Uint8Array>();
  const ranges: Array<[number, number]> = [];

  for (let i = 0; i < count; i++) {
    assertDomain(at + 46 <= end && u32(at) === 0x02014b50, 'ZIP 目录条目无效');
    const flags = u16(at + 8);
    const method = u16(at + 10);
    const crc = u32(at + 16);
    const compressed = u32(at + 20);
    const size = u32(at + 24);
    const offset = u32(at + 42);
    const len = u16(at + 28);
    const next = at + 46 + len + u16(at + 30) + u16(at + 32);

    total += size;
    assertDomain(
      next <= end &&
        offset + 30 <= central &&
        u16(at + 34) === 0 &&
        (flags & ~0x800) === 0 &&
        (method === 0 || method === 8) &&
        total <= MAX_PACKAGE,
      'ZIP 条目超限或使用了不支持的格式',
    );

    const name = decodeUtf8(data.subarray(at + 46, at + 46 + len));
    assertDomain(isAllowedBackupPath(name) && !entries.has(name), 'ZIP 路径无效或重复');
    assertDomain(
      u32(offset) === 0x04034b50 &&
        u16(offset + 6) === flags &&
        u16(offset + 8) === method &&
        u32(offset + 14) === crc &&
        u32(offset + 18) === compressed &&
        u32(offset + 22) === size &&
        u16(offset + 26) === len,
      'ZIP 文件头不符',
    );

    const start = offset + 30 + len + u16(offset + 28);
    const stop = start + compressed;
    assertDomain(
      stop <= central && decodeUtf8(data.subarray(offset + 30, offset + 30 + len)) === name,
      'ZIP 文件路径或长度不符',
    );

    const stored = data.subarray(start, stop);
    const content = method === 0 ? stored.slice() : await inflateDeflateRaw(stored, size);
    assertDomain(content.length === size && crc32(content) === crc, `ZIP CRC 校验失败：${name}`);

    ranges.push([offset, stop]);
    entries.set(name, content);
    at = next;
  }

  assertDomain(at === end, 'ZIP 目录长度不符');
  ranges.sort((a, b) => a[0] - b[0]);
  let previous = 0;
  for (const [start, stop] of ranges) {
    assertDomain(start === previous, 'ZIP 存在重叠或未列出的数据');
    previous = stop;
  }
  assertDomain(previous === central, 'ZIP 存在未列出的数据');
  return entries;
}
