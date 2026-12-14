import { create } from 'zustand';
import type { ThemeId } from '@tidetrace/ui-tokens';

interface UiState {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
}

export const useUiStore = create<UiState>((set) => ({
  theme: 'a',
  setTheme: (theme) => {
    document.documentElement.dataset.theme = theme;
    set({ theme });
  },
}));
