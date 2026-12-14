import {
  type ArchiveDocument,
  type GenerationRecord,
  InMemoryArchiveStore,
  OptimisticConflictError,
  assertDomain,
  cloneArchive,
  createId,
  prepareGeneration,
  verifyArchiveMedia,
} from '@tidetrace/core';
import type {
  CommitArchiveOptions,
  GenerationSummary,
  WebArchiveSnapshot,
  WebArchiveStore,
} from './storage-types';

const MAX_HISTORY = 64;

export class MemoryWebArchiveStore implements WebArchiveStore {
  readonly kind = 'memory' as const;
  readonly label: string;
  readonly readOnly = false;

  private readonly inner = new InMemoryArchiveStore();
  private readonly generations: GenerationRecord[] = [];

  constructor(label = '内存临时档案') {
    this.label = label;
  }

  async loadArchive(): Promise<WebArchiveSnapshot | null> {
    return this.inner.loadArchive();
  }

  async saveArchive(archive: ArchiveDocument, expectedVersion: number): Promise<WebArchiveSnapshot> {
    return this.commitArchive(archive, expectedVersion, { action: '保存更改' });
  }

  async commitArchive(
    archive: ArchiveDocument,
    expectedVersion: number,
    op: CommitArchiveOptions,
  ): Promise<WebArchiveSnapshot> {
    const latest = this.generations.at(-1) ?? null;
    const liveSeq = latest?.seq ?? 0;
    if (liveSeq !== expectedVersion) {
      throw new OptimisticConflictError(expectedVersion, liveSeq);
    }

    if (op.media) {
      for (const [hash, bytes] of op.media) {
        await this.inner.putMedia(hash, bytes, 'application/octet-stream');
      }
    }

    const next = prepareGeneration(latest, archive, {
      id: createId(),
      action: op.action,
      notes: op.notes ? [...op.notes] : [],
      newSlot: op.newSlot,
    });

    const saved = await this.inner.saveArchive(next.archive, expectedVersion);
    const recorded: GenerationRecord = {
      ...next,
      seq: saved.version,
      at: saved.updatedAt,
      archive: cloneArchive(saved.archive),
    };
    this.generations.push(recorded);

    return {
      version: saved.version,
      archive: saved.archive,
      updatedAt: saved.updatedAt,
    };
  }

  async hasMedia(sha256: string): Promise<boolean> {
    return this.inner.hasMedia(sha256);
  }

  async putMedia(sha256: string, data: Uint8Array, mime: string): Promise<void> {
    return this.inner.putMedia(sha256, data, mime);
  }

  async getMediaBytes(sha256: string): Promise<Uint8Array | null> {
    return this.inner.getMediaBytes(sha256);
  }

  async listHistory(): Promise<GenerationSummary[]> {
    return this.generations
      .slice()
      .reverse()
      .slice(0, MAX_HISTORY)
      .map((g) => ({
        id: g.id,
        seq: g.seq,
        action: g.action,
        at: g.at,
        parent: g.parent,
      }));
  }

  async restoreGeneration(id: string): Promise<WebArchiveSnapshot> {
    const found = this.generations.find((g) => g.id === id);
    assertDomain(found !== undefined, '找不到该历史版本');
    await verifyArchiveMedia(found.archive, (hash) => this.getMediaBytes(hash));
    const currentVersion = this.generations.at(-1)?.seq ?? 0;
    return this.commitArchive(found.archive, currentVersion, {
      action: '恢复历史版本',
      newSlot: true,
    });
  }

  close(): void {
    // 内存存储无须关闭外部句柄
  }
}
