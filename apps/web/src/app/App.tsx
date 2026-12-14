import { THEMES, type ThemeId } from '@tidetrace/ui-tokens';
import { createEmptyArchive } from '@tidetrace/core';
import { useMemo } from 'react';
import { useUiStore } from '../stores/ui-store';

export function App() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const sampleMeta = useMemo(() => createEmptyArchive('汐迹 · 人生记录本', false), []);

  return (
    <main className="tt-bootstrap-shell">
      <section className="tt-bootstrap-card">
        <h1 className="tt-bootstrap-title">{sampleMeta.meta.title}</h1>
        <p className="tt-bootstrap-sub">
          潮落有汐迹，心中有希冀。Vite + React 19 + TypeScript 工作区骨架已就绪，历史纯原生基线已封存于
          {' '}
          <code>v0.2.0-vanilla</code>。
        </p>
        <div className="tt-theme-row" role="group" aria-label="四套暮光主题">
          {(Object.keys(THEMES) as ThemeId[]).map((id) => (
            <button
              key={id}
              type="button"
              className="tt-theme-btn"
              aria-pressed={theme === id}
              onClick={() => setTheme(id)}
            >
              {THEMES[id].name}
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
