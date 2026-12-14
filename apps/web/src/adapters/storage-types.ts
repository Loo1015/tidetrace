import type { ArchiveDocument, ArchiveStore, ArchiveStoreSnapshot } from '@tidetrace/core';

/**
 * 将 Uint8Array 复制为严格 ArrayBuffer 支撑的视图，避免 TS 5.8 严格模式下
 * Uint8Array<ArrayBufferLike> 与 BlobPart / BufferSource 的类型冲突。
 */
export function toArrayBufferBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export interface GenerationSummary {
  readonly id: string;
  readonly seq: number;
  readonly action: string;
  readonly at: string;
  readonly parent: string | null;
}

export interface WebArchiveSnapshot extends ArchiveStoreSnapshot {
  readonly warning?: string;
  readonly readOnly?: boolean;
  readonly fixes?: readonly string[];
}

export interface BrowserArchiveProbe {
  readonly exists: boolean;
  readonly title?: string;
  readonly beatCount?: number;
  readonly savedAt?: string;
}

export interface CommitArchiveOptions {
  readonly action: string;
  readonly media?: ReadonlyMap<string, Uint8Array>;
  readonly notes?: readonly string[];
  readonly newSlot?: boolean;
}

export interface WebArchiveStore extends ArchiveStore {
  readonly label: string;
  readonly readOnly?: boolean;
  loadArchive(): Promise<WebArchiveSnapshot | null>;
  commitArchive?(
    archive: ArchiveDocument,
    expectedVersion: number,
    op: CommitArchiveOptions,
  ): Promise<WebArchiveSnapshot>;
  listHistory?(): Promise<GenerationSummary[]>;
  restoreGeneration?(id: string): Promise<WebArchiveSnapshot>;
  close?(): void;
}

export interface FsWritableFileStream {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

export interface FsFileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(options?: {
    keepExistingData?: boolean;
    mode?: 'exclusive' | 'siloed';
  }): Promise<FsWritableFileStream>;
}

export interface FsDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsDirectoryHandle>;
  values(): AsyncIterableIterator<FsFileHandle | FsDirectoryHandle>;
}

export interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
    id?: string;
    startIn?: string;
  }) => Promise<FsDirectoryHandle>;
}

export function isFolderStoreSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function'
  );
}
