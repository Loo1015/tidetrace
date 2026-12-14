import { collectMediaHashes, collectMediaRefs } from '../ops/archive-ops.ts';
import type { ArchiveDocument, PreviewMime } from '../schema/archive.ts';
import {
  type BinaryInput,
  HASH_PATTERN,
  assertDomain,
  decodeUtf8,
  encodeJson,
  isPlainObject,
  sha256Hex,
  toUint8Array,
} from '../schema/primitives.ts';
import { validateArchive } from '../schema/validate.ts';
import { MAX_MEDIA, MAX_PACKAGE, createZipBlob, createZipBytes, unzipBytes } from './zip.ts';

export type MediaByteReader = (hash: string) => Promise<BinaryInput | null | undefined>;

export interface ZipManifestFileEntry {
  path: string;
  bytes: number;
  sha256: string;
}

export interface ZipManifest {
  format: 'lifeline-zip';
  version: 1;
  files: ZipManifestFileEntry[];
}

export interface UnpackedArchive {
  data: ArchiveDocument;
  media: Map<string, Uint8Array>;
  fixes: string[];
}

function previewExtension(mime: PreviewMime): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  return 'webp';
}

async function buildPackageEntries(
  data: ArchiveDocument,
  getMedia: MediaByteReader,
): Promise<Map<string, Uint8Array>> {
  validateArchive(data);
  const archiveBytes = encodeJson(data);
  const entries = new Map<string, Uint8Array>([['archive.json', archiveBytes]]);

  const suffix = new Map<string, string>();
  for (const ref of collectMediaRefs(data)) {
    const ext = ref.name.toLowerCase().match(/\.([a-z0-9]{1,10})$/)?.[1] ?? 'bin';
    suffix.set(ref.original, ext);
    if (ref.preview) suffix.set(ref.preview, previewExtension(ref.previewType));
  }

  let total = archiveBytes.length;
  for (const hash of collectMediaHashes(data)) {
    const rawInput = await getMedia(hash);
    assertDomain(rawInput != null, `媒体缺失或超过单文件上限：${hash}`);
    const raw = await toUint8Array(rawInput);
    assertDomain(raw.byteLength <= MAX_MEDIA, `媒体缺失或超过单文件上限：${hash}`);
    total += raw.byteLength;
    assertDomain(total <= MAX_PACKAGE, '备份超过 512 MiB');
    assertDomain((await sha256Hex(raw)) === hash, `媒体 SHA-256 校验失败：${hash}`);
    const ext = suffix.get(hash) ?? 'bin';
    entries.set(`media/${hash}.${ext}`, raw);
  }

  const files: ZipManifestFileEntry[] = [];
  for (const [path, bytes] of entries) {
    files.push({ path, bytes: bytes.length, sha256: await sha256Hex(bytes) });
  }
  const manifest: ZipManifest = { format: 'lifeline-zip', version: 1, files };
  entries.set('manifest.json', encodeJson(manifest));
  return entries;
}

export async function packArchive(data: ArchiveDocument, getMedia: MediaByteReader): Promise<Uint8Array> {
  return createZipBytes(await buildPackageEntries(data, getMedia));
}

export async function packArchiveBlob(data: ArchiveDocument, getMedia: MediaByteReader): Promise<Blob> {
  return createZipBlob(await buildPackageEntries(data, getMedia));
}

export async function unpackArchive(input: BinaryInput): Promise<UnpackedArchive> {
  const entries = await unzipBytes(input);
  const manifestBytes = entries.get('manifest.json');
  const archiveBytes = entries.get('archive.json');
  assertDomain(manifestBytes !== undefined && archiveBytes !== undefined, '备份缺少清单或档案');

  const manifest: unknown = JSON.parse(decodeUtf8(manifestBytes));
  assertDomain(
    isPlainObject(manifest) &&
      manifest.format === 'lifeline-zip' &&
      manifest.version === 1 &&
      Array.isArray(manifest.files) &&
      manifest.files.length === entries.size - 1,
    '备份清单格式或条目数不符',
  );

  const verified = new Set<string>();
  const media = new Map<string, Uint8Array>();

  for (const item of manifest.files) {
    assertDomain(isPlainObject(item), '备份清单条目无效');
    const path = item.path;
    const bytes = item.bytes;
    const sha256 = item.sha256;
    assertDomain(
      typeof path === 'string' &&
        path !== 'manifest.json' &&
        entries.has(path) &&
        !verified.has(path) &&
        typeof bytes === 'number' &&
        Number.isSafeInteger(bytes) &&
        typeof sha256 === 'string' &&
        HASH_PATTERN.test(sha256),
      '备份清单条目无效',
    );
    const raw = entries.get(path)!;
    assertDomain(raw.length === bytes && (await sha256Hex(raw)) === sha256, `备份清单校验失败：${path}`);
    verified.add(path);

    if (path.startsWith('media/')) {
      const filePart = path.split('/')[1] ?? '';
      const hashPrefix = filePart.split('.')[0] ?? '';
      assertDomain(
        raw.length <= MAX_MEDIA && hashPrefix === sha256 && !media.has(sha256),
        '媒体路径、哈希或大小不符',
      );
      media.set(sha256, raw);
    }
  }

  assertDomain(verified.has('archive.json'), '清单没有档案条目');
  const parsed: unknown = JSON.parse(decodeUtf8(archiveBytes));
  const { data, fixes } = validateArchive(parsed, { repair: true });
  const expectedHashes = collectMediaHashes(data);
  assertDomain(
    expectedHashes.length === media.size && expectedHashes.every((hash) => media.has(hash)),
    '备份缺少引用媒体或包含多余媒体',
  );

  return { data, media, fixes };
}
