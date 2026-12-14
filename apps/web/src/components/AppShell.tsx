import { type ArchiveDocument, listChildren } from '@tidetrace/core';
import { THEMES, THEME_IDS } from '@tidetrace/ui-tokens';
import { type ReactNode, useEffect, useMemo } from 'react';
import { useArchiveStore } from '../stores/archive-store';
import type { AppRoute } from '../stores/router';
import { useUiStore } from '../stores/ui-store';
import { DetailDrawer } from './DetailDrawer';
import { Lightbox } from './Lightbox';
import { ToastHost } from './ToastHost';
import { VectorIcon } from './VectorIcon';

export interface AppShellProps {
  readonly route: AppRoute;
  readonly archive: ArchiveDocument;
  readonly children: ReactNode;
  readonly floatingDock?: ReactNode;
}

interface NavSpec {
  readonly key: 'timeline' | 'desk' | 'people' | 'starmap' | 'memorial' | 'archive';
  readonly index: string;
  readonly label: string;
  readonly href: string;
  readonly matches: (route: AppRoute) => boolean;
}

const NAV_ITEMS: readonly NavSpec[] = [
  {
    key: 'timeline',
    index: '01',
    label: '时间线',
    href: '#/timeline',
    matches: (r) => r.name === 'timeline' || r.name === 'act',
  },
  {
    key: 'desk',
    index: '02',
    label: '工作台',
    href: '#/desk',
    matches: (r) => r.name === 'desk',
  },
  {
    key: 'people',
    index: '03',
    label: '人物',
    href: '#/people',
    matches: (r) => r.name === 'people' || r.name === 'person',
  },
  {
    key: 'starmap',
    index: '04',
    label: '星图',
    href: '#/starmap',
    matches: (r) => r.name === 'starmap',
  },
  {
    key: 'memorial',
    index: '05',
    label: '纪念馆',
    href: '#/memorial',
    matches: (r) => r.name === 'memorial',
  },
  {
    key: 'archive',
    index: '06',
    label: '档案',
    href: '#/archive',
    matches: (r) => r.name === 'archive',
  },
];

export function AppShell({ route, archive, children, floatingDock }: AppShellProps) {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const privateMode = useUiStore((s) => s.privateMode);
  const togglePrivateMode = useUiStore((s) => s.togglePrivateMode);

  const status = useArchiveStore((s) => s.status);
  const saveState = useArchiveStore((s) => s.saveState);
  const storeLabel = useArchiveStore((s) => s.storeLabel);
  const readOnly = useArchiveStore((s) => s.readOnly);
  const warningMessage = useArchiveStore((s) => s.warningMessage);
  const errorMessage = useArchiveStore((s) => s.errorMessage);
  const openBrowserArchive = useArchiveStore((s) => s.openBrowserArchive);

  const inboxCount = useMemo(() => listChildren(archive, 'inbox').length, [archive]);
  const activeNavIndex = useMemo(() => {
    const found = NAV_ITEMS.findIndex((item) => item.matches(route));
    return found >= 0 ? found : 0;
  }, [route]);

  useEffect(() => {
    document.title = `${archive.meta.title} · 汐迹 Tidetrace`;
  }, [archive.meta.title]);

  useEffect(() => {
    document.body.dataset.route = route.name;
    return () => {
      delete document.body.dataset.route;
    };
  }, [route.name]);

  const statusClassName = [
    'status',
    readOnly || saveState === 'error' ? 'warn' : '',
    saveState === 'saving' ? 'editing' : '',
    saveState === 'just-saved' ? 'just-saved' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const statusText = readOnly
    ? '只读模式'
    : saveState === 'saving'
      ? '正在保存…'
      : saveState === 'just-saved'
        ? '已落盘'
        : saveState === 'error'
          ? '保存受阻'
          : storeLabel || '已保存在本地';

  return (
    <div className="app-shell">
      <header className="masthead">
        <div className="mast-brand">
          <a className="wordmark" href="#/timeline" aria-label="返回汐迹时间线">
            <VectorIcon id="starMark" className="wm-star" width={16} height={16} />
            <span className="wm-cn">汐迹</span>
            <span className="wm-en">Tidetrace</span>
          </a>
          <span className="mast-sep" aria-hidden="true">
            ·
          </span>
          <span className="mast-archive-title" title={archive.meta.title}>
            {archive.meta.title}
          </span>
        </div>

        <div className="mast-actions">
          <div className="theme-switcher" role="group" aria-label="切换天幕主题">
            {THEME_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className="theme-pill"
                title={THEMES[id].note}
                aria-pressed={theme === id}
                onClick={() => setTheme(id)}
              >
                {THEMES[id].name}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="tt-btn icon-btn privacy-btn"
            aria-label="隐藏或显示照片（快捷键 P）"
            title="隐藏或显示照片（快捷键 P）"
            aria-pressed={privateMode}
            onClick={togglePrivateMode}
          >
            <span className="privacy-eye" aria-hidden="true" />
          </button>

          {archive.meta.fictional ? (
            <>
              <span className="demo-badge">示例档案</span>
              <button
                type="button"
                className="tt-btn primary demo-cta"
                disabled={status === 'loading'}
                onClick={() => {
                  void openBrowserArchive({ createFresh: false });
                }}
              >
                进入我的时间线
              </button>
            </>
          ) : null}

          <a className="status-link" href="#/archive" title={`存储状态：${statusText}`}>
            <span className={statusClassName}>
              <span className="pulse" aria-hidden="true" />
              <span className="status-text">{statusText}</span>
            </span>
          </a>
        </div>
      </header>

      <nav id="side-nav" aria-label="工作区导航">
        <div
          className="rail-glow positioned"
          aria-hidden="true"
          style={{ transform: `translate3d(0, ${activeNavIndex * 44}px, 0)` }}
        />
        <ol>
          {NAV_ITEMS.map((item) => {
            const active = item.matches(route);
            return (
              <li key={item.key}>
                <a
                  href={item.href}
                  className="nav-item"
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="nav-num">{item.index}</span>{' '}
                  <span className="nav-label">{item.label}</span>
                  {item.key === 'desk' && inboxCount > 0 ? (
                    <span
                      className="inbox-unread"
                      title={`${inboxCount} 条待归位瞬间`}
                      data-unread-count={inboxCount}
                      aria-hidden="true"
                    />
                  ) : null}
                </a>
              </li>
            );
          })}
        </ol>
      </nav>

      <main className="main">
        {warningMessage ? (
          <div className="banner warn" role="alert">
            {warningMessage}
          </div>
        ) : null}
        {errorMessage ? (
          <div className="banner error" role="alert">
            {errorMessage}
          </div>
        ) : null}
        {children}
      </main>

      {floatingDock}
      <DetailDrawer archive={archive} />
      <Lightbox />
      <ToastHost />
    </div>
  );
}
