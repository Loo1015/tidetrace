import type { ArchiveDocument, BeatRecord } from '../schema/archive.ts';
import {
  HASH_PATTERN,
  assertDomain,
  cloneArchive,
  nowIso,
  sha256Hex,
} from '../schema/primitives.ts';
import { validateArchive } from '../schema/validate.ts';
import {
  type ArchiveStoreSnapshot,
  type AtomicBeatAppendStore,
  OptimisticConflictError,
} from './contract.ts';

/**
 * 纯内存 ArchiveStore 参考实现（用于单测、预览与契约回归验证）。
 */
export class InMemoryArchiveStore implements AtomicBeatAppendStore {
  readonly kind = 'memory' as const;
  private snapshot: ArchiveStoreSnapshot | null = null;
  private readonly mediaMap = new Map<string, { bytes: Uint8Array; mime: string }>();
  private readonly appliedOpIds = new Set<string>();

  async loadArchive(): Promise<ArchiveStoreSnapshot | null> {
    if (!this.snapshot) return null;
    return {
      version: this.snapshot.version,
      archive: cloneArchive(this.snapshot.archive),
      updatedAt: this.snapshot.updatedAt,
    };
  }

  async saveArchive(archive: ArchiveDocument, expectedVersion: number): Promise<ArchiveStoreSnapshot> {
    const currentVersion = this.snapshot?.version ?? 0;
    if (expectedVersion !== currentVersion) {
      throw new OptimisticConflictError(expectedVersion, currentVersion);
    }
    const copy = cloneArchive(archive);
    validateArchive(copy);
    const nextVersion = currentVersion + 1;
    const updatedAt = nowIso();
    copy.rev = nextVersion;
    copy.savedAt = updatedAt;
    this.snapshot = { version: nextVersion, archive: copy, updatedAt };
    return {
      version: nextVersion,
      archive: cloneArchive(copy),
      updatedAt,
    };
  }

  async appendBeat(beat: BeatRecord, clientOpId: string): Promise<ArchiveStoreSnapshot> {
    assertDomain(clientOpId.trim().length > 0, 'clientOpId 不能为空');
    assertDomain(this.snapshot !== null, '尚未初始化档案，无法原子追加瞬间');
    if (this.appliedOpIds.has(clientOpId)) {
      return {
        version: this.snapshot.version,
        archive: cloneArchive(this.snapshot.archive),
        updatedAt: this.snapshot.updatedAt,
      };
    }
    const nextArchive = cloneArchive(this.snapshot.archive);
    nextArchive.beats.push(cloneArchive(beat));
    const saved = await this.saveArchive(nextArchive, this.snapshot.version);
    this.appliedOpIds.add(clientOpId);
    return saved;
  }

  async hasMedia(sha256: string): Promise<boolean> {
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    return this.mediaMap.has(sha256);
  }

  async putMedia(sha256: string, data: Uint8Array, mime: string): Promise<void> {
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    assertDomain(data.byteLength > 0, '媒体内容不能为空');
    assertDomain((await sha256Hex(data)) === sha256, `媒体 SHA-256 校验失败：${sha256}`);
    if (!this.mediaMap.has(sha256)) {
      this.mediaMap.set(sha256, { bytes: data.slice(), mime });
    }
  }

  async getMediaBytes(sha256: string): Promise<Uint8Array | null> {
    assertDomain(HASH_PATTERN.test(sha256), '媒体 SHA-256 格式无效');
    const found = this.mediaMap.get(sha256);
    return found ? found.bytes.slice() : null;
  }
}
