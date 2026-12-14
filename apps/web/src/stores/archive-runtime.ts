import {
  type ArchiveDocument,
  type DemoAssetLoader,
  assertDomain,
  buildDemoArchive,
  createEmptyArchive,
} from '@tidetrace/core';
import {
  BrowserStore,
  type DirectoryPickerWindow,
  FolderStore,
  type GenerationSummary,
  MediaUrlCache,
  MemoryWebArchiveStore,
  type WebArchiveSnapshot,
  type WebArchiveStore,
  acquireBrowserOwnerLock,
  createWebDemoAssetLoader,
  isFolderStoreSupported,
} from '../adapters';

export const DEFAULT_ARCHIVE_TITLE = '汐迹 · 人生记录本';
export const LOCK_DENIED_WARNING = '当前存档已在另一个标签页打开，本页以只读模式浏览。';

export interface OpenedSession {
  readonly store: WebArchiveStore;
  readonly snapshot: WebArchiveSnapshot;
  readonly history: GenerationSummary[];
  readonly warningMessage: string | null;
}

export function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  return (
    typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError'
  );
}

export async function persistSnapshot(
  store: WebArchiveStore,
  archive: ArchiveDocument,
  expectedVersion: number,
  action: string,
  options?: {
    media?: ReadonlyMap<string, Uint8Array>;
    notes?: readonly string[];
    newSlot?: boolean;
  },
): Promise<WebArchiveSnapshot> {
  if (store.commitArchive) {
    return store.commitArchive(archive, expectedVersion, {
      action,
      media: options?.media,
      notes: options?.notes,
      newSlot: options?.newSlot,
    });
  }
  if (options?.media) {
    for (const [hash, bytes] of options.media) {
      await store.putMedia(hash, bytes, 'application/octet-stream');
    }
  }
  return store.saveArchive(archive, expectedVersion);
}

export async function readStoreHistory(store: WebArchiveStore): Promise<GenerationSummary[]> {
  if (!store.listHistory) return [];
  try {
    return await store.listHistory();
  } catch {
    return [];
  }
}

export class ArchiveRuntime {
  activeStore: WebArchiveStore | null = null;
  mediaCache: MediaUrlCache | null = null;
  undoSnapshot: ArchiveDocument | null = null;
  sessionToken = 0;
  private writeChain: Promise<unknown> = Promise.resolve();
  private justSavedTimer: ReturnType<typeof setTimeout> | undefined;

  nextToken(): number {
    this.sessionToken += 1;
    return this.sessionToken;
  }

  enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeChain.then(task, task);
    this.writeChain = run.catch(() => {});
    return run;
  }

  clearJustSavedTimer(): void {
    if (this.justSavedTimer !== undefined) {
      clearTimeout(this.justSavedTimer);
      this.justSavedTimer = undefined;
    }
  }

  scheduleJustSaved(token: number, onExpire: () => void): void {
    this.clearJustSavedTimer();
    this.justSavedTimer = setTimeout(() => {
      this.justSavedTimer = undefined;
      if (this.sessionToken !== token) return;
      onExpire();
    }, 800);
  }

  teardown(): void {
    this.clearJustSavedTimer();
    this.mediaCache?.revokeAll();
    this.mediaCache = null;
    this.activeStore?.close?.();
    this.activeStore = null;
    this.undoSnapshot = null;
  }

  activate(store: WebArchiveStore): void {
    this.activeStore = store;
    this.mediaCache = new MediaUrlCache((hash) => store.getMediaBytes(hash));
    this.undoSnapshot = null;
  }
}

export async function openDemoSession(
  loadAsset?: DemoAssetLoader,
  isStale?: () => boolean,
): Promise<OpenedSession | null> {
  const bundle = await buildDemoArchive({
    loadAsset: loadAsset ?? createWebDemoAssetLoader(),
  });
  if (isStale?.()) return null;

  const store = new MemoryWebArchiveStore('示例档案 · 苏屿的人生记录本');
  const snapshot = await persistSnapshot(store, bundle.data, 0, '载入示例档案', {
    media: bundle.media,
    newSlot: true,
  });
  if (isStale?.()) {
    store.close();
    return null;
  }
  const history = await readStoreHistory(store);
  if (isStale?.()) {
    store.close();
    return null;
  }
  return { store, snapshot, history, warningMessage: null };
}

