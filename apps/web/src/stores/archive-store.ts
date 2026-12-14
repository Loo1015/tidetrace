import {
  type ActRecord,
  type ArchiveDocument,
  type ArchiveStoreKind,
  type BeatRecord,
  type DemoAssetLoader,
  type PersonRecord,
  type SceneRecord,
  type SelfProfile,
  assertDomain,
  cloneArchive,
  validateArchive,
} from '@tidetrace/core';
import { create } from 'zustand';
import {
  type BrowserArchiveProbe,
  type GenerationSummary,
  type WebArchiveSnapshot,
  type WebArchiveStore,
  probeBrowserArchive,
} from '../adapters';
import {
  type AddBeatInput,
  type ArchiveMetaPatch,
  type SelfProfilePatch,
  type UpdateBeatPatch,
  type UpsertActInput,
  type UpsertPersonInput,
  type UpsertSceneInput,
  applyAddBeat,
  applyDeleteAct,
  applyDeleteBeat,
  applyDeletePerson,
  applyDeleteScene,
  applyMoveNode,
  applyReorderNodes,
  applyUpdateArchiveMeta,
  applyUpdateBeat,
  applyUpdateSelfProfile,
  applyUpsertAct,
  applyUpsertPerson,
  applyUpsertScene,
} from './archive-mutations';
import {
  ArchiveRuntime,
  type OpenedSession,
  openBrowserSession,
  openCustomSession,
  openDemoSession,
  openFolderSession,
  persistSnapshot,
  pickFolderHandle,
  readStoreHistory,
  toErrorMessage,
} from './archive-runtime';
import { navigateTo } from './router';

export type ArchiveStatus = 'idle' | 'loading' | 'ready' | 'error';
export type ArchiveSaveState = 'saved' | 'saving' | 'just-saved' | 'error';

export interface MutateArchiveOptions {
  readonly media?: ReadonlyMap<string, Uint8Array>;
  readonly allowUndo?: boolean;
  readonly newSlot?: boolean;
  readonly notes?: readonly string[];
}

export interface ArchiveState {
  status: ArchiveStatus;
  saveState: ArchiveSaveState;
  storeKind: ArchiveStoreKind | null;
  storeLabel: string;
  readOnly: boolean;
  version: number;
  mediaEpoch: number;
  archive: ArchiveDocument | null;
  history: GenerationSummary[];
  browserSummary: BrowserArchiveProbe | null;
  errorMessage: string | null;
  warningMessage: string | null;
  canUndo: boolean;

  probeBrowser: () => Promise<BrowserArchiveProbe>;
  openDemoArchive: (options?: { loadAsset?: DemoAssetLoader; navigate?: boolean }) => Promise<void>;
  openBrowserArchive: (options?: { createFresh?: boolean; navigate?: boolean }) => Promise<void>;
  openFolderArchive: (options?: { create?: boolean; navigate?: boolean }) => Promise<void>;
  openCustomStore: (
    store: WebArchiveStore,
    initial?: { data: ArchiveDocument; media?: ReadonlyMap<string, Uint8Array> },
    options?: { navigate?: boolean },
  ) => Promise<void>;
  closeArchiveToWelcome: () => void;

  mutateArchive: <T>(
    action: string,
    mutator: (draft: ArchiveDocument) => T,
    options?: MutateArchiveOptions,
  ) => Promise<T>;
  undoLastChange: () => Promise<boolean>;
  importArchiveBundle: (
    data: ArchiveDocument,
    media: ReadonlyMap<string, Uint8Array>,
    actionLabel?: string,
  ) => Promise<void>;
  restoreHistoryVersion: (generationId: string) => Promise<void>;

  resolveMediaUrl: (sha256: string, mimeHint?: string) => Promise<string | null>;
  getMediaBytes: (sha256: string) => Promise<Uint8Array | null>;

