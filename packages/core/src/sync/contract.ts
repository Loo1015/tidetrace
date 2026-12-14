import type { ArchiveDocument } from '../schema/archive.ts';

export interface ArchiveStoreSnapshot {
  version: number;
  archive: ArchiveDocument;
  updatedAt: string;
}

/**
 * 统一存储契约：BrowserStore / FolderStore / NativeStore / CloudStore 四轨平级。
 */
export interface ArchiveStore {
  readonly kind: 'browser' | 'folder' | 'native' | 'cloud';
  loadArchive(): Promise<ArchiveStoreSnapshot | null>;
  saveArchive(archive: ArchiveDocument, expectedVersion: number): Promise<ArchiveStoreSnapshot>;
  hasMedia(sha256: string): Promise<boolean>;
  putMedia(sha256: string, data: Uint8Array, mime: string): Promise<void>;
  getMediaBytes(sha256: string): Promise<Uint8Array | null>;
}
