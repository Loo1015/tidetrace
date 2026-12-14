import type { ArchiveDocument } from '@tidetrace/core';
import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { MobileGuidancePage } from '../components/MobileGuidancePage';
import { SkyCanvas } from '../components/SkyCanvas';
import { ToastHost } from '../components/ToastHost';
import { AgentBotDock } from '../features/agent-bot/AgentBotDock';
import { ArchivePage } from '../features/archive/ArchivePage';
import { DeskPage } from '../features/desk/DeskPage';
import { MemorialPage } from '../features/memorial/MemorialPage';
import { PeoplePage } from '../features/people/PeoplePage';
import { PersonDetailPage } from '../features/people/PersonDetailPage';
import { StarMapPage } from '../features/starmap/StarMapPage';
import { ActDetailPage } from '../features/timeline/ActDetailPage';
import { TimelinePage } from '../features/timeline/TimelinePage';
import { WelcomePage } from '../features/welcome/WelcomePage';
import { isEditableTarget } from '../lib/dom-utils';
import { useArchiveStore } from '../stores/archive-store';
import { type AppRoute, routeToSkyScene, useHashRoute } from '../stores/router';
import { useUiStore } from '../stores/ui-store';

const MOBILE_MEDIA_QUERY = '(max-width: 768px)';

function getInitialMobileMatch(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function renderActiveRoute(route: AppRoute, archive: ArchiveDocument) {
  switch (route.name) {
    case 'timeline':
      return <TimelinePage archive={archive} />;
    case 'act':
      return <ActDetailPage archive={archive} actId={route.actId} />;
    case 'people':
      return <PeoplePage archive={archive} />;
    case 'person':
      return <PersonDetailPage archive={archive} personId={route.personId} />;
    case 'starmap':
      return <StarMapPage archive={archive} />;
    case 'memorial':
      return <MemorialPage archive={archive} />;
    case 'desk':
      return <DeskPage archive={archive} />;
    case 'archive':
      return <ArchivePage archive={archive} />;
    default:
      return <TimelinePage archive={archive} />;
  }
}

export function App() {
  const route = useHashRoute();
  const archive = useArchiveStore((s) => s.archive);
  const probeBrowser = useArchiveStore((s) => s.probeBrowser);
  const bypassMobileGuidance = useUiStore((s) => s.bypassMobileGuidance);
  const togglePrivateMode = useUiStore((s) => s.togglePrivateMode);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(getInitialMobileMatch);

  useEffect(() => {
    void probeBrowser();
  }, [probeBrowser]);

  // B6.5：切档、关闭档案或切换路由时强制清理抽屉与灯箱，避免 SkyCanvas 滞留 dusk 状态
  const archiveId = archive?.archiveId ?? null;
  const hasArchive = archive !== null;
  useEffect(() => {
    useUiStore.getState().resetOverlays();
  }, [archiveId, hasArchive, route]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    setIsMobileViewport(mq.matches);
    const onChange = (event: MediaQueryListEvent): void => {
      setIsMobileViewport(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
    };
  }, []);

  // 全局唯一 P 键隐私隐匿监听器（仅在已打开档案且非输入态时触发）
  useEffect(() => {
    if (archive === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.key !== 'p' && event.key !== 'P') return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      togglePrivateMode();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [archive, togglePrivateMode]);

  const showMobileGuide = isMobileViewport && !bypassMobileGuidance;
  const skyScene =
    showMobileGuide || route.name === 'welcome' || archive === null
      ? 'welcome'
      : routeToSkyScene(route);

  return (
    <>
      <SkyCanvas route={skyScene} />
      {showMobileGuide ? (
        <MobileGuidancePage />
      ) : route.name === 'welcome' || archive === null ? (
        <>
          <WelcomePage />
          <ToastHost />
        </>
      ) : (
        <AppShell
          route={route}
          archive={archive}
          floatingDock={<AgentBotDock key={archive.archiveId} archive={archive} />}
        >
          {renderActiveRoute(route, archive)}
        </AppShell>
      )}
    </>
  );
}
