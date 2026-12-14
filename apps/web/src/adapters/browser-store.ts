import {
  type ArchiveDocument,
  type BinaryInput,
  type GenerationRecord,
  HASH_PATTERN,
  OptimisticConflictError,
  assertDomain,
  cloneArchive,
  collectMediaHashes,
  createId,
  isPlainObject,
  isUuid,
  prepareGeneration,
  sha256Hex,
  toUint8Array,
  validateGeneration,
  verifyArchiveMedia,
} from '@tidetrace/core';
import {
  BROWSER_DB_NAME,
  BROWSER_STORE_NAME,
  acquireBrowserOwnerLock,
  finishTransaction,
  generationKey,
  inferMediaMime,
  mediaKey,
  openBrowserDatabase,
  openReadWriteTx,
  probeBrowserArchive,
  readKV,
  requestValue,
} from './browser-idb';
import {
  type CommitArchiveOptions,
  type GenerationSummary,
  type WebArchiveSnapshot,
  type WebArchiveStore,
  toArrayBufferBytes,
} from './storage-types';

export { BROWSER_DB_NAME, acquireBrowserOwnerLock, probeBrowserArchive };

const MAX_HISTORY = 64;
const CORRUPT_HEAD_WARNING =
  '最近提交损坏，已自动回退到较早完好版本（只读模式，可导出备份）。';

function toSummary(rec: GenerationRecord): GenerationSummary {
  return {
    id: rec.id,
    seq: rec.seq,
    action: rec.action,
    at: rec.at,
    parent: rec.parent,
  };
}

export interface BrowserStoreOpenOptions {
  readonly readOnly?: boolean;
  readonly releaseLock?: (() => void) | null;
}

export class BrowserStore implements WebArchiveStore {
  readonly kind = 'browser' as const;
  readonly label = '浏览器本地存档';

  private readonly db: IDBDatabase;
  private releaseLock: (() => void) | null;
  private _readOnly: boolean;
  private closed = false;

  constructor(db: IDBDatabase, options: BrowserStoreOpenOptions = {}) {
    this.db = db;
    this._readOnly = options.readOnly === true;
    this.releaseLock = options.releaseLock ?? null;
  }

  static async open(options: BrowserStoreOpenOptions = {}): Promise<BrowserStore> {
    const db = await openBrowserDatabase();
    return new BrowserStore(db, options);
  }

  get readOnly(): boolean {
    return this._readOnly;
  }

  private assertOpen(): void {
    assertDomain(!this.closed, '浏览器存档连接已关闭');
  }

  async hasMedia(sha256: string): Promise<boolean> {
    this.assertOpen();
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    const key = await requestValue(
      this.db
        .transaction(BROWSER_STORE_NAME, 'readonly')
        .objectStore(BROWSER_STORE_NAME)
        .getKey(mediaKey(sha256)),
    );
    return key !== undefined;
  }

  async putMedia(sha256: string, data: Uint8Array, mime: string): Promise<void> {
    this.assertOpen();
    assertDomain(!this._readOnly, '当前存档处于只读模式，无法写入媒体。');
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    assertDomain(data.byteLength > 0, '媒体内容不能为空');
    assertDomain((await sha256Hex(data)) === sha256, `媒体 SHA-256 校验失败：${sha256}`);

    const blob = new Blob([toArrayBufferBytes(data)], {
      type: mime || 'application/octet-stream',
    });
    const tx = openReadWriteTx(this.db);
    const done = finishTransaction(tx);
    const store = tx.objectStore(BROWSER_STORE_NAME);
    const key = mediaKey(sha256);
    const existsReq = store.getKey(key);
    existsReq.onsuccess = () => {
      if (existsReq.result === undefined) {
        store.add(blob, key);
      }
    };
    await done;
  }

  async getMediaBytes(sha256: string): Promise<Uint8Array | null> {
    this.assertOpen();
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    const raw = await readKV<unknown>(this.db, mediaKey(sha256));
    if (raw == null) return null;
    if (raw instanceof Blob || raw instanceof Uint8Array || raw instanceof ArrayBuffer) {
      return toUint8Array(raw as BinaryInput);
    }
    return null;
  }

