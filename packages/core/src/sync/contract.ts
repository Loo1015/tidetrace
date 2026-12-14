import type { ArchiveDocument, BeatRecord } from '../schema/archive.ts';

export type ArchiveStoreKind = 'browser' | 'folder' | 'native' | 'cloud' | 'memory';

export interface ArchiveStoreSnapshot {
  version: number;
  archive: ArchiveDocument;
  updatedAt: string;
}

export interface CommitOperation {
  id: string;
  action: string;
  newSlot?: boolean;
  slotId?: string;
  previous?: string | null;
  notes?: string[];
}

export interface GenerationRecord {
  id: string;
  parent: string | null;
  seq: number;
  slotId: string;
  previous: string | null;
  action: string;
  notes: string[];
  at: string;
  archive: ArchiveDocument;
  fixes?: string[];
  problem?: string;
}

export class OptimisticConflictError extends Error {
  readonly expectedVersion: number;
  readonly actualVersion: number;

  constructor(expectedVersion: number, actualVersion: number, message?: string) {
    super(
      message ??
        `存档已变更（期望版本 ${expectedVersion}，当前版本 ${actualVersion}）。请刷新后重试。`,
    );
    this.name = 'OptimisticConflictError';
    this.expectedVersion = expectedVersion;
    this.actualVersion = actualVersion;
  }
}

/**
 * 统一存储契约：BrowserStore / FolderStore / NativeStore / CloudStore 四轨平级（外加测试用 memory）。
 */
export interface ArchiveStore {
  readonly kind: ArchiveStoreKind;
  loadArchive(): Promise<ArchiveStoreSnapshot | null>;
  saveArchive(archive: ArchiveDocument, expectedVersion: number): Promise<ArchiveStoreSnapshot>;
  hasMedia(sha256: string): Promise<boolean>;
  putMedia(sha256: string, data: Uint8Array, mime: string): Promise<void>;
  getMediaBytes(sha256: string): Promise<Uint8Array | null>;
}

/**
 * ADR-002：支持幂等单条瞬间原子追加（POST /api/archive/beats）的存储扩展接口。
 */
export interface AtomicBeatAppendStore extends ArchiveStore {
  appendBeat(beat: BeatRecord, clientOpId: string): Promise<ArchiveStoreSnapshot>;
}
