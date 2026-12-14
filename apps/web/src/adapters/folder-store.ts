import {
  type ArchiveDocument,
  type GenerationRecord,
  HASH_PATTERN,
  OptimisticConflictError,
  assertDomain,
  cloneArchive,
  collectMediaHashes,
  createId,
  encodeJson,
  isPlainObject,
  isUuid,
  prepareGeneration,
  sha256Hex,
  toUint8Array,
  validateGeneration,
  verifyArchiveMedia,
} from '@tidetrace/core';
import {
  type CommitArchiveOptions,
  type FsDirectoryHandle,
  type FsFileHandle,
  type FsWritableFileStream,
  type GenerationSummary,
  type WebArchiveSnapshot,
  type WebArchiveStore,
  toArrayBufferBytes,
} from './storage-types';

const FOLDER_MANIFEST = 'lifeline-folder.json';
const MAX_HISTORY = 64;
const CORRUPT_HEAD_WARNING =
  '最近提交损坏，已自动回退到较早完好快照（只读模式，可导出备份）。';

interface CommitMarker {
  readonly id: string;
  readonly location: string;
  readonly seq: number;
  readonly parent: string | null;
  readonly action: string;
  readonly at: string;
  readonly hash: string;
}

async function readFileFromDir(dir: FsDirectoryHandle, name: string): Promise<File> {
  const handle = await dir.getFileHandle(name);
  return handle.getFile();
}

async function maybeFileFromDir(dir: FsDirectoryHandle, name: string): Promise<File | null> {
  try {
    return await readFileFromDir(dir, name);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') return null;
    if (isPlainObject(err) && err.name === 'NotFoundError') return null;
    throw err;
  }
}

async function openExclusiveWritable(handle: FsFileHandle): Promise<FsWritableFileStream> {
  try {
    return await handle.createWritable({ mode: 'exclusive' });
  } catch (err) {
    if (err instanceof TypeError) {
      return handle.createWritable();
    }
    throw err;
  }
}

async function writeOnce(
  dir: FsDirectoryHandle,
  name: string,
  bytes: Uint8Array,
  expectedHash?: string,
): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true });
  const stream = await openExclusiveWritable(handle);
  try {
    const existing = await handle.getFile();
    if (existing.size > 0) {
      assertDomain(
        Boolean(expectedHash) && (await sha256Hex(existing)) === expectedHash,
        `文件已存在或损坏：${name}`,
      );
      await stream.abort();
      return;
    }
    await stream.write(toArrayBufferBytes(bytes));
    await stream.close();
  } catch (err) {
    await stream.abort().catch(() => {});
    throw err;
  }
}

function parseMarker(raw: unknown, expectedId: string, expectedLocation: string, fileName: string): CommitMarker {
  assertDomain(
    isPlainObject(raw) &&
      raw.id === expectedId &&
      raw.location === expectedLocation &&
      typeof raw.hash === 'string' &&
      HASH_PATTERN.test(raw.hash) &&
      typeof raw.seq === 'number' &&
      Number.isSafeInteger(raw.seq) &&
      raw.seq > 0 &&
      (raw.parent === null || isUuid(raw.parent)) &&
      typeof raw.at === 'string' &&
      typeof raw.action === 'string',
    `提交标记损坏：${fileName}`,
  );
  return {
    id: raw.id as string,
    location: raw.location as string,
    seq: raw.seq as number,
    parent: raw.parent as string | null,
    action: raw.action as string,
    at: raw.at as string,
    hash: raw.hash as string,
  };
}

export class FolderStore implements WebArchiveStore {
  readonly kind = 'folder' as const;
  readonly label: string;

  private readonly root: FsDirectoryHandle;
  private readonly location: string;
  private _readOnly = false;

  constructor(root: FsDirectoryHandle, location: string) {
    this.root = root;
    this.location = location;
    this.label = root.name ? `文件夹 · ${root.name}` : '本地文件夹档案';
  }

  get readOnly(): boolean {
    return this._readOnly;
  }

  static async connect(
    root: FsDirectoryHandle,
    options: { create?: boolean } = {},
  ): Promise<FolderStore> {
    const existing = await maybeFileFromDir(root, FOLDER_MANIFEST);
    if (existing) {
      const manifest: unknown = JSON.parse(await existing.text());
      assertDomain(
        isPlainObject(manifest) &&
          manifest.format === 'lifeline-folder' &&
          manifest.version === 1 &&
          isUuid(manifest.location),
        '此文件夹的汐迹档案标识无效',
      );
      return new FolderStore(root, manifest.location as string);
    }

    assertDomain(options.create === true, '此文件夹没有汐迹档案');
    for await (const _entry of root.values()) {
      void _entry;
      throw new Error('请选择独立空文件夹，或打开已有汐迹档案文件夹');
    }
    const location = createId();
    const manifestBytes = encodeJson({ format: 'lifeline-folder', version: 1, location });
    await writeOnce(root, FOLDER_MANIFEST, manifestBytes);
    return new FolderStore(root, location);
  }

