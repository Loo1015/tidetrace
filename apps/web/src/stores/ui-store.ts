import type { MediaRef } from '@tidetrace/core';
import { type ThemeId, isThemeId } from '@tidetrace/ui-tokens';
import { create } from 'zustand';

const STORAGE_KEYS = {
  theme: 'lifeline.ui.theme',
  reducedMotion: 'lifeline.ui.reducedMotion',
  skyTransition: 'lifeline.skyTransition',
  privateMode: 'lifeline.ui.photoPrivacy',
  quietMode: 'lifeline.ui.quietMode',
} as const;

export const THEME_COLORS: Readonly<Record<ThemeId, string>> = {
  a: '#1c1230',
  b: '#141013',
  c: '#0b1020',
  d: '#23162b',
};

export type DrawerState =
  | { readonly kind: 'beat'; readonly beatId: string }
  | { readonly kind: 'act'; readonly actId: string }
  | { readonly kind: 'person'; readonly personId: string }
  | { readonly kind: 'self' };

export interface LightboxMediaItem {
  readonly media: MediaRef;
  readonly beatId?: string;
  readonly beatTitle?: string;
  readonly date?: string;
  readonly place?: string;
  readonly actTitle?: string;
}

export interface LightboxState {
  readonly items: readonly LightboxMediaItem[];
  readonly index: number;
}

export interface ToastAction {
  readonly label: string;
  readonly onAction: () => void | Promise<void>;
}

export interface ToastItem {
  readonly id: string;
  readonly message: string;
  readonly tone: 'info' | 'success' | 'warn' | 'error';
  readonly action?: ToastAction;
}

export interface PushToastInput {
  readonly message: string;
  readonly tone?: ToastItem['tone'];
  readonly action?: ToastAction;
  readonly durationMs?: number;
}

export interface UiState {
  theme: ThemeId;
  reducedMotion: boolean;
  skyTransition: boolean;
  privateMode: boolean;
  quietMode: boolean;
  drawer: DrawerState | null;
  lightbox: LightboxState | null;
  botOpen: boolean;
  bypassMobileGuidance: boolean;
  toasts: ToastItem[];
  setTheme: (theme: ThemeId) => void;
  setReducedMotion: (reduced: boolean) => void;
  toggleReducedMotion: () => void;
  setSkyTransition: (enabled: boolean) => void;
  toggleSkyTransition: () => void;
  setPrivateMode: (enabled: boolean) => void;
  togglePrivateMode: () => void;
  setQuietMode: (enabled: boolean) => void;
  toggleQuietMode: () => void;
  openDrawer: (drawer: DrawerState) => void;
  closeDrawer: () => void;
  openLightbox: (lightbox: LightboxState) => void;
  setLightboxIndex: (index: number) => void;
  closeLightbox: () => void;
  setBotOpen: (open: boolean) => void;
  toggleBotOpen: () => void;
  resetOverlays: () => void;
  setBypassMobileGuidance: (bypass: boolean) => void;
  pushToast: (input: PushToastInput) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

function safeReadStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 隐私模式或配额受限时静默忽略
  }
}

function prefersReducedMotionSystem(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function parseTriStateBool(raw: string | null, fallback: boolean): boolean {
  if (raw === null || raw === '' || raw === 'system') return fallback;
  if (raw === 'on' || raw === '1' || raw === 'true') return true;
  if (raw === 'off' || raw === '0' || raw === 'false') return false;
  return fallback;
}

function readInitialTheme(): ThemeId {
  const raw = safeReadStorage(STORAGE_KEYS.theme);
  return isThemeId(raw) ? raw : 'a';
}

export function applyDocumentUiPrefs(
  state: Pick<UiState, 'theme' | 'reducedMotion' | 'privateMode'>,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  root.dataset.reduced = state.reducedMotion ? '1' : '0';
  root.classList.toggle('photos-hidden', state.privateMode);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_COLORS[state.theme]);
  }
}

const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();
let toastSeq = 0;

function clearToastTimer(id: string): void {
  const timer = toastTimers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    toastTimers.delete(id);
  }
}

