import { type PlateRuntime, buildSkyDom } from './dom.ts';
import {
  clampSkyT,
  computeGimbalLayout,
  computeSkyFrameState,
  easeInOutCubic,
  mix,
} from './math.ts';
import {
  type MeteorState,
  createDustParticles,
  createGlitterParticles,
  paintAtmosphericParticles,
  paintClouds,
  paintMilkyWay,
  paintStarfieldLayer,
} from './painter.ts';
import {
  DEFAULT_PLATE_FRAME,
  DEFAULT_PLATE_HIDE,
  SKY_HIDEABLE_LAYERS,
  SKY_HORIZON_STOPS,
  SKY_PALETTES,
  type SkyHideableLayer,
  type SkyPlateFrame,
  type SkyPlatesManifest,
  type SkyThemeId,
} from './palettes.ts';

export interface SkyStageInstance {
  setTarget(target: number, options?: { duration?: number }): void;
  setScroll(t: number): void;
  setReduced(value: boolean): void;
  parallax(x: number, y: number): void;
  pointer(x?: number, y?: number): void;
  wake(now?: number): void;
  get(): number;
  pending(): { target: number; duration: number } | null;
  activeLoop(): boolean;
  fadeOut(ms?: number): void;
  destroy(): void;
}

const PARTICLE_THRESHOLD = 0.02;
const ACTIVITY_DURATION_MS = 1500;
const PARTICLE_INTERVAL_MS = 1000 / 30;
const PLATE_FADE_DURATION_MS = 300;
const HIDEABLE_SET: ReadonlySet<string> = new Set(SKY_HIDEABLE_LAYERS);