  private async directory(name: string, create = false): Promise<FsDirectoryHandle | null> {
    try {
      return await this.root.getDirectoryHandle(name, { create });
    } catch (err) {
      if (!create && ((err instanceof DOMException && err.name === 'NotFoundError') || (isPlainObject(err) && err.name === 'NotFoundError'))) {
        return null;
      }
      throw err;
    }
  }

  private async markers(): Promise<CommitMarker[]> {
    const dir = await this.directory('commits');
    if (!dir) return [];
    const results: CommitMarker[] = [];
    for await (const entry of dir.values()) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -5);
      if (!isUuid(id)) continue;
      const file = await entry.getFile();
      if (file.size === 0) continue; // 忽略上次中断留下的 0 字节文件
      const parsed: unknown = JSON.parse(await file.text());
      results.push(parseMarker(parsed, id, this.location, entry.name));
    }
    results.sort((a, b) => a.seq - b.seq);
    for (let i = 0; i < results.length; i++) {
      const cur = results[i]!;
      const prev = i > 0 ? results[i - 1] : undefined;
      assertDomain(
        cur.seq === i + 1 && cur.parent === (prev?.id ?? null),
        '档案的提交链断开或出现分叉。所有快照仍保留在 snapshots，请先备份档案目录。',
      );
    }
    return results;
  }

  private async fromMarker(mark: CommitMarker): Promise<GenerationRecord & { fixes: string[] }> {
    const dir = await this.directory('snapshots');
    assertDomain(dir !== null, '找不到档案快照目录');
    const file = await readFileFromDir(dir, `${mark.id}.json`);
    assertDomain((await sha256Hex(file)) === mark.hash, `档案快照校验失败：${mark.id}`);
    const parsed: unknown = JSON.parse(await file.text());
    const record = validateGeneration(parsed, mark.id);
    assertDomain(
      record.seq === mark.seq &&
        record.parent === mark.parent &&
        record.at === mark.at &&
        record.action === mark.action,
      '档案快照和提交标记不一致',
    );
    return record;
  }

  async hasMedia(sha256: string): Promise<boolean> {
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    const dir = await this.directory('media');
    if (!dir) return false;
    const file = await maybeFileFromDir(dir, `${sha256}.blob`);
    return file !== null && file.size > 0;
  }

  async putMedia(sha256: string, data: Uint8Array, _mime: string): Promise<void> {
    assertDomain(!this._readOnly, '当前文件夹档案处于只读模式，无法写入媒体。');
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    assertDomain(data.byteLength > 0, '媒体内容不能为空');
    assertDomain((await sha256Hex(data)) === sha256, `媒体 SHA-256 校验失败：${sha256}`);
    const dir = await this.directory('media', true);
    assertDomain(dir !== null, '无法创建媒体目录');
    await writeOnce(dir, `${sha256}.blob`, data, sha256);
  }

  async getMediaBytes(sha256: string): Promise<Uint8Array | null> {
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    const dir = await this.directory('media');
    if (!dir) return null;
    const file = await maybeFileFromDir(dir, `${sha256}.blob`);
    return file ? toUint8Array(file) : null;
  }

  async loadArchive(): Promise<WebArchiveSnapshot | null> {
    const marks = await this.markers();
    const last = marks.at(-1);
    if (!last) return null;

    try {
      const current = await this.fromMarker(last);
      await verifyArchiveMedia(current.archive, (hash) => this.getMediaBytes(hash));
      return {
        version: current.seq,
        archive: cloneArchive(current.archive),
        updatedAt: current.at,
        readOnly: this._readOnly || undefined,
        fixes: current.fixes.length ? current.fixes : undefined,
      };
    } catch (problem) {
      for (const mark of marks.slice(0, -1).reverse()) {
        try {
          const prior = await this.fromMarker(mark);
          await verifyArchiveMedia(prior.archive, (hash) => this.getMediaBytes(hash));
          this._readOnly = true;
          return {
            version: prior.seq,
            archive: cloneArchive(prior.archive),
            updatedAt: prior.at,
            readOnly: true,
            warning: CORRUPT_HEAD_WARNING,
            fixes: prior.fixes.length ? prior.fixes : undefined,
          };
        } catch {
          // 继续向更早提交回退
        }
      }
      throw problem;
    }
  }

  async saveArchive(archive: ArchiveDocument, expectedVersion: number): Promise<WebArchiveSnapshot> {
    return this.commitArchive(archive, expectedVersion, { action: '保存更改' });
  }

  async commitArchive(
    archive: ArchiveDocument,
    expectedVersion: number,
    op: CommitArchiveOptions,
  ): Promise<WebArchiveSnapshot> {
    assertDomain(!this._readOnly, '当前文件夹档案处于只读模式，无法保存更改。');
    const marks = await this.markers();
    const last = marks.at(-1);
    const liveSeq = last?.seq ?? 0;
    if (liveSeq !== expectedVersion) {
      throw new OptimisticConflictError(expectedVersion, liveSeq);
    }

    const base = last ? await this.fromMarker(last) : null;
    const next = prepareGeneration(base, archive, {
      id: createId(),
      action: op.action,
      notes: op.notes ? [...op.notes] : [],
      newSlot: op.newSlot,
    });

    const requiredHashes = collectMediaHashes(next.archive);
    if (requiredHashes.length > 0) {
      const mediaDir = await this.directory('media', true);
      assertDomain(mediaDir !== null, '无法创建媒体目录');
      for (const hash of requiredHashes) {
        const incoming = op.media?.get(hash);
        if (incoming) {
          assertDomain(
            incoming.byteLength > 0 && (await sha256Hex(incoming)) === hash,
            `待写媒体校验失败：${hash}`,
          );
          await writeOnce(mediaDir, `${hash}.blob`, incoming, hash);
        }
        const existing = await maybeFileFromDir(mediaDir, `${hash}.blob`);
        assertDomain(
          existing !== null && existing.size > 0 && (await sha256Hex(existing)) === hash,
          `媒体缺失或损坏：${hash}`,
        );
      }
    }

    const snapshotsDir = await this.directory('snapshots', true);
    assertDomain(snapshotsDir !== null, '无法创建快照目录');
    const filename = `${next.id}.json`;
    const serialized = encodeJson(next);
    const snapshotHash = await sha256Hex(serialized);
    await writeOnce(snapshotsDir, filename, serialized, snapshotHash);
    const verifyFile = await readFileFromDir(snapshotsDir, filename);
    assertDomain((await sha256Hex(verifyFile)) === snapshotHash, '快照回读校验失败');

    // 发布提交标记前再次确认无并发写入
    const latestBeforePublish = (await this.markers()).at(-1);
    const publishSeq = latestBeforePublish?.seq ?? 0;
    if (publishSeq !== expectedVersion) {
      throw new OptimisticConflictError(expectedVersion, publishSeq);
    }

    const commitsDir = await this.directory('commits', true);
    assertDomain(commitsDir !== null, '无法创建提交目录');
    const markBytes = encodeJson({
      id: next.id,
      location: this.location,
      seq: next.seq,
      parent: next.parent,
      action: next.action,
      at: next.at,
      hash: snapshotHash,
    });
    await writeOnce(commitsDir, filename, markBytes, await sha256Hex(markBytes));

    return {
      version: next.seq,
      archive: cloneArchive(next.archive),
      updatedAt: next.at,
    };
  }

  async listHistory(): Promise<GenerationSummary[]> {
    const marks = await this.markers();
    return marks
      .slice()
      .reverse()
      .slice(0, MAX_HISTORY)
      .map((m) => ({
        id: m.id,
        seq: m.seq,
        action: m.action,
        at: m.at,
        parent: m.parent,
      }));
  }

  async restoreGeneration(id: string): Promise<WebArchiveSnapshot> {
    assertDomain(!this._readOnly, '当前文件夹档案处于只读模式，无法恢复历史版本。');
    assertDomain(isUuid(id), '历史版本 ID 格式无效');
    const marks = await this.markers();
    const mark = marks.find((m) => m.id === id);
    assertDomain(mark !== undefined, '找不到该历史版本');
    const target = await this.fromMarker(mark);
    await verifyArchiveMedia(target.archive, (hash) => this.getMediaBytes(hash));
    const liveSeq = marks.at(-1)?.seq ?? 0;
    return this.commitArchive(target.archive, liveSeq, {
      action: '恢复历史版本',
      newSlot: true,
    });
  }

  close(): void {
    // File System Access 句柄无须显式关闭
  }
}
