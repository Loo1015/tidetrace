import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { FeaturePlaceholder } from '../components/FeaturePlaceholder';
import { MobileGuidancePage } from '../components/MobileGuidancePage';
import { SkyCanvas } from '../components/SkyCanvas';
import { ToastHost } from '../components/ToastHost';
import { WelcomePage } from '../features/welcome/WelcomePage';
import { useArchiveStore } from '../stores/archive-store';
import { routeToSkyScene, useHashRoute } from '../stores/router';
import { useUiStore } from '../stores/ui-store';

const MOBILE_MEDIA_QUERY = '(max-width: 768px)';

function getInitialMobileMatch(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null;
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
        <AppShell route={route} archive={archive}>
          <FeaturePlaceholder route={route} archive={archive} />
        </AppShell>
      )}
    </>
  );
}
