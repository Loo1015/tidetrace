import type { ArchiveDocument } from '@tidetrace/core';
import { runSpringAnimation } from '@tidetrace/engines';
import { THEMES } from '@tidetrace/ui-tokens';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { type DrawerState, useUiStore } from '../stores/ui-store';
import { DetailDrawerBeat } from './DetailDrawerBeat';
import {
  DetailDrawerAct,
  DetailDrawerPerson,
  DetailDrawerSelf,
} from './DetailDrawerEntities';

export interface DetailDrawerProps {
  readonly archive: ArchiveDocument;
}

interface DetailDrawerPanelProps {
  readonly archive: ArchiveDocument;
  readonly drawer: DrawerState;
}

function getDrawerKey(drawer: DrawerState): string {
  switch (drawer.kind) {
    case 'beat':
      return `beat:${drawer.beatId}`;
    case 'act':
      return `act:${drawer.actId}`;
    case 'person':
      return `person:${drawer.personId}`;
    case 'self':
      return 'self';
  }
}

function getDrawerHeading(drawer: DrawerState): string {
  switch (drawer.kind) {
    case 'beat':
      return '瞬间速览';
    case 'act':
      return '幕内速览';
    case 'person':
      return '人物速览';
    case 'self':
      return '我的档案';
  }
}

function DetailDrawerPanel({ archive, drawer }: DetailDrawerPanelProps) {
  const closeDrawer = useUiStore((s) => s.closeDrawer);
  const panelRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // 焦点接管与关闭恢复（若关闭时 Lightbox 仍打开则跳过焦点恢复）
  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus({ preventScroll: true });

    return () => {
      if (useUiStore.getState().lightbox !== null) return;
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, []);

  // 弹簧入场动画：同步预置 translate3d(100%, 0, 0) 防止首帧闪现，直接操作 DOM transform
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const { theme, reducedMotion } = useUiStore.getState();
    const preset = THEMES[theme].spring;
    panel.style.transform = reducedMotion ? 'translate3d(0%, 0, 0)' : 'translate3d(100%, 0, 0)';
    return runSpringAnimation({
      from: 100,
      to: 0,
      stiffness: preset.stiffness,
      damping: preset.damping,
      reducedMotion,
      onUpdate: (value) => {
        panel.style.transform = `translate3d(${value.toFixed(2)}%, 0, 0)`;
      },
    });
  }, []);

  // Esc 仅在 Lightbox 未打开时关闭抽屉（B6.3）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (useUiStore.getState().lightbox !== null) return;
      event.preventDefault();
      closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closeDrawer]);

  const entityKey = getDrawerKey(drawer);

  return (
    <div
      className="detail-drawer-backdrop"
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        if (useUiStore.getState().lightbox !== null) return;
        closeDrawer();
      }}
    >
      <aside
        ref={panelRef}
        className="detail-drawer-panel tt-card-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="详情速览"
      >
        <header className="detail-drawer-header">
          <span className="detail-drawer-eyebrow">{getDrawerHeading(drawer)}</span>
          <button
            ref={closeBtnRef}
            type="button"
            className="tt-btn icon-btn detail-drawer-close"
            aria-label="关闭详情抽屉"
            onClick={closeDrawer}
          >
            ×
          </button>
        </header>

        <div className="detail-drawer-scroll">
          {drawer.kind === 'beat' ? (
            <DetailDrawerBeat key={entityKey} archive={archive} beatId={drawer.beatId} />
          ) : drawer.kind === 'act' ? (
            <DetailDrawerAct key={entityKey} archive={archive} actId={drawer.actId} />
          ) : drawer.kind === 'person' ? (
            <DetailDrawerPerson key={entityKey} archive={archive} personId={drawer.personId} />
          ) : (
            <DetailDrawerSelf key={entityKey} archive={archive} />
          )}
        </div>
      </aside>
    </div>
  );
}

export function DetailDrawer({ archive }: DetailDrawerProps) {
  const drawer = useUiStore((s) => s.drawer);
  if (drawer === null) return null;
  return <DetailDrawerPanel archive={archive} drawer={drawer} />;
}