  addBeat: (input: AddBeatInput, media?: ReadonlyMap<string, Uint8Array>) => Promise<BeatRecord>;
  updateBeat: (
    beatId: string,
    patch: UpdateBeatPatch,
    media?: ReadonlyMap<string, Uint8Array>,
  ) => Promise<BeatRecord>;
  deleteBeat: (beatId: string) => Promise<void>;
  moveNode: (nodeId: string, targetParentKey: string) => Promise<void>;
  reorderNodes: (parentKey: string, orderedIds: readonly string[]) => Promise<void>;
  upsertAct: (input: UpsertActInput) => Promise<ActRecord>;
  deleteAct: (actId: string) => Promise<void>;
  upsertScene: (input: UpsertSceneInput) => Promise<SceneRecord>;
  deleteScene: (sceneId: string) => Promise<void>;
  upsertPerson: (
    input: UpsertPersonInput,
    media?: ReadonlyMap<string, Uint8Array>,
  ) => Promise<PersonRecord>;
  deletePerson: (personId: string) => Promise<void>;
  updateSelfProfile: (
    patch: SelfProfilePatch,
    media?: ReadonlyMap<string, Uint8Array>,
  ) => Promise<SelfProfile>;
  updateArchiveMeta: (patch: ArchiveMetaPatch) => Promise<void>;
}

const runtime = new ArchiveRuntime();

