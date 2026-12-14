import { clampSkyT } from './math.ts';
import {
  type SkyPlatesManifest,
  type SkyThemeId,
  computeDuskTarget,
  isTimelineSkyRoute,
  normalizeSkyTheme,
  resolveRouteSkyTime,
} from './palettes.ts';
import { type SkyStageInstance, createSkyStage } from './stage.ts';

export interface SkyEngineOptions {
  theme?: SkyThemeId;
  route?: string;
  reducedMotion?: boolean;
  transitionEnabled?: boolean;
  assetBaseUrl?: string;
  loadManifest?: () => Promise<SkyPlatesManifest | null>;
}

export interface SkyEngineController {
  setRoute(route: string, options?: { welcomeIntro?: boolean }): void;
  setTarget(target: number, options?: { duration?: number }): void;
  setScroll(offset: number, span: number): void;
  setTheme(theme: SkyThemeId): void;
  setDusk(on: boolean): void;
  setReducedMotion(reduced: boolean): void;
  setTransitionEnabled(enabled: boolean): void;
  setPointer(x?: number, y?: number): void;
  setParallax(x: number, y: number): void;
  wake(): void;
  getTime(): number;
  isActiveLoop(): boolean;
  destroy(): void;
}

function defaultLoadManifest(baseUrl: string): Promise<SkyPlatesManifest | null> {
  if (typeof location !== 'undefined' && location.protocol === 'file:') {
    return Promise.resolve(null);
  }
  return fetch(`${baseUrl}plates.json`, { cache: 'no-cache' })
    .then((res) => (res.ok ? (res.json() as Promise<unknown>) : null))
    .then((data) =>
      data && typeof data === 'object' && (data as { version?: unknown }).version === 1
        ? (data as SkyPlatesManifest)
        : null,
    )
    .catch(() => null);
}

/**
 * 挂载汐迹大气天幕引擎（零 React 依赖），管理路由切景、主题交叉淡入淡出、入夜模式与生命周期回收。
 */
export function mountSkyEngine(host: HTMLElement, options: SkyEngineOptions = {}): SkyEngineController {
  let scheme = normalizeSkyTheme(options.theme);
  let route = options.route ?? 'timeline';
  let reduced = options.reducedMotion === true;
  let transitionEnabled = options.transitionEnabled !== false;
  let duskBase: { t: number } | null = null;
  const assetBaseUrl = options.assetBaseUrl ?? '/sky/';
  let manifestPromise: Promise<SkyPlatesManifest | null> | null = null;
  const getManifest = (): Promise<SkyPlatesManifest | null> => {
    manifestPromise ??= options.loadManifest ? options.loadManifest() : defaultLoadManifest(assetBaseUrl);
    return manifestPromise;
  };

  let instance: SkyStageInstance | null = createSkyStage(
    host,
    scheme,
    resolveRouteSkyTime(route),
    reduced,
    assetBaseUrl,
    getManifest,
  );

  const setTarget = (target: number, opts?: { duration?: number }): void => {
    instance?.setTarget(target, transitionEnabled ? opts : { duration: 0 });
  };

  return {
    setRoute(nextRoute, { welcomeIntro = false } = {}) {
      if (!instance) return;
      if (route === nextRoute && !welcomeIntro) return;
      route = nextRoute;
      duskBase = null;
      instance.parallax(0, 0);
      instance.pointer();
      if (welcomeIntro) {
        if (!reduced && transitionEnabled) setTarget(3, { duration: 0 });
        setTarget(1.3, { duration: 5200 });
        return;
      }
      const nextT = resolveRouteSkyTime(nextRoute);
      if (Math.abs(nextT - instance.get()) < 0.001) return;
      if (reduced || !transitionEnabled) {
        setTarget(nextT, { duration: 0 });
        return;
      }
      const prev = instance;
      instance = createSkyStage(host, scheme, nextT, reduced, assetBaseUrl, getManifest);
      prev.fadeOut(600);
    },
    setTarget,
    setScroll(offset, span) {
      if (!isTimelineSkyRoute(route)) return;
      const t = span > 0 ? clampSkyT(offset / span, 1) * 0.5 : 0;
      if (duskBase) duskBase.t = t;
      instance?.setScroll(duskBase ? computeDuskTarget(t) : t);
    },
    setTheme(nextTheme) {
      const nextScheme = normalizeSkyTheme(nextTheme);
      if (!instance || nextScheme === scheme) return;
      const t = instance.get();
      const pending = instance.pending();
      const prev = instance;
      scheme = nextScheme;
      instance = createSkyStage(host, scheme, t, reduced, assetBaseUrl, getManifest);
      if (pending) setTarget(pending.target, pending);
      if (reduced) prev.destroy();
      else prev.fadeOut(600);
    },
    setDusk(on) {
      if (!instance || on === Boolean(duskBase)) return;
      if (on) {
        const t = instance.pending()?.target ?? instance.get();
        duskBase = { t };
        setTarget(computeDuskTarget(t), { duration: 420 });
      } else if (duskBase) {
        const { t } = duskBase;
        duskBase = null;
        setTarget(t, { duration: 420 });
      }
    },
    setReducedMotion(value) {
      reduced = value;
      instance?.setReduced(value);
    },
    setTransitionEnabled(enabled) {
      transitionEnabled = enabled;
      const pending = instance?.pending();
      if (pending && !enabled) setTarget(pending.target, { duration: 0 });
    },
    setPointer(x, y) {
      if (isTimelineSkyRoute(route)) instance?.pointer(x, y);
    },
    setParallax(x, y) {
      if (!instance || route !== 'starmap' || reduced || document.hidden) return;
      instance.parallax(x, y);
      if (x || y) instance.wake();
    },
    wake() {
      instance?.wake();
    },
    getTime: () => instance?.get() ?? 0,
    isActiveLoop: () => instance?.activeLoop() ?? false,
    destroy() {
      instance?.destroy();
      instance = null;
    },
  };
}
