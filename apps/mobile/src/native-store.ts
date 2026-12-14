import {
  type ArchiveDocument,
  type ArchiveStoreSnapshot,
  type AtomicBeatAppendStore,
  type BeatRecord,
  type GenerationRecord,
  HASH_PATTERN,
  MAX_MEDIA,
  OptimisticConflictError,
  assertDomain,
  cloneArchive,
  collectMediaHashes,
  createId,
  decodeUtf8,
  encodeJson,
  encodeUtf8,
  isPlainObject,
  isUuid,
  prepareGeneration,
  sha256Hex,
  validateGeneration,
  verifyArchiveMedia,
} from '@tidetrace/core';
import type { NativeFilesystemDriver } from './native-fs.ts';

const FOLDER_MANIFEST = 'lifeline-folder.json';
const MAX_HISTORY = 64;
const MAX_CLIENT_OP_ID_LEN = 256;
const CORRUPT_HEAD_WARNING =
  '最近提交损坏，已自动回退到较早完好快照（只读模式，可导出备份）。';

export interface NativeArchiveSnapshot extends ArchiveStoreSnapshot {
  readonly readOnly?: boolean;
  readonly warning?: string;
  readonly fixes?: readonly string[];
}

export interface NativeCommitOptions {
  readonly action: string;
  readonly media?: ReadonlyMap<string, Uint8Array>;
  readonly notes?: readonly string[];
  readonly newSlot?: boolean;
}

export interface NativeGenerationSummary {
  readonly id: string;
  readonly seq: number;
  readonly action: string;
  readonly at: string;
  readonly parent: string | null;
}

export interface NativeAppendBeatOptions {
  readonly media?: ReadonlyMap<string, Uint8Array>;
  readonly action?: string;
}

export interface NativeStoreOpenOptions {
  readonly create?: boolean;
  readonly label?: string;
}

interface CommitMarker extends NativeGenerationSummary {
  readonly location: string;
  readonly hash: string;
}

interface OpReceiptRecord {
  readonly clientOpId: string;
  readonly commitId: string;
  readonly seq: number;
  readonly beatId: string;
  readonly at: string;
}

function parseJsonSafe(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false };
  }
}

function parseMarker(raw: unknown, id: string, location: string): CommitMarker | null {
  if (
    !isPlainObject(raw) ||
    raw.id !== id ||
    raw.location !== location ||
    typeof raw.hash !== 'string' ||
    !HASH_PATTERN.test(raw.hash) ||
    typeof raw.seq !== 'number' ||
    !Number.isSafeInteger(raw.seq) ||
    raw.seq <= 0 ||
    (raw.parent !== null && !isUuid(raw.parent)) ||
    typeof raw.at !== 'string' ||
    typeof raw.action !== 'string'
  ) {
    return null;
  }
  return { id, location, seq: raw.seq, parent: raw.parent, action: raw.action, at: raw.at, hash: raw.hash };
}

function parseOpReceipt(raw: string): OpReceiptRecord | null {
  const parsed = parseJsonSafe(raw);
  if (!parsed.ok || !isPlainObject(parsed.value)) return null;
  const r = parsed.value;
  if (
    typeof r.clientOpId !== 'string' ||
    !isUuid(r.commitId) ||
    typeof r.seq !== 'number' ||
    !Number.isSafeInteger(r.seq) ||
    r.seq <= 0 ||
    typeof r.beatId !== 'string' ||
    typeof r.at !== 'string'
  ) {
    return null;
  }
  return { clientOpId: r.clientOpId, commitId: r.commitId, seq: r.seq, beatId: r.beatId, at: r.at };
}

function assertValidClientOpId(clientOpId: string): void {
  assertDomain(
    typeof clientOpId === 'string' && clientOpId.trim().length > 0 && clientOpId.length <= MAX_CLIENT_OP_ID_LEN,
    'clientOpId 必须为 1–256 字符的非空字符串',
  );
  assertDomain(
    !clientOpId.includes('/') && !clientOpId.includes('\\') && !clientOpId.includes('\0') && !clientOpId.includes('..'),
    `clientOpId 包含非法路径字符：${clientOpId}`,
  );
}

function toSnapshot(
  record: GenerationRecord & { fixes: string[] },
  readOnly: boolean,
  warning?: string,
): NativeArchiveSnapshot {
  return {
    version: record.seq,
    archive: cloneArchive(record.archive),
    updatedAt: record.at,
    readOnly: readOnly || undefined,
    warning,
    fixes: record.fixes.length ? record.fixes : undefined,
  };
}

