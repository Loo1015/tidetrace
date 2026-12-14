import { bindTimelineInputs } from './input.ts';
import {
  type TimelineYearKnot,
  computeBandLabelShift,
  stepDragInertia,
  stepSmoothScroll,
} from './physics.ts';
import {
  type TrailParticle,
  createStardustSprite,
  pushCursorStardust,
  pushPluckSparks,
  renderWaveAxis,
  stepAndDrawStardust,
} from './renderer.ts';
import { TimelineStringWave, computeTimelineWaveY } from './string-wave.ts';

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export interface TimelineStageLayoutItem {
  readonly left: number;
  readonly stage: HTMLElement;
  readonly band: HTMLElement;
}

export interface TimelineMotionOptions {
  readonly scene: HTMLElement;
  readonly scroller: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly title: HTMLElement;
  readonly progress: HTMLElement;
  readonly glow: HTMLElement;
  readonly layout: readonly TimelineStageLayoutItem[];
  readonly knots?: readonly TimelineYearKnot[];
  readonly themeId?: 'a' | 'b' | 'c' | 'd';
  readonly isReducedMotion?: () => boolean;
  readonly isPaused?: () => boolean;
  readonly onScrollRatio?: (offset: number, span: number, ratio: number) => void;
  readonly onPointerSky?: (x?: number, y?: number) => void;
  readonly onStarmapHint?: () => void;
  readonly onStarmapHintReset?: () => void;
  readonly isStarmapHintVisible?: () => boolean;
  readonly onJumpStarmap?: () => void;
}

export interface TimelineMotionController {
  scrollToX(targetX: number, smooth?: boolean): void;
  scrollByX(delta: number, smooth?: boolean): void;
  notifyStateChange(): void;
  remeasure(): void;
  destroy(): void;
}

interface EventAnchor {
  readonly el: HTMLElement;
  readonly x: number;
  readonly lower: boolean;
  top: number;
  half: number;
  held: boolean;
  hold: number;
  lastY?: number;
}

/**
 * 挂载时间线横向卷轴物理引擎（1D 拨弦波动 + 星尘粒子 + 滚轮阻尼/拖拽惯性 + 键盘与年份拨盘）。
 * 零 React 依赖，通过 destroy() 完整回收所有 RAF、ResizeObserver 与监听器。
 */