  private async verifyGenerationEntry(
    raw: unknown,
    expectedId: string,
  ): Promise<GenerationRecord & { fixes: string[] }> {
    const validated = validateGeneration(raw, expectedId);
    await verifyArchiveMedia(validated.archive, (hash) => this.getMediaBytes(hash));
    return validated;
  }

  async loadArchive(): Promise<WebArchiveSnapshot | null> {
    this.assertOpen();
    const headId = await readKV<unknown>(this.db, 'head');
    let headError: unknown = null;

    if (isUuid(headId)) {
      try {
        const rawHead = await readKV<unknown>(this.db, generationKey(headId));
        const valid = await this.verifyGenerationEntry(rawHead, headId);
        return {
          version: valid.seq,
          archive: cloneArchive(valid.archive),
          updatedAt: valid.at,
          readOnly: this._readOnly || undefined,
          fixes: valid.fixes.length ? valid.fixes : undefined,
        };
      } catch (err) {
        headError = err;
      }
    } else if (headId !== undefined && headId !== null) {
      headError = new Error('本地存档头指针无效');
    }

    const all = await requestValue(
      this.db
        .transaction(BROWSER_STORE_NAME, 'readonly')
        .objectStore(BROWSER_STORE_NAME)
        .getAll(IDBKeyRange.bound('generation/', 'generation/\uffff')),
    );
    if (!all.length) {
      if (headError) throw headError;
      return null;
    }

    const sorted = [...all].sort((a, b) => {
      const sa = isPlainObject(a) && typeof a.seq === 'number' ? a.seq : 0;
      const sb = isPlainObject(b) && typeof b.seq === 'number' ? b.seq : 0;
      return sb - sa;
    });

    for (const candidate of sorted) {
      if (!isPlainObject(candidate) || !isUuid(candidate.id) || candidate.id === headId) continue;
      try {
        const valid = await this.verifyGenerationEntry(candidate, candidate.id);
        this._readOnly = true;
        return {
          version: valid.seq,
          archive: cloneArchive(valid.archive),
          updatedAt: valid.at,
          readOnly: true,
          warning: CORRUPT_HEAD_WARNING,
          fixes: valid.fixes.length ? valid.fixes : undefined,
        };
      } catch {
        // 继续向更早版本回退查找完好快照
      }
    }
    throw headError ?? new Error('本地存档所有提交记录均已损坏，无法读取。');
  }

  async saveArchive(archive: ArchiveDocument, expectedVersion: number): Promise<WebArchiveSnapshot> {
    return this.commitArchive(archive, expectedVersion, { action: '保存更改' });
  }