const initialPrefs = {
  theme: readInitialTheme(),
  reducedMotion: parseTriStateBool(
    safeReadStorage(STORAGE_KEYS.reducedMotion),
    prefersReducedMotionSystem(),
  ),
  skyTransition: parseTriStateBool(safeReadStorage(STORAGE_KEYS.skyTransition), true),
  privateMode: parseTriStateBool(safeReadStorage(STORAGE_KEYS.privateMode), false),
  quietMode: parseTriStateBool(
    safeReadStorage(STORAGE_KEYS.quietMode) ?? safeReadStorage('lifeline.bot.quiet'),
    false,
  ),
};

export const useUiStore = create<UiState>((set, get) => ({
  ...initialPrefs,
  drawer: null,
  lightbox: null,
  botOpen: false,
  bypassMobileGuidance: false,
  toasts: [],

  setTheme: (theme) => {
    safeWriteStorage(STORAGE_KEYS.theme, theme);
    set({ theme });
    applyDocumentUiPrefs({ ...get(), theme });
  },

  setReducedMotion: (reducedMotion) => {
    safeWriteStorage(STORAGE_KEYS.reducedMotion, reducedMotion ? 'on' : 'off');
    set({ reducedMotion });
    applyDocumentUiPrefs({ ...get(), reducedMotion });
  },

  toggleReducedMotion: () => {
    get().setReducedMotion(!get().reducedMotion);
  },

  setSkyTransition: (skyTransition) => {
    safeWriteStorage(STORAGE_KEYS.skyTransition, skyTransition ? 'on' : 'off');
    set({ skyTransition });
  },

  toggleSkyTransition: () => {
    get().setSkyTransition(!get().skyTransition);
  },

  setPrivateMode: (privateMode) => {
    safeWriteStorage(STORAGE_KEYS.privateMode, privateMode ? 'on' : 'off');
    set({ privateMode });
    applyDocumentUiPrefs({ ...get(), privateMode });
  },

  togglePrivateMode: () => {
    get().setPrivateMode(!get().privateMode);
  },

  setQuietMode: (quietMode) => {
    safeWriteStorage(STORAGE_KEYS.quietMode, quietMode ? 'on' : 'off');
    set({ quietMode });
  },

  toggleQuietMode: () => {
    get().setQuietMode(!get().quietMode);
  },

  openDrawer: (drawer) => set({ drawer }),
  closeDrawer: () => set({ drawer: null }),

  openLightbox: (lightbox) => {
    if (lightbox.items.length === 0) {
      set({ lightbox: null });
      return;
    }
    const rawIdx = Number.isFinite(lightbox.index) ? Math.trunc(lightbox.index) : 0;
    const clamped = Math.max(0, Math.min(lightbox.items.length - 1, rawIdx));
    set({
      lightbox: {
        items: [...lightbox.items],
        index: clamped,
      },
    });
  },
  setLightboxIndex: (index) =>
    set((state) => {
      const current = state.lightbox;
      if (!current || current.items.length === 0) return state;
      const len = current.items.length;
      const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
      const wrapped = ((safe % len) + len) % len;
      if (wrapped === current.index) return state;
      return {
        lightbox: {
          items: current.items,
          index: wrapped,
        },
      };
    }),
  closeLightbox: () => set({ lightbox: null }),
  setBotOpen: (botOpen) => set({ botOpen }),
  toggleBotOpen: () => set((state) => ({ botOpen: !state.botOpen })),
  resetOverlays: () => set({ drawer: null, lightbox: null, botOpen: false }),

  setBypassMobileGuidance: (bypassMobileGuidance) => set({ bypassMobileGuidance }),

  pushToast: ({ message, tone = 'info', action, durationMs = 4200 }) => {
    const id = `toast-${++toastSeq}`;
    const item: ToastItem = { id, message, tone, action };
    set((state) => ({ toasts: [...state.toasts.slice(-3), item] }));
    if (durationMs > 0) {
      const timer = setTimeout(() => {
        get().dismissToast(id);
      }, durationMs);
      toastTimers.set(id, timer);
    }
    return id;
  },

  dismissToast: (id) => {
    clearToastTimer(id);
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  clearToasts: () => {
    for (const id of toastTimers.keys()) {
      clearToastTimer(id);
    }
    set({ toasts: [] });
  },
}));