export function mountTimelineMotion(options: TimelineMotionOptions): TimelineMotionController {
  const {
    scene,
    scroller,
    canvas,
    title,
    progress,
    glow,
    layout,
    knots = [],
    themeId = 'a',
    isReducedMotion = () => false,
    isPaused = () => !document.hasFocus(),
    onScrollRatio,
    onPointerSky,
    onStarmapHint,
    onStarmapHintReset,
    isStarmapHintVisible = () => true,
    onJumpStarmap,
  } = options;

  const ctx = canvas.getContext('2d');
  const computed = getComputedStyle(scene);
  const waveInk = computed.getPropertyValue('--wave-ink').trim() || '#ffe2af';
  const waveGlow = computed.getPropertyValue('--wave-glow').trim() || '#ffd391';
  const waveSpark = computed.getPropertyValue('--wave-spark').trim();

  const stringWave = new TimelineStringWave();
  const trailSprite = createStardustSprite(themeId);

  let trailParticles: TrailParticle[] = [];
  let pointerState = { inside: false, x: 0, y: 0 };
  let raf = 0;
  let width = 0;
  let height = 0;
  let horizon = 0;
  let previousTime: number | undefined;
  let elapsed = 0;
  let lastRatio = -1;
  let mounted = true;
  let scrollTarget: number | null = null;
  let dragVx = 0;
  let sceneLeft = 0;
  let sceneTop = 0;
  let pointerStageX: number | null = null;
  let activeStage = -1;
  const titleBox = { left: 0, right: 0, bottom: 0 };
  const frameGap = 1000 / 30 - 0.5;
  let lastDraw = -Infinity;
  let urgent = false;

  const bandLabels = layout.map(({ band, left }) => ({
    band,
    left,
    el: band.firstElementChild as HTMLElement | null,
    maxShift: 0,
    shift: 0,
    fade: -1,
  }));
  const stageAnchors = layout.map((item) => ({
    x: item.left,
    ring: item.stage.firstElementChild as HTMLElement | null,
    lastY: undefined as number | undefined,
  }));

  const eventCleanup: Array<() => void> = [];
  const eventAnchors: EventAnchor[] = Array.from(scroller.querySelectorAll<HTMLElement>('.film-event')).map((el) => {
    const anchor: EventAnchor = {
      el,
      x: parseFloat(el.style.left) || 0,
      lower: el.classList.contains('lower'),
      top: 0,
      half: 100,
      held: false,
      hold: 1,
    };
    const holdOn = (): void => {
      anchor.held = true;
      schedule();
    };
    const holdOff = (e: Event): void => {
      if (e.type === 'focusout' && el.contains((e as FocusEvent).relatedTarget as Node | null)) return;
      if (el.matches(':hover') || el.matches(':focus-within')) return;
      anchor.held = false;
      schedule();
    };
    el.addEventListener('pointerenter', holdOn);
    el.addEventListener('focusin', holdOn);
    el.addEventListener('pointerleave', holdOff);
    el.addEventListener('focusout', holdOff);
    eventCleanup.push(() => {
      el.removeEventListener('pointerenter', holdOn);
      el.removeEventListener('focusin', holdOn);
      el.removeEventListener('pointerleave', holdOff);
      el.removeEventListener('focusout', holdOff);
    });
    return anchor;
  });

  const tickAnchors = Array.from(scroller.querySelectorAll<HTMLElement>('.beat-tick')).map((el) => ({
    el,
    x: parseFloat(el.style.left) || 0,
    lastY: undefined as number | undefined,
  }));
  const yearAnchors = Array.from(scroller.querySelectorAll<HTMLElement>('.year-tick')).map((el) => ({
    el,
    x: parseFloat(el.style.left) || 0,
    lastY: undefined as number | undefined,
  }));

  const maxScroll = (): number => Math.max(0, scroller.scrollWidth - scroller.clientWidth);

  const emphasizeStage = (offset = scroller.scrollLeft): void => {
    let nearest = -1;
    let bestDist = Infinity;
    if (pointerStageX !== null) {
      const worldX = pointerStageX - sceneLeft + offset;
      stageAnchors.forEach(({ x }, index) => {
        const dx = Math.abs(worldX - x);
        if (dx < bestDist) {
          nearest = index;
          bestDist = dx;
        }
      });
    }
    if (nearest === activeStage) return;
    activeStage = nearest;
    layout.forEach(({ stage, band }, index) => {
      for (const node of [stage, band]) {
        node.classList.toggle('active', index === nearest);
        node.classList.toggle('dim', nearest !== -1 && index !== nearest);
      }
    });
  };

  const draw = (time: number): void => {
    raf = 0;
    if (!mounted || document.hidden || !scene.isConnected || !width || !height) return;
    const animating =
      scrollTarget !== null ||
      Math.abs(dragVx) > 12 ||
      stringWave.energy > 0.05 ||
      trailParticles.length > 0;
    if (!urgent && !animating && time - lastDraw < frameGap) {
      raf = requestAnimationFrame(draw);
      return;
    }

    const still = isReducedMotion();
    urgent = false;
    lastDraw = time;
    const dt = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, 0.05);
    previousTime = time;
    elapsed += still ? 0 : dt;
    const t = still ? 0 : elapsed;
    const span = maxScroll();

    if (!still && dt > 0) {
      if (scrollTarget !== null) {
        const next = stepSmoothScroll(scroller.scrollLeft, scrollTarget, span, dt);
        scroller.scrollLeft = next.scrollLeft;
        scrollTarget = next.target;
      } else if (Math.abs(dragVx) > 12) {
        const next = stepDragInertia(scroller.scrollLeft, dragVx, span, dt);
        scroller.scrollLeft = next.scrollLeft;
        dragVx = next.velocity;
      } else {
        dragVx = 0;
      }
    }

    const offset = scroller.scrollLeft;
    for (const label of bandLabels) {
      if (!label.el) continue;
      const { shift, fade } = computeBandLabelShift(offset, label.left, 22, label.maxShift);
      if (shift !== label.shift) {
        label.shift = shift;
        label.el.style.transform = `translate3d(${shift}px,0,0)`;
      }
      if (Math.abs(fade - label.fade) > 0.02) {
        label.fade = fade;
        label.band.style.setProperty('--band-fade', fade.toFixed(2));
      }
    }

    let crowded = false;
    if (offset <= 40) {
      for (const ev of eventAnchors) {
        if (ev.lower || ev.top >= titleBox.bottom) continue;
        if (ev.x - offset - ev.half < titleBox.right + 14 && ev.x - offset + ev.half > titleBox.left - 14) {
          crowded = true;
          break;
        }
      }
    }
    title.classList.toggle('compact', offset > 40 || crowded);

    const ratio = span > 0 ? offset / span : 0;
    if (ratio !== lastRatio) {
      lastRatio = ratio;
      progress.style.transform = `scaleX(${ratio})`;
      onScrollRatio?.(offset, span, ratio);
    }

    if (ctx) {
      ctx.clearRect(0, 0, width, height);
      if (pointerState.inside && !still) {
        glow.style.transform = `translate3d(${pointerState.x - 170}px,${pointerState.y - 170}px,0)`;
        glow.classList.add('on');
      }
      if (!still && dt > 0) stringWave.step(dt);
      const lineY = (x: number): number =>
        computeTimelineWaveY(x, t, width, horizon, stringWave.sample(x, width), still);
      renderWaveAxis(ctx, width, waveInk, waveGlow, waveSpark, t, still, lineY);

      if (!still) {
        for (const anchor of stageAnchors) {
          const sx = anchor.x - offset;
          if (!anchor.ring || sx < -80 || sx > width + 80) continue;
          const dy = lineY(sx) - horizon;
          if (Math.abs(dy - (anchor.lastY ?? 999)) > 0.12) {
            anchor.lastY = dy;
            anchor.ring.style.translate = `0 ${dy.toFixed(2)}px`;
          }
        }
        for (const anchor of eventAnchors) {
          anchor.hold += ((anchor.held ? 0 : 1) - anchor.hold) * Math.min(1, dt * 10);
          const sx = anchor.x - offset;
          if (sx < -280 || sx > width + 280) continue;
          const dy = (lineY(sx) - horizon) * anchor.hold;
          if (Math.abs(dy - (anchor.lastY ?? 999)) > 0.12) {
            anchor.lastY = dy;
            anchor.el.style.translate = `0 ${dy.toFixed(2)}px`;
          }
        }
        for (const list of [tickAnchors, yearAnchors]) {
          for (const anchor of list) {
            const sx = anchor.x - offset;
            if (sx < -80 || sx > width + 80) continue;
            const dy = lineY(sx) - horizon;
            if (Math.abs(dy - (anchor.lastY ?? 999)) > 0.12) {
              anchor.lastY = dy;
              anchor.el.style.translate = `0 ${dy.toFixed(2)}px`;
            }
          }
        }
        stepAndDrawStardust(ctx, trailSprite, trailParticles, dt, t);
      }
    }

    if (
      !isPaused() ||
      scrollTarget !== null ||
      Math.abs(dragVx) > 12 ||
      stringWave.energy > 0.05 ||
      trailParticles.length > 0
    ) {
      schedule(true);
    }
  };

  const schedule = (loop = false): void => {
    if (!loop) urgent = true;
    if (mounted && !raf && !document.hidden && scene.isConnected) raf = requestAnimationFrame(draw);
  };

  const scrollToX = (targetX: number, smooth = false): void => {
    const clamped = clamp(targetX, 0, maxScroll());
    dragVx = 0;
    if (smooth && !isReducedMotion()) scrollTarget = clamped;
    else {
      scrollTarget = null;
      scroller.scrollLeft = clamped;
    }
    schedule();
  };

  const scrollByX = (delta: number, smooth = false): void => {
    scrollToX((smooth && scrollTarget !== null ? scrollTarget : scroller.scrollLeft) + delta, smooth);
  };

  const onScroll = (): void => {
    emphasizeStage();
    schedule();
  };

  const unbindInputs = bindTimelineInputs({
    scene,
    scroller,
    glow,
    knots,
    getMetrics: () => ({ width, horizon, sceneLeft, sceneTop }),
    getScrollTarget: () => scrollTarget,
    setScrollTarget: (v) => {
      scrollTarget = v;
    },
    setDragVx: (v) => {
      dragVx = v;
    },
    maxScroll,
    scrollToX,
    scrollByX,
    getEventAnchorXs: () => eventAnchors.map((a) => a.x),
    sampleString: (x) => stringWave.sample(x, width),
    onPluck: (screenX, vy) => {
      if (isReducedMotion() || width <= 0) return;
      const { dir } = stringWave.pluck(screenX, vy, width);
      pushPluckSparks(trailParticles, screenX, horizon + stringWave.sample(screenX, width), dir);
      schedule();
    },
    onTrailEmit: (x, y) => {
      pushCursorStardust(trailParticles, x, y);
      schedule();
    },
    onPointerInside: (inside, x, y) => {
      pointerState = { inside, x, y };
    },
    onStagePointerX: (clientX) => {
      pointerStageX = clientX;
      emphasizeStage();
    },
    onPointerSky,
    onStarmapHint,
    onStarmapHintReset,
    isStarmapHintVisible,
    onJumpStarmap,
    isReducedMotion,
    isPaused,
    schedule,
  });

  const remeasure = (): void => {
    if (!mounted) return;
    const rect = scene.getBoundingClientRect();
    sceneLeft = rect.left;
    sceneTop = rect.top;
    width = scene.clientWidth;
    height = scene.clientHeight;
    horizon = height * 0.58;
    const titleRect = title.getBoundingClientRect();
    titleBox.left = titleRect.left - rect.left;
    titleBox.right = titleRect.right - rect.left;
    titleBox.bottom = titleRect.bottom - rect.top;
    for (const label of bandLabels) {
      if (!label.el) continue;
      const room = label.band.offsetWidth - label.el.offsetWidth - 16;
      label.maxShift = Math.max(0, room);
      label.band.classList.toggle('narrow', room < 0);
    }
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    emphasizeStage();
    schedule();
  };

  const notifyStateChange = (): void => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    previousTime = undefined;
    if (document.hidden) {
      pointerStageX = null;
      emphasizeStage();
    }
    if (isReducedMotion()) {
      scrollTarget = null;
      dragVx = 0;
      for (const a of stageAnchors) {
        a.lastY = undefined;
        a.ring?.style.removeProperty('translate');
      }
      for (const a of [...eventAnchors, ...tickAnchors, ...yearAnchors]) {
        a.lastY = undefined;
        a.el.style.removeProperty('translate');
      }
    }
    if (isReducedMotion() || document.hidden) {
      pointerState.inside = false;
      trailParticles = [];
      stringWave.reset();
      glow.classList.remove('on');
      onPointerSky?.();
    }
    schedule();
  };

  scroller.addEventListener('scroll', onScroll, { passive: true });
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(remeasure) : null;
  ro?.observe(scene);
  ro?.observe(title);
  remeasure();

  return {
    scrollToX,
    scrollByX,
    notifyStateChange,
    remeasure,
    destroy() {
      mounted = false;
      ro?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      unbindInputs();
      scroller.removeEventListener('scroll', onScroll);
      for (const cleanup of eventCleanup) cleanup();
      onPointerSky?.();
    },
  };
}