export const useArchiveStore = create<ArchiveState>((set, get) => {
  const applyOpened = (session: OpenedSession): void => {
    runtime.activate(session.store);
    set((state) => ({
      status: 'ready',
      saveState: 'saved',
      storeKind: session.store.kind,
      storeLabel: session.store.label,
      readOnly: Boolean(session.store.readOnly || session.snapshot.readOnly),
      version: session.snapshot.version,
      mediaEpoch: state.mediaEpoch + 1,
      archive: session.snapshot.archive,
      history: session.history,
      warningMessage: session.warningMessage,
      errorMessage: null,
      canUndo: false,
    }));
  };

  const commitWrite = async (
    token: number,
    store: WebArchiveStore,
    writeFn: () => Promise<WebArchiveSnapshot>,
    nextUndo: ArchiveDocument | null,
    revokeMedia: boolean,
  ): Promise<boolean> => {
    set({ saveState: 'saving', errorMessage: null });
    try {
      const saved = await writeFn();
      if (runtime.sessionToken !== token) return false;
      if (revokeMedia) runtime.mediaCache?.revokeAll();
      runtime.undoSnapshot = nextUndo;
      const history = await readStoreHistory(store);
      if (runtime.sessionToken !== token) return false;
      set((state) => ({
        archive: saved.archive,
        version: saved.version,
        mediaEpoch: revokeMedia ? state.mediaEpoch + 1 : state.mediaEpoch,
        history,
        saveState: 'just-saved',
        canUndo: runtime.undoSnapshot !== null,
        errorMessage: null,
      }));
      runtime.scheduleJustSaved(token, () => {
        if (get().saveState === 'just-saved') set({ saveState: 'saved' });
      });
      return true;
    } catch (err) {
      if (runtime.sessionToken === token) {
        set({ saveState: 'error', errorMessage: toErrorMessage(err) });
      }
      throw err;
    }
  };

  const beginOpening = (teardownFirst: boolean): number => {
    const token = runtime.nextToken();
    if (teardownFirst) runtime.teardown();
    set((state) => ({
      status: 'loading',
      errorMessage: null,
      warningMessage: null,
      ...(teardownFirst
        ? { archive: null, canUndo: false, mediaEpoch: state.mediaEpoch + 1 }
        : {}),
    }));
    return token;
  };

  return {
    status: 'idle',
    saveState: 'saved',
    storeKind: null,
    storeLabel: '',
    readOnly: false,
    version: 0,
    mediaEpoch: 0,
    archive: null,
    history: [],
    browserSummary: null,
    errorMessage: null,
    warningMessage: null,
    canUndo: false,

    probeBrowser: async () => {
      const summary = await probeBrowserArchive();
      set({ browserSummary: summary });
      return summary;
    },

    openDemoArchive: async (options = {}) => {
      const token = beginOpening(false);
      try {
        const session = await openDemoSession(options.loadAsset, () => runtime.sessionToken !== token);
        if (!session || runtime.sessionToken !== token) return;
        runtime.teardown();
        applyOpened(session);
        if (options.navigate !== false) navigateTo('#/timeline');
      } catch (err) {
        if (runtime.sessionToken === token) set({ status: 'error', errorMessage: toErrorMessage(err) });
      }
    },

    openBrowserArchive: async (options = {}) => {
      // B4.4：在申请浏览器锁之前先释放已有会话与锁
      const token = beginOpening(true);
      try {
        const session = await openBrowserSession(
          options.createFresh === true,
          () => runtime.sessionToken !== token,
        );
        if (!session || runtime.sessionToken !== token) return;
        applyOpened(session);
        set({
          browserSummary: {
            exists: true,
            title: session.snapshot.archive.meta.title,
            beatCount: session.snapshot.archive.beats.length,
            savedAt: session.snapshot.updatedAt,
          },
        });
        if (options.navigate !== false) navigateTo('#/timeline');
      } catch (err) {
        if (runtime.sessionToken === token) set({ status: 'error', errorMessage: toErrorMessage(err) });
      }
    },

    openFolderArchive: async (options = {}) => {
      let picked;
      try {
        picked = await pickFolderHandle();
      } catch (err) {
        set({ status: 'error', errorMessage: toErrorMessage(err) });
        return;
      }
      if (picked.status === 'aborted') return;

      const token = beginOpening(true);
      try {
        const session = await openFolderSession(
          picked.handle,
          options.create === true,
          () => runtime.sessionToken !== token,
        );
        if (!session || runtime.sessionToken !== token) return;
        applyOpened(session);
        if (options.navigate !== false) navigateTo('#/timeline');
      } catch (err) {
        if (runtime.sessionToken === token) set({ status: 'error', errorMessage: toErrorMessage(err) });
      }
    },

    openCustomStore: async (store, initial, options = {}) => {
      const token = beginOpening(true);
      try {
        const session = await openCustomSession(store, initial, () => runtime.sessionToken !== token);
        if (!session || runtime.sessionToken !== token) return;
        applyOpened(session);
        if (options.navigate === true) navigateTo('#/timeline');
      } catch (err) {
        store.close?.();
        if (runtime.sessionToken === token) set({ status: 'error', errorMessage: toErrorMessage(err) });
        throw err;
      }
    },

    closeArchiveToWelcome: () => {
      runtime.nextToken();
      runtime.teardown();
      set((state) => ({
        status: 'idle',
        saveState: 'saved',
        storeKind: null,
        storeLabel: '',
        readOnly: false,
        version: 0,
        mediaEpoch: state.mediaEpoch + 1,
        archive: null,
        history: [],
        errorMessage: null,
        warningMessage: null,
        canUndo: false,
      }));
      navigateTo('#/welcome');
      void get().probeBrowser();
    },

    mutateArchive: <T,>(
      action: string,
      mutator: (draft: ArchiveDocument) => T,
      options?: MutateArchiveOptions,
    ): Promise<T> => {
      const token = runtime.sessionToken;
      return runtime.enqueueWrite(async () => {
        assertDomain(runtime.sessionToken === token, '存档会话已切换，取消过期的写入操作');
        const state = get();
        const store = runtime.activeStore;
        assertDomain(store !== null && state.archive !== null, '当前未打开任何档案');
        assertDomain(!state.readOnly && !store.readOnly, '当前档案处于只读模式，无法修改');

        const previous = cloneArchive(state.archive);
        const draft = cloneArchive(state.archive);
        let result: T;
        try {
          result = mutator(draft);
          validateArchive(draft);
        } catch (err) {
          set({ saveState: 'error', errorMessage: toErrorMessage(err) });
          throw err;
        }
        await commitWrite(
          token,
          store,
          () => persistSnapshot(store, draft, state.version, action, options),
          options?.allowUndo === false ? null : previous,
          false,
        );
        return result;
      });
    },

    undoLastChange: () => {
      const token = runtime.sessionToken;
      return runtime.enqueueWrite(async () => {
        if (runtime.sessionToken !== token) return false;
        const state = get();
        const store = runtime.activeStore;
        if (!store || !runtime.undoSnapshot || state.readOnly || store.readOnly) return false;
        const target = cloneArchive(runtime.undoSnapshot);
        validateArchive(target);
        return commitWrite(
          token,
          store,
          () => persistSnapshot(store, target, state.version, '撤回上一步'),
          null,
          false,
        );
      });
    },

    importArchiveBundle: async (data, media, actionLabel = '导入档案包') => {
      if (!runtime.activeStore) {
        await get().openBrowserArchive({ createFresh: false, navigate: false });
      }
      const token = runtime.sessionToken;
      await runtime.enqueueWrite(async () => {
        const store = runtime.activeStore;
        assertDomain(runtime.sessionToken === token && store !== null, '无法导入到当前存档');
        const state = get();
        assertDomain(!state.readOnly && !store.readOnly, '当前档案处于只读模式，无法导入');
        const copy = cloneArchive(data);
        validateArchive(copy);
        await commitWrite(
          token,
          store,
          () => persistSnapshot(store, copy, state.version, actionLabel, { media, newSlot: true }),
          null,
          true,
        );
      });
    },

    restoreHistoryVersion: async (generationId) => {
      const token = runtime.sessionToken;
      await runtime.enqueueWrite(async () => {
        const store = runtime.activeStore;
        assertDomain(runtime.sessionToken === token && store !== null, '当前未打开任何档案');
        const state = get();
        assertDomain(!state.readOnly && !store.readOnly, '当前档案处于只读模式，无法恢复');
        assertDomain(
          typeof store.restoreGeneration === 'function',
          '当前存储后端不支持恢复历史版本',
        );
        const restore = store.restoreGeneration.bind(store);
        await commitWrite(token, store, () => restore(generationId), null, true);
      });
    },

    resolveMediaUrl: (sha256, mimeHint) =>
      runtime.mediaCache ? runtime.mediaCache.getUrl(sha256, mimeHint) : Promise.resolve(null),
    getMediaBytes: (sha256) =>
      runtime.activeStore ? runtime.activeStore.getMediaBytes(sha256) : Promise.resolve(null),

    addBeat: (input, media) =>
      get().mutateArchive('新增瞬间', (draft) => applyAddBeat(draft, input), { media }),
    updateBeat: (beatId, patch, media) =>
      get().mutateArchive('编辑瞬间', (draft) => applyUpdateBeat(draft, beatId, patch), { media }),
    deleteBeat: (beatId) =>
      get().mutateArchive('删除瞬间', (draft) => applyDeleteBeat(draft, beatId)),
    moveNode: (nodeId, targetParentKey) =>
      get().mutateArchive('移动条目', (draft) => applyMoveNode(draft, nodeId, targetParentKey)),
    reorderNodes: (parentKey, orderedIds) =>
      get().mutateArchive('调整顺序', (draft) => applyReorderNodes(draft, parentKey, orderedIds)),
    upsertAct: (input) =>
      get().mutateArchive(input.id ? '编辑幕' : '新建幕', (draft) => applyUpsertAct(draft, input)),
    deleteAct: (actId) =>
      get().mutateArchive('删除幕', (draft) => applyDeleteAct(draft, actId)),
    upsertScene: (input) =>
      get().mutateArchive(input.id ? '编辑场' : '新建场', (draft) => applyUpsertScene(draft, input)),
    deleteScene: (sceneId) =>
      get().mutateArchive('删除场', (draft) => applyDeleteScene(draft, sceneId)),
    upsertPerson: (input, media) =>
      get().mutateArchive(
        input.id ? '编辑人物' : '新增人物',
        (draft) => applyUpsertPerson(draft, input),
        { media },
      ),
    deletePerson: (personId) =>
      get().mutateArchive('删除人物', (draft) => applyDeletePerson(draft, personId)),
    updateSelfProfile: (patch, media) =>
      get().mutateArchive('更新个人资料', (draft) => applyUpdateSelfProfile(draft, patch), {
        media,
      }),
    updateArchiveMeta: async (patch) => {
      await get().mutateArchive('更新档案设置', (draft) => {
        applyUpdateArchiveMeta(draft, patch);
      });
    },
  };
});