export class NativeStore implements AtomicBeatAppendStore {
  readonly kind = 'native' as const;
  readonly label: string;

  private readonly driver: NativeFilesystemDriver;
  private readonly location: string;
  private _readOnly = false;
  private writeChain: Promise<unknown> = Promise.resolve();

  private constructor(driver: NativeFilesystemDriver, location: string, label?: string) {
    this.driver = driver;
    this.location = location;
    const trimmed = label?.trim();
    this.label = trimmed && trimmed.length > 0 ? trimmed : '本机移动端档案';
  }

  get readOnly(): boolean {
    return this._readOnly;
  }

  static async open(driver: NativeFilesystemDriver, options: NativeStoreOpenOptions = {}): Promise<NativeStore> {
    const existing = await driver.readText(FOLDER_MANIFEST);
    if (existing !== null) {
      const parsed = parseJsonSafe(existing);
      assertDomain(
        parsed.ok &&
          isPlainObject(parsed.value) &&
          parsed.value.format === 'lifeline-folder' &&
          parsed.value.version === 1 &&
          isUuid(parsed.value.location),
        '此目录的汐迹档案标识无效',
      );
      return new NativeStore(driver, parsed.value.location, options.label);
    }

    assertDomain(options.create === true, '此目录没有汐迹档案');
    assertDomain((await driver.listDir('')).length === 0, '请选择独立空目录，或打开已有汐迹档案目录');
    const location = createId();
    await driver.writeText(
      FOLDER_MANIFEST,
      decodeUtf8(encodeJson({ format: 'lifeline-folder', version: 1, location })),
    );
    return new NativeStore(driver, location, options.label);
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeChain.then(task, task);
    this.writeChain = run.catch(() => {});
    return run;
  }

  private writeJsonText(path: string, value: unknown): Promise<void> {
    return this.driver.writeText(path, decodeUtf8(encodeJson(value)));
  }

  private async readMarkers(): Promise<{ marks: CommitMarker[]; corruptFiles: string[] }> {
    const names = await this.driver.listDir('commits');
    const marks: CommitMarker[] = [];
    const corruptFiles: string[] = [];

    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const id = name.slice(0, -5);
      if (!isUuid(id)) continue;
      const text = await this.driver.readText(`commits/${name}`);
      if (text === null || text.length === 0) continue; // 忽略中断留下的 0 字节文件
      const parsed = parseJsonSafe(text);
      const marker = parsed.ok ? parseMarker(parsed.value, id, this.location) : null;
      if (!marker) corruptFiles.push(name);
      else marks.push(marker);
    }