  async commitArchive(
    archive: ArchiveDocument,
    expectedVersion: number,
    op: CommitArchiveOptions,
  ): Promise<WebArchiveSnapshot> {
    this.assertOpen();
    assertDomain(!this._readOnly, '当前存档处于只读模式，无法保存更改。');

    const incomingBlobs = new Map<string, Blob>();
    if (op.media) {
      for (const [hash, bytes] of op.media) {
        assertDomain(HASH_PATTERN.test(hash), `待写媒体哈希无效：${hash}`);
        assertDomain(
          bytes.byteLength > 0 && (await sha256Hex(bytes)) === hash,
          `待写媒体校验失败：${hash}`,
        );
        incomingBlobs.set(
          hash,
          new Blob([toArrayBufferBytes(bytes)], { type: inferMediaMime(archive, hash) }),
        );
      }
    }

    let base: GenerationRecord | null = null;
    const preHeadId = await readKV<unknown>(this.db, 'head');
    if (isUuid(preHeadId)) {
      const preRaw = await readKV<unknown>(this.db, generationKey(preHeadId));
      const preValidated = validateGeneration(preRaw, preHeadId);
      if (preValidated.seq !== expectedVersion) {
        throw new OptimisticConflictError(expectedVersion, preValidated.seq);
      }
      base = preValidated;
    } else if (expectedVersion !== 0) {
      throw new OptimisticConflictError(expectedVersion, 0);
    }

    const next = prepareGeneration(base, archive, {
      id: createId(),
      action: op.action,
      notes: op.notes ? [...op.notes] : [],
      newSlot: op.newSlot,
    });
    const requiredHashes = collectMediaHashes(next.archive);

    const tx = openReadWriteTx(this.db);
    const done = finishTransaction(tx);
    const store = tx.objectStore(BROWSER_STORE_NAME);
    let explanation: unknown = null;

    const fail = (error: unknown): void => {
      if (!explanation) explanation = error;
      try {
        tx.abort();
      } catch {
        // 事务可能已经中止
      }
    };

    const writeCommitRecords = (): void => {
      for (const hash of requiredHashes) {
        const key = mediaKey(hash);
        const incoming = incomingBlobs.get(hash);
        const existsReq = store.getKey(key);
        if (incoming) {
          existsReq.onsuccess = () => {
            try {
              if (existsReq.result === undefined) store.add(incoming, key);
            } catch (err) {
              fail(err);
            }
          };
        } else {
          existsReq.onsuccess = () => {
            if (existsReq.result === undefined) fail(new Error(`缺少媒体：${hash}`));
          };
        }
      }
      store.add(next, generationKey(next.id));
      store.put(next.id, 'head');
    };

    const headReq = store.get('head');
    headReq.onsuccess = () => {
      try {
        const liveHeadId = headReq.result;
        if (liveHeadId === undefined || liveHeadId === null) {
          if (expectedVersion !== 0 || next.parent !== null) {
            fail(new OptimisticConflictError(expectedVersion, 0));
            return;
          }
          writeCommitRecords();
          return;
        }
        if (typeof liveHeadId !== 'string') {
          fail(new Error('本地存档头指针无效'));
          return;
        }
        const liveGenReq = store.get(generationKey(liveHeadId));
        liveGenReq.onsuccess = () => {
          try {
            const liveRec = liveGenReq.result;
            const liveSeq = isPlainObject(liveRec) && typeof liveRec.seq === 'number' ? liveRec.seq : 0;
            if (liveSeq !== expectedVersion || liveHeadId !== next.parent) {
              fail(new OptimisticConflictError(expectedVersion, liveSeq));
              return;
            }
            writeCommitRecords();
          } catch (err) {
            fail(err);
          }
        };
      } catch (err) {
        fail(err);
      }
    };

    try {
      await done;
    } catch (err) {
      throw explanation ?? err;
    }

    return {
      version: next.seq,
      archive: cloneArchive(next.archive),
      updatedAt: next.at,
    };
  }

  async listHistory(): Promise<GenerationSummary[]> {
    this.assertOpen();
    const headId = await readKV<unknown>(this.db, 'head');
    if (!isUuid(headId)) return [];

    const history: GenerationSummary[] = [];
    const seen = new Set<string>();
    let cursor: string | null = headId;

    while (cursor && history.length < MAX_HISTORY && !seen.has(cursor)) {
      seen.add(cursor);
      const raw = await readKV<unknown>(this.db, generationKey(cursor));
      if (!isPlainObject(raw) || !isUuid(raw.id)) break;
      try {
        const valid = validateGeneration(raw, cursor);
        history.push(toSummary(valid));
        cursor = valid.parent;
      } catch {
        break;
      }
    }
    return history;
  }

  async restoreGeneration(id: string): Promise<WebArchiveSnapshot> {
    this.assertOpen();
    assertDomain(!this._readOnly, '当前存档处于只读模式，无法恢复历史版本。');
    assertDomain(isUuid(id), '历史版本 ID 格式无效');

    const rawTarget = await readKV<unknown>(this.db, generationKey(id));
    const target = await this.verifyGenerationEntry(rawTarget, id);

    const headId = await readKV<unknown>(this.db, 'head');
    let liveSeq = 0;
    if (isUuid(headId)) {
      const rawHead = await readKV<unknown>(this.db, generationKey(headId));
      liveSeq = validateGeneration(rawHead, headId).seq;
    }

    return this.commitArchive(target.archive, liveSeq, {
      action: '恢复历史版本',
      newSlot: true,
    });
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
    const release = this.releaseLock;
    this.releaseLock = null;
    release?.();
  }
}