export async function openBrowserSession(
  createFresh: boolean,
  isStale: () => boolean,
): Promise<OpenedSession | null> {
  let store: BrowserStore | null = null;
  let releaseLock: (() => void) | null = null;
  try {
    releaseLock = await acquireBrowserOwnerLock();
    if (isStale()) {
      releaseLock?.();
      return null;
    }
    const lockDenied = releaseLock === null;
    store = await BrowserStore.open({ readOnly: lockDenied, releaseLock });
    releaseLock = null;
    if (isStale()) {
      store.close();
      return null;
    }
    const existing = await store.loadArchive();
    if (isStale()) {
      store.close();
      return null;
    }

    let snapshot: WebArchiveSnapshot;
    if (existing && createFresh) {
      assertDomain(
        !store.readOnly && !existing.readOnly,
        '当前存档处于只读模式，无法新建空白记录本。',
      );
      const fresh = createEmptyArchive(DEFAULT_ARCHIVE_TITLE, false);
      snapshot = await persistSnapshot(store, fresh, existing.version, '新建空白记录本', {
        newSlot: true,
      });
    } else if (existing) {
      snapshot = existing;
    } else {
      assertDomain(!lockDenied, '浏览器本地存储正被另一标签页占用，无法初始化新档案。');
      const fresh = createEmptyArchive(DEFAULT_ARCHIVE_TITLE, false);
      snapshot = await persistSnapshot(store, fresh, 0, '新建记录本', { newSlot: true });
    }

    if (isStale()) {
      store.close();
      return null;
    }
    const history = await readStoreHistory(store);
    if (isStale()) {
      store.close();
      return null;
    }
    const warningMessage = snapshot.warning ?? (lockDenied ? LOCK_DENIED_WARNING : null);
    return { store, snapshot, history, warningMessage };
  } catch (err) {
    releaseLock?.();
    store?.close();
    throw err;
  }
}

export async function pickFolderHandle(): Promise<
  { status: 'picked'; handle: Awaited<ReturnType<NonNullable<DirectoryPickerWindow['showDirectoryPicker']>>> }
  | { status: 'aborted' }
> {
  assertDomain(
    isFolderStoreSupported(),
    '当前浏览器不支持本地文件夹存取，请使用最新版 Chrome 或 Edge。',
  );
  try {
    const handle = await (window as DirectoryPickerWindow).showDirectoryPicker!({
      mode: 'readwrite',
    });
    return { status: 'picked', handle };
  } catch (err) {
    if (isAbortError(err)) return { status: 'aborted' };
    throw err;
  }
}

export async function openFolderSession(
  handle: Parameters<typeof FolderStore.connect>[0],
  create: boolean,
  isStale: () => boolean,
): Promise<OpenedSession | null> {
  const store = await FolderStore.connect(handle, { create });
  if (isStale()) {
    store.close();
    return null;
  }
  const existing = await store.loadArchive();
  if (isStale()) {
    store.close();
    return null;
  }
  const snapshot =
    existing ??
    (await persistSnapshot(
      store,
      createEmptyArchive(DEFAULT_ARCHIVE_TITLE, false),
      0,
      '初始化文件夹档案',
      { newSlot: true },
    ));
  if (isStale()) {
    store.close();
    return null;
  }
  const history = await readStoreHistory(store);
  if (isStale()) {
    store.close();
    return null;
  }
  return { store, snapshot, history, warningMessage: snapshot.warning ?? null };
}

export async function openCustomSession(
  store: WebArchiveStore,
  initial: { data: ArchiveDocument; media?: ReadonlyMap<string, Uint8Array> } | undefined,
  isStale: () => boolean,
): Promise<OpenedSession | null> {
  let snapshot = await store.loadArchive();
  if (isStale()) {
    store.close?.();
    return null;
  }
  if (initial) {
    snapshot = await persistSnapshot(store, initial.data, snapshot?.version ?? 0, '载入自定义档案', {
      media: initial.media,
      newSlot: true,
    });
  } else if (!snapshot) {
    snapshot = await persistSnapshot(
      store,
      createEmptyArchive(DEFAULT_ARCHIVE_TITLE, false),
      0,
      '初始化自定义档案',
      { newSlot: true },
    );
  }
  if (isStale()) {
    store.close?.();
    return null;
  }
  const history = await readStoreHistory(store);
  if (isStale()) {
    store.close?.();
    return null;
  }
  return { store, snapshot, history, warningMessage: snapshot.warning ?? null };
}