    marks.sort((a, b) => a.seq - b.seq);
    for (let i = 0; i < marks.length; i++) {
      const cur = marks[i]!;
      const prev = i > 0 ? marks[i - 1] : undefined;
      assertDomain(
        cur.seq === i + 1 && cur.parent === (prev?.id ?? null),
        '档案的提交链断开或出现分叉。所有快照仍保留在 snapshots，请先备份档案目录。',
      );
    }
    return { marks, corruptFiles };
  }

  private async readCleanMarkers(actionLabel: string): Promise<CommitMarker[]> {
    const { marks, corruptFiles } = await this.readMarkers();
    assertDomain(corruptFiles.length === 0, `存在损坏的提交标记，无法${actionLabel}：${corruptFiles[0] ?? ''}`);
    return marks;
  }

  private async fromMarker(mark: CommitMarker): Promise<GenerationRecord & { fixes: string[] }> {
    const text = await this.driver.readText(`snapshots/${mark.id}.json`);
    assertDomain(text !== null, `找不到档案快照：${mark.id}`);
    assertDomain((await sha256Hex(encodeUtf8(text))) === mark.hash, `档案快照校验失败：${mark.id}`);
    const parsed = parseJsonSafe(text);
    assertDomain(parsed.ok, `档案快照 JSON 损坏：${mark.id}`);
    const record = validateGeneration(parsed.value, mark.id);
    assertDomain(
      record.seq === mark.seq && record.parent === mark.parent && record.at === mark.at && record.action === mark.action,
      '档案快照和提交标记不一致',
    );
    return record;
  }

  private async writeMediaOnce(sha256: string, data: Uint8Array): Promise<void> {
    const path = `media/${sha256}.blob`;
    const existing = await this.driver.readBinary(path);
    if (existing !== null && existing.byteLength > 0) {
      assertDomain((await sha256Hex(existing)) === sha256, `文件已存在或损坏：${sha256}.blob`);
      return;
    }
    await this.driver.writeBinary(path, data);
  }

  private async verifyAndSnapshot(mark: CommitMarker): Promise<NativeArchiveSnapshot> {
    const record = await this.fromMarker(mark);
    await verifyArchiveMedia(record.archive, (hash) => this.getMediaBytes(hash));
    return toSnapshot(record, this._readOnly);
  }

  private async recoverReadOnlyFrom(candidates: readonly CommitMarker[]): Promise<NativeArchiveSnapshot | null> {
    for (const mark of candidates.slice().reverse()) {
      try {
        const prior = await this.fromMarker(mark);
        await verifyArchiveMedia(prior.archive, (hash) => this.getMediaBytes(hash));
        this._readOnly = true;
        return toSnapshot(prior, true, CORRUPT_HEAD_WARNING);
      } catch {
        // 继续向更早提交回退
      }
    }
    return null;
  }

  async hasMedia(sha256: string): Promise<boolean> {
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    const path = `media/${sha256}.blob`;
    if (typeof this.driver.stat === 'function') {
      const info = await this.driver.stat(path);
      return info !== null && info.size > 0;
    }
    return this.driver.exists(path);
  }

  async putMedia(sha256: string, data: Uint8Array, _mime: string): Promise<void> {
    assertDomain(!this._readOnly, '当前移动端档案处于只读模式，无法写入媒体。');
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    assertDomain(data.byteLength > 0 && data.byteLength <= MAX_MEDIA, '单个媒体须大于 0 字节且不超过 64 MiB');
    assertDomain((await sha256Hex(data)) === sha256, `媒体 SHA-256 校验失败：${sha256}`);
    await this.writeMediaOnce(sha256, data);
  }

  async getMediaBytes(sha256: string): Promise<Uint8Array | null> {
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    return this.driver.readBinary(`media/${sha256}.blob`);
  }

  async loadArchive(): Promise<NativeArchiveSnapshot | null> {
    const { marks, corruptFiles } = await this.readMarkers();
    if (marks.length === 0) {
      if (corruptFiles.length > 0) throw new Error(`提交标记损坏：${corruptFiles[0]}`);
      return null;
    }
    if (corruptFiles.length > 0) {
      const recovered = await this.recoverReadOnlyFrom(marks);
      if (recovered) return recovered;
      throw new Error(`提交标记损坏：${corruptFiles[0]}`);
    }

    const last = marks.at(-1)!;
    try {
      return await this.verifyAndSnapshot(last);
    } catch (problem) {
      const recovered = await this.recoverReadOnlyFrom(marks.slice(0, -1));
      if (recovered) return recovered;
      throw problem;
    }
  }

  async saveArchive(archive: ArchiveDocument, expectedVersion: number): Promise<NativeArchiveSnapshot> {
    return this.commitArchive(archive, expectedVersion, { action: '保存更改' });
  }

  async commitArchive(archive: ArchiveDocument, expectedVersion: number, op: NativeCommitOptions): Promise<NativeArchiveSnapshot> {
    return this.enqueueWrite(async () => (await this.commitArchiveUnlocked(archive, expectedVersion, op)).snapshot);
  }

  private async commitArchiveUnlocked(archive: ArchiveDocument, expectedVersion: number, op: NativeCommitOptions): Promise<{ snapshot: NativeArchiveSnapshot; commitId: string }> {
    assertDomain(!this._readOnly, '当前移动端档案处于只读模式，无法保存更改。');
    const marks = await this.readCleanMarkers('写入');
    const last = marks.at(-1);
    const liveSeq = last?.seq ?? 0;
    if (liveSeq !== expectedVersion) throw new OptimisticConflictError(expectedVersion, liveSeq);

    const base = last ? await this.fromMarker(last) : null;
    const next = prepareGeneration(base, archive, {
      id: createId(),
      action: op.action,
      notes: op.notes ? [...op.notes] : [],
      newSlot: op.newSlot,
    });

    for (const hash of collectMediaHashes(next.archive)) {
      const incoming = op.media?.get(hash);
      if (incoming) {
        assertDomain(
          incoming.byteLength > 0 && incoming.byteLength <= MAX_MEDIA && (await sha256Hex(incoming)) === hash,
          `待写媒体校验失败：${hash}`,
        );
        await this.writeMediaOnce(hash, incoming);
      }
      const existing = await this.driver.readBinary(`media/${hash}.blob`);
      assertDomain(existing !== null && existing.byteLength > 0 && (await sha256Hex(existing)) === hash, `媒体缺失或损坏：${hash}`);
    }

    const serialized = encodeJson(next);
    const snapshotHash = await sha256Hex(serialized);
    const snapshotPath = `snapshots/${next.id}.json`;
    await this.driver.writeText(snapshotPath, decodeUtf8(serialized));
    const readback = await this.driver.readText(snapshotPath);
    assertDomain(readback !== null && (await sha256Hex(encodeUtf8(readback))) === snapshotHash, '快照回读校验失败');

    const publishMarks = await this.readCleanMarkers('发布提交');
    const publishSeq = publishMarks.at(-1)?.seq ?? 0;
    if (publishSeq !== expectedVersion) throw new OptimisticConflictError(expectedVersion, publishSeq);

    await this.writeJsonText(`commits/${next.id}.json`, {
      id: next.id,
      location: this.location,
      seq: next.seq,
      parent: next.parent,
      action: next.action,
      at: next.at,
      hash: snapshotHash,
    });
    return {
      commitId: next.id,
      snapshot: { version: next.seq, archive: cloneArchive(next.archive), updatedAt: next.at },
    };
  }

  async appendBeat(beat: BeatRecord, clientOpId: string, options?: NativeAppendBeatOptions): Promise<NativeArchiveSnapshot> {
    return this.enqueueWrite(async () => {
      assertDomain(!this._readOnly, '当前移动端档案处于只读模式，无法追加瞬间。');
      assertValidClientOpId(clientOpId);
      const marks = await this.readCleanMarkers('追加瞬间');
      assertDomain(marks.length > 0, '尚未初始化档案，无法原子追加瞬间');

      const opHash = await sha256Hex(encodeUtf8(clientOpId));
      const opPath = `ops/${opHash}.json`;
      const opNote = `clientOpId:${opHash}`;
      const latestMark = marks.at(-1)!;
      const saveReceipt = (commitId: string, seq: number, beatId: string, at: string) =>
        this.writeJsonText(opPath, { clientOpId, commitId, seq, beatId, at } satisfies OpReceiptRecord);

      const existingOpRaw = await this.driver.readText(opPath);
      if (existingOpRaw !== null) {
        const receipt = parseOpReceipt(existingOpRaw);
        if (receipt && receipt.clientOpId === clientOpId) return this.verifyAndSnapshot(latestMark);
      }

      let latestGen: (GenerationRecord & { fixes: string[] }) | null = null;
      for (const mark of marks.slice().reverse().slice(0, MAX_HISTORY)) {
        const gen = await this.fromMarker(mark);
        if (mark.id === latestMark.id) latestGen = gen;
        if (gen.notes.includes(opNote)) {
          const matched = gen.archive.beats.find((b) => b.id === beat.id) ?? gen.archive.beats.at(-1);
          await saveReceipt(gen.id, gen.seq, matched?.id ?? beat.id, gen.at);
          return this.verifyAndSnapshot(latestMark);
        }
      }

      const head = latestGen ?? (await this.fromMarker(latestMark));
      await verifyArchiveMedia(head.archive, (hash) => this.getMediaBytes(hash));
      const nextArchive = cloneArchive(head.archive);
      nextArchive.beats.push(cloneArchive(beat));

      const committed = await this.commitArchiveUnlocked(nextArchive, head.seq, {
        action: options?.action ?? '追加瞬间',
        media: options?.media,
        notes: [opNote],
      });
      await saveReceipt(committed.commitId, committed.snapshot.version, beat.id, committed.snapshot.updatedAt);
      return committed.snapshot;
    });
  }

  async listHistory(): Promise<NativeGenerationSummary[]> {
    const { marks } = await this.readMarkers();
    return marks
      .slice()
      .reverse()
      .slice(0, MAX_HISTORY)
      .map(({ id, seq, action, at, parent }) => ({ id, seq, action, at, parent }));
  }

  async restoreGeneration(id: string): Promise<NativeArchiveSnapshot> {
    return this.enqueueWrite(async () => {
      assertDomain(!this._readOnly, '当前移动端档案处于只读模式，无法恢复历史版本。');
      assertDomain(isUuid(id), '历史版本 ID 格式无效');
      const marks = await this.readCleanMarkers('恢复历史版本');
      const mark = marks.find((m) => m.id === id);
      assertDomain(mark !== undefined, '找不到该历史版本');
      const target = await this.fromMarker(mark);
      await verifyArchiveMedia(target.archive, (hash) => this.getMediaBytes(hash));
      const committed = await this.commitArchiveUnlocked(target.archive, marks.at(-1)?.seq ?? 0, {
        action: '恢复历史版本',
        newSlot: true,
      });
      return committed.snapshot;
    });
  }

  close(): void {
    // Capacitor Filesystem 驱动无须显式释放句柄
  }
}