export function createSkyStage(
  host: HTMLElement,
  scheme: SkyThemeId,
  initialT: number,
  initialReduced: boolean,
  assetBaseUrl: string,
  getManifest: () => Promise<SkyPlatesManifest | null>,
): SkyStageInstance {
  const palette = SKY_PALETTES[scheme];
  const dom = buildSkyDom(palette);
  host.prepend(dom.root);

  let plateFrame: SkyPlateFrame = DEFAULT_PLATE_FRAME;
  let pw = 0;
  let ph = 0;
  let plateLeft = 0;
  let width = 0;
  let height = 0;
  let cur = clampSkyT(initialT);
  let horizonPct = SKY_HORIZON_STOPS[0] ?? 58;
  let reduced = initialReduced;
  let visible = true;
  let destroyed = false;
  let suspendedAt: number | null = null;
  let raf = 0;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let pruneTimer: ReturnType<typeof setTimeout> | undefined;
  let fadeOutTimer: ReturnType<typeof setTimeout> | undefined;
  let transition: { from: number; target: number; duration: number; start: number } | null = null;
  let activityUntil = 0;
  let lastParticle = -Infinity;
  let particleTime = 0;
  let meteor: MeteorState | null = null;
  let meteorAt = 0;
  let painted = false;
  let dustWeight = 0;
  let waterWeight = 0;
  let meteorWeight = 0;

  const fades = new Set<PlateRuntime>();
  const dustParticles = createDustParticles();
  const glitterParticles = createGlitterParticles();

  const isActive = (): boolean => !destroyed && visible && !document.hidden;
  const particlesVisible = (): boolean =>
    Math.max(dustWeight, waterWeight, meteorWeight) > PARTICLE_THRESHOLD;

  const updateGimbal = (): void => {
    const layout = computeGimbalLayout(width, height, plateFrame);
    pw = layout.pw;
    ph = layout.ph;
    plateLeft = layout.plateLeft;
    dom.platesBox.style.setProperty('--pw', `${pw.toFixed(1)}px`);
    dom.platesBox.style.setProperty('--ph', `${ph.toFixed(1)}px`);
  };

  const clearParticles = (): void => {
    if (painted) dom.fxCtx?.clearRect(0, 0, dom.fx.width, dom.fx.height);
    painted = false;
    meteor = null;
  };

  const renderParticles = (now: number, dt: number): void => {
    if (!dom.fxCtx || !width || !height) return;
    const res = paintAtmosphericParticles({
      ctx: dom.fxCtx,
      width: dom.fx.width,
      height: dom.fx.height,
      horizonPct,
      particleTimeMs: particleTime,
      nowMs: now,
      dtMs: dt,
      palette,
      dustWeight,
      waterWeight,
      meteorWeight,
      threshold: PARTICLE_THRESHOLD,
      dustParticles,
      glitterParticles,
      meteor,
      meteorAt,
    });
    meteor = res.meteor;
    meteorAt = res.meteorAt;
    painted = true;
  };

  const apply = (nextT: number): void => {
    const state = computeSkyFrameState(
      nextT,
      dom.plates.map((p) => p.ready),
      dom.plates.map((p) => p.hide),
      Boolean(palette.grid),
    );
    cur = state.t;
    horizonPct = state.horizonPct;
    dustWeight = state.dustWeight;
    waterWeight = state.waterWeight;
    meteorWeight = state.meteorWeight;

    dom.grads.forEach((layer, n) => {
      layer.style.opacity = String(state.gradOpacities[n] ?? 0);
    });
    dom.plates.forEach((plate, n) => {
      plate.layer.style.opacity = String(state.plateOpacities[n] ?? 0);
    });

    const horizonPx = (horizonPct / 100) * height;
    const baseHz = SKY_HORIZON_STOPS[0] ?? 58;
    const horizonShift = `${(((horizonPct - baseHz) / 100) * height).toFixed(2)}px`;
    const shift = `translate3d(0, ${horizonShift}, 0)`;
    dom.sunclip.style.transform =
      dom.ridges.style.transform =
      dom.venus.style.transform =
      dom.reflection.style.transform =
      dom.dawn.style.transform =
        shift;

    if (ph > 0) {
      const plateTop = horizonPx - (plateFrame.horizon || DEFAULT_PLATE_FRAME.horizon) * ph;
      dom.platesBox.style.transform = `translate3d(${plateLeft.toFixed(2)}px, ${plateTop.toFixed(2)}px, 0)`;
    }
    const clipY = horizonPx - height;
    dom.celestialClip.style.transform = `translate3d(0, ${clipY.toFixed(2)}px, 0)`;
    dom.celestialIn.style.transform = `translate3d(0, ${(-clipY).toFixed(2)}px, 0)`;
    dom.sun.style.transform = `translate3d(0, ${(-98 + state.sunDown * 160).toFixed(2)}%, 0)`;
    dom.sun.style.opacity = state.sunOpacity.toFixed(3);
    dom.halo.style.opacity = state.haloOpacity.toFixed(3);
    dom.halo.style.transform = `translate(-50%, calc(${(-54 + state.sunDown * 4).toFixed(2)}% + ${horizonShift})) scale(${state.haloScale.toFixed(3)})`;
    if (dom.flare) {
      dom.flare.style.transform = `translate(-50%, calc(-50% + ${horizonShift}))`;
      dom.flare.style.opacity = state.flareOpacity.toFixed(3);
    }
    dom.clouds.style.opacity = state.cloudsOpacity.toFixed(3);
    dom.stars.style.opacity = state.starsOpacity.toFixed(3);
    dom.venus.style.opacity = state.venusOpacity.toFixed(3);
    dom.milky.style.opacity = state.milkyOpacity.toFixed(3);
    dom.moon.style.opacity = state.moonOpacity.toFixed(3);
    dom.moon.style.transform = `translate3d(0, ${state.moonOffsetPx.toFixed(1)}px, 0)`;
    dom.warm.style.opacity = state.warmRidgeOpacity.toFixed(3);
    dom.cold.style.opacity = state.coldRidgeOpacity.toFixed(3);
    dom.near.style.opacity = state.nearOpacity.toFixed(3);
    dom.ridges.style.opacity = state.ridgesOpacity.toFixed(3);
    dom.safelight.style.opacity = state.safelightOpacity.toFixed(3);
    dom.dawn.style.opacity = state.dawnOpacity.toFixed(3);
    dom.grid.style.opacity = state.gridOpacity.toFixed(3);
    dom.reflection.style.opacity = state.waterWeight.toFixed(3);
  };

  const frame = (now: number): void => {
    raf = 0;
    if (!isActive()) return;
    let t = cur;
    if (transition) {
      const k = clampSkyT((now - transition.start) / transition.duration, 1);
      t = mix(transition.from, transition.target, easeInOutCubic(k));
      if (k === 1) transition = null;
    }
    let platesChanged = false;
    for (const plate of fades) {
      plate.ready = clampSkyT((now - plate.fadeStart) / PLATE_FADE_DURATION_MS, 1);
      if (plate.ready === 1) fades.delete(plate);
      platesChanged = true;
    }
    if (t !== cur || platesChanged) apply(t);
    if (!reduced && particlesVisible() && (transition || now < activityUntil)) {
      if (now - lastParticle >= PARTICLE_INTERVAL_MS - 0.5) {
        const dt = lastParticle === -Infinity ? 0 : Math.min(64, now - lastParticle);
        lastParticle = now;
        particleTime += dt;
        renderParticles(now, dt);
      }
    } else if (painted && (reduced || !particlesVisible() || meteor)) {
      clearParticles();
    }
    schedule(now);
  };

  const schedule = (now = performance.now()): void => {
    const live =
      isActive() &&
      (transition !== null || fades.size > 0 || (!reduced && particlesVisible() && now < activityUntil));
    if (live && !raf) raf = requestAnimationFrame(frame);
    if (!live && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const wake = (now = performance.now()): void => {
    if (!isActive() || reduced) return;
    if (now >= activityUntil) {
      meteorAt = now + 250;
      lastParticle = -Infinity;
    }
    activityUntil = now + ACTIVITY_DURATION_MS;
    schedule(now);
  };

  const parallax = (x: number, y: number): void => {
    dom.starCanvases.forEach((layer, i) => {
      layer.style.transform = `translate3d(${-x * (4 + i * 5)}px, ${-y * (3 + i * 4)}px, 0)`;
    });
    dom.milky.style.transform = `translate3d(${-x * 3}px, ${-y * 2}px, 0)`;
    dom.fullPlatesBox.style.transform = `translate3d(${(-x * 10).toFixed(1)}px, ${(-y * 7).toFixed(1)}px, 0)`;
  };

  const pointer = (x?: number, y?: number): void => {
    const on = x !== undefined && y !== undefined && isActive() && !reduced;
    if (on) dom.glow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    dom.glow.style.opacity = on ? '0.9' : '0';
    if (on) wake();
  };

  const loadPlate = (idx: number): void => {
    const plate = dom.plates[idx];
    if (!plate?.src || plate.started) return;
    plate.started = true;
    const img = new Image();
    const url = `${assetBaseUrl}${encodeURIComponent(plate.src)}`;
    img.src = url;
    img
      .decode()
      .then(() => {
        if (destroyed) return;
        plate.layer.style.backgroundImage = `url("${url}")`;
        const onScreen = Math.abs(cur - idx) < 1;
        if (!onScreen || reduced || !isActive()) {
          plate.ready = 1;
          if (onScreen) apply(cur);
        } else {
          plate.fadeStart = performance.now();
          fades.add(plate);
          schedule();
        }
      })
      .catch(() => {});
  };

  const loadNeighbors = (t: number): void => {
    const idx = Math.round(t);
    loadPlate(idx);
    loadPlate(idx - 1);
    loadPlate(idx + 1);
  };

  const schedulePrunePlates = (): void => {
    clearTimeout(pruneTimer);
    pruneTimer = setTimeout(() => {
      pruneTimer = undefined;
      if (destroyed || transition) return;
      dom.plates.forEach((plate, i) => {
        if (Math.abs(cur - i) > 1.5 && plate.started) {
          plate.started = false;
          plate.ready = 0;
          fades.delete(plate);
          plate.layer.style.removeProperty('background-image');
        }
      });
    }, 2000);
  };

  const paintStatic = (): void => {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    updateGimbal();
    dom.starCanvases.forEach((canvas, i) => paintStarfieldLayer(canvas, i, width, height, palette));
    paintMilkyWay(dom.milkyCv, width, height, palette, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
    paintClouds(dom.cloudCv, width, height, palette);
    dom.fx.width = Math.round(width * 0.75);
    dom.fx.height = Math.round(height * 0.75);
    meteor = null;
    painted = false;
    apply(cur);
    if (!reduced && (dustWeight > PARTICLE_THRESHOLD || waterWeight > PARTICLE_THRESHOLD)) {
      renderParticles(0, 0);
    }
  };

  const resize = (): void => {
    clearTimeout(resizeTimer);
    if (!isActive() || (width === host.clientWidth && height === host.clientHeight)) return;
    resizeTimer = setTimeout(paintStatic, 120);
  };

  const syncVisibility = (): void => {
    dom.root.classList.toggle('paused', !isActive());
    if (!isActive()) {
      suspendedAt ??= performance.now();
      lastParticle = -Infinity;
      clearTimeout(resizeTimer);
      pointer();
      parallax(0, 0);
    } else if (suspendedAt !== null) {
      const now = performance.now();
      if (transition) transition.start += now - suspendedAt;
      for (const plate of fades) plate.fadeStart += now - suspendedAt;
      suspendedAt = null;
      resize();
      wake(now);
    }
    schedule();
  };

  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          visible = entries[0]?.isIntersecting ?? true;
          syncVisibility();
        })
      : null;
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  io?.observe(host);
  ro?.observe(host);
  document.addEventListener('visibilitychange', syncVisibility);

  const setReduced = (value: boolean): void => {
    reduced = value;
    dom.root.classList.toggle('reduced', value);
    if (value) {
      const target = transition?.target ?? cur;
      transition = null;
      for (const plate of fades) plate.ready = 1;
      fades.clear();
      clearParticles();
      parallax(0, 0);
      pointer();
      apply(target);
    } else {
      wake();
    }
    schedule();
  };

  paintStatic();
  setReduced(reduced);
  syncVisibility();

  void getManifest().then((config) => {
    const schemePlates = config?.[scheme];
    if (destroyed || !Array.isArray(schemePlates)) return;
    if (config?.frame && typeof config.frame === 'object') {
      plateFrame = {
        w: Number(config.frame.w) || DEFAULT_PLATE_FRAME.w,
        h: Number(config.frame.h) || DEFAULT_PLATE_FRAME.h,
        horizon: Number(config.frame.horizon) || DEFAULT_PLATE_FRAME.horizon,
        sunX: Number(config.frame.sunX) || DEFAULT_PLATE_FRAME.sunX,
      };
      updateGimbal();
      apply(cur);
    }
    dom.plates.forEach((plate, i) => {
      const entry = schemePlates[i];
      if (!entry || typeof entry.src !== 'string' || !/^[^/\\]+\.jpe?g$/i.test(entry.src)) return;
      plate.src = entry.src;
      if (entry.full) dom.fullPlatesBox.append(plate.layer);
      const hideList: readonly string[] = Array.isArray(entry.hide)
        ? entry.hide
        : (DEFAULT_PLATE_HIDE[i] ?? ['grads']);
      plate.hide = new Set(hideList.filter((name): name is SkyHideableLayer => HIDEABLE_SET.has(name)));
    });
    loadNeighbors(cur);
    if (transition) loadNeighbors(transition.target);
  });

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    io?.disconnect();
    ro?.disconnect();
    document.removeEventListener('visibilitychange', syncVisibility);
    clearTimeout(resizeTimer);
    clearTimeout(pruneTimer);
    clearTimeout(fadeOutTimer);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    dom.root.remove();
  };

  return {
    setTarget(target, { duration = Math.min(1900, 650 + Math.abs(target - cur) * 300) } = {}) {
      const clamped = clampSkyT(target);
      transition =
        duration > 0 && !reduced && isActive() && Math.abs(clamped - cur) >= 0.001
          ? { from: cur, target: clamped, duration, start: performance.now() }
          : null;
      if (!transition) apply(clamped);
      loadNeighbors(clamped);
      schedulePrunePlates();
      if (reduced || !particlesVisible()) clearParticles();
      wake();
      schedule();
    },
    setScroll(t) {
      if (transition) transition.target = clampSkyT(t);
      else if (t !== cur) {
        apply(t);
        wake();
      }
    },
    setReduced,
    parallax,
    pointer,
    wake,
    get: () => cur,
    pending: () =>
      transition
        ? {
            target: transition.target,
            duration: Math.max(0, transition.duration - ((suspendedAt ?? performance.now()) - transition.start)),
          }
        : null,
    activeLoop: () => raf !== 0,
    fadeOut(ms = 600) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      dom.root.classList.add('fading-out');
      fadeOutTimer = setTimeout(destroy, ms + 40);
    },
    destroy,
  };
}
