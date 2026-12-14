import { type SkyEngineController, mountSkyEngine } from '@tidetrace/engines';
import { useEffect, useRef } from 'react';
import { attachSkyController, detachSkyController } from '../stores/sky-bridge';
import { useUiStore } from '../stores/ui-store';

export interface SkyCanvasProps {
  readonly route: string;
}

function resolveSkyAssetBaseUrl(): string {
  const meta = import.meta as { env?: { BASE_URL?: string } };
  const rawBase = meta.env?.BASE_URL ?? '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${normalizedBase}sky/`;
}

export function SkyCanvas({ route }: SkyCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<SkyEngineController | null>(null);
  const initialRouteRef = useRef(route);
  const lastRouteRef = useRef(route);

  const theme = useUiStore((s) => s.theme);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const skyTransition = useUiStore((s) => s.skyTransition);
  const duskActive = useUiStore((s) => s.drawer !== null || s.lightbox !== null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ui = useUiStore.getState();
    const initialRoute = initialRouteRef.current;
    const ctrl = mountSkyEngine(host, {
      theme: ui.theme,
      route: initialRoute,
      reducedMotion: ui.reducedMotion,
      transitionEnabled: ui.skyTransition,
      assetBaseUrl: resolveSkyAssetBaseUrl(),
    });
    ctrlRef.current = ctrl;
    attachSkyController(ctrl);

    if (initialRoute === 'welcome') {
      ctrl.setRoute('welcome', { welcomeIntro: true });
    }
    if (ui.drawer !== null || ui.lightbox !== null) {
      ctrl.setDusk(true);
    }
    lastRouteRef.current = initialRoute;

    return () => {
      detachSkyController(ctrl);
      ctrl.destroy();
      if (ctrlRef.current === ctrl) {
        ctrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    ctrlRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    ctrlRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    ctrlRef.current?.setTransitionEnabled(skyTransition);
  }, [skyTransition]);

  useEffect(() => {
    ctrlRef.current?.setDusk(duskActive);
  }, [duskActive]);

  useEffect(() => {
    if (lastRouteRef.current === route) return;
    lastRouteRef.current = route;
    ctrlRef.current?.setRoute(route);
  }, [route]);

  return <div id="sky" ref={hostRef} className="tt-sky-host" aria-hidden="true" />;
}
