import {
  type DragSample,
  EndOverscrollDetector,
  type TimelineYearKnot,
  computeDragReleaseVelocity,
  interpolateYearAtX,
} from './physics.ts';

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export interface TimelineInputBridge {
  readonly scene: HTMLElement;
  readonly scroller: HTMLElement;
  readonly glow: HTMLElement;
  readonly knots: readonly TimelineYearKnot[];
  readonly getMetrics: () => { width: number; horizon: number; sceneLeft: number; sceneTop: number };
  readonly getScrollTarget: () => number | null;
  readonly setScrollTarget: (target: number | null) => void;
  readonly setDragVx: (vx: number) => void;
  readonly maxScroll: () => number;
  readonly scrollToX: (targetX: number, smooth?: boolean) => void;
  readonly scrollByX: (delta: number, smooth?: boolean) => void;
  readonly getEventAnchorXs: () => readonly number[];
  readonly sampleString: (x: number) => number;
  readonly onPluck: (screenX: number, vy: number, now: number) => void;
  readonly onTrailEmit: (x: number, y: number, now: number) => void;
  readonly onPointerInside: (inside: boolean, x: number, y: number) => void;
  readonly onStagePointerX: (clientX: number | null) => void;
  readonly onPointerSky?: (x?: number, y?: number) => void;
  readonly onStarmapHint?: () => void;
  readonly onStarmapHintReset?: () => void;
  readonly isStarmapHintVisible: () => boolean;
  readonly onJumpStarmap?: () => void;
  readonly isReducedMotion: () => boolean;
  readonly isPaused: () => boolean;
  readonly schedule: () => void;
}

export function bindTimelineInputs(bridge: TimelineInputBridge): () => void {
  const { scene, scroller, glow, knots } = bridge;
  const overscroll = new EndOverscrollDetector();
  const pointer = { prevX: 0, prevY: 0, prevT: 0, inside: false };
  let lastPluckTime = 0;
  let lastTrail = 0;
  let skipClick = false;
  let drag: { id: number; x: number; left: number; moved: boolean; samples: DragSample[] } | null = null;

  const onWheel = (e: WheelEvent): void => {
    if (e.ctrlKey) return;
    const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? scroller.clientWidth : 1;
    const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit * 0.93;
    const span = bridge.maxScroll();
    const curTarget = bridge.getScrollTarget();
    const atEnd =
      span <= 2 ||
      scroller.scrollLeft >= span - 8 ||
      (curTarget !== null && curTarget >= span - 1 && scroller.scrollLeft >= span - 42);

    if (delta > 0 && atEnd) {
      e.preventDefault();
      if (span > 0 && scroller.scrollLeft < span - 1) {
        bridge.setScrollTarget(span);
        bridge.schedule();
      }
      const action = overscroll.feed(delta, performance.now(), bridge.isStarmapHintVisible());
      if (action === 'hint') bridge.onStarmapHint?.();
      else if (action === 'jump') {
        bridge.onStarmapHintReset?.();
        bridge.onJumpStarmap?.();
      }
      return;
    }
    if (delta < 0 || scroller.scrollLeft < span - 48) {
      overscroll.reset();
      bridge.onStarmapHintReset?.();
    }
    if (span <= 0) return;
    e.preventDefault();
    bridge.setDragVx(0);
    if (bridge.isReducedMotion()) {
      bridge.setScrollTarget(null);
      scroller.scrollLeft = clamp(scroller.scrollLeft + delta, 0, span);
    } else {
      bridge.setScrollTarget(clamp((curTarget ?? scroller.scrollLeft) + delta, 0, span));
      bridge.schedule();
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as Node | null;
    if ((target !== document.body && !scroller.contains(target)) || bridge.isPaused() || e.altKey || e.metaKey || e.ctrlKey) {
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      bridge.scrollByX((e.key === 'ArrowLeft' ? -1 : 1) * Math.max(160, scroller.clientWidth * 0.35), true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      bridge.scrollToX(0, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      bridge.scrollToX(bridge.maxScroll(), true);
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      bridge.scrollByX((e.key === 'PageUp' ? -1 : 1) * Math.max(240, scroller.clientWidth * 0.85), true);
    } else if (e.key === '[' || e.key === ']') {
      const xs = bridge.getEventAnchorXs();
      if (!xs.length) return;
      e.preventDefault();
      const center = (bridge.getScrollTarget() ?? scroller.scrollLeft) + scroller.clientWidth * 0.5;
      const targetX =
        e.key === ']'
          ? xs.find((x) => x > center + 24)
          : [...xs].reverse().find((x) => x < center - 24);
      if (targetX !== undefined) bridge.scrollToX(targetX - scroller.clientWidth * 0.5, true);
    }
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !e.isPrimary) return;
    skipClick = false;
    bridge.setScrollTarget(null);
    bridge.setDragVx(0);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      left: scroller.scrollLeft,
      moved: false,
      samples: [{ x: e.clientX, t: performance.now() }],
    };
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') {
      bridge.onStagePointerX(e.clientX);
      if (!bridge.isReducedMotion()) {
        const now = performance.now();
        const { width, horizon, sceneLeft, sceneTop } = bridge.getMetrics();
        const nextX = e.clientX - sceneLeft;
        const nextY = e.clientY - sceneTop;
        if (!pointer.inside) {
          pointer.prevX = nextX;
          pointer.prevY = nextY;
          pointer.prevT = now;
          pointer.inside = true;
          bridge.onPointerInside(true, nextX, nextY);
          bridge.schedule();
        } else {
          const dyMove = nextY - pointer.prevY;
          const vy = dyMove / Math.max(0.008, (now - pointer.prevT) / 1000);
          if (!drag?.moved && !bridge.isPaused() && width > 0 && horizon > 0) {
            const yPrev = horizon + bridge.sampleString(pointer.prevX);
            const yCurr = horizon + bridge.sampleString(nextX);
            const crossed = (pointer.prevY - yPrev) * (nextY - yCurr) <= 0 && Math.abs(dyMove) >= 1.5;
            const brushed = Math.abs(nextY - yCurr) < 18 && Math.abs(dyMove) >= 7;
            if ((crossed && now - lastPluckTime > 55) || (brushed && now - lastPluckTime > 120)) {
              lastPluckTime = now;
              const frac =
                crossed && Math.abs(nextY - pointer.prevY) > 0.5
                  ? clamp((yPrev - pointer.prevY) / (nextY - pointer.prevY), 0, 1)
                  : 0.5;
              bridge.onPluck(pointer.prevX + (nextX - pointer.prevX) * frac, vy, now);
            }
          }
          pointer.prevX = nextX;
          pointer.prevY = nextY;
          pointer.prevT = now;
          bridge.onPointerInside(true, nextX, nextY);
        }
        if (!bridge.isPaused() && now - lastTrail >= 24) {
          lastTrail = now;
          bridge.onTrailEmit(nextX, nextY, now);
        }
        bridge.onPointerSky?.(e.clientX, e.clientY);
      }
    }

    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) <= 6) return;
    if (!drag.moved) {
      drag.moved = skipClick = true;
      scroller.setPointerCapture(e.pointerId);
      scene.classList.add('dragging');
    }
    const now = performance.now();
    drag.samples.push({ x: e.clientX, t: now });
    while (drag.samples.length > 2 && now - (drag.samples[0]?.t ?? 0) > 90) drag.samples.shift();
    scroller.scrollLeft = drag.left - dx;
  };

  const stopDrag = (e: PointerEvent): void => {
    if (drag?.id !== e.pointerId) return;
    const { moved, samples } = drag;
    drag = null;
    scene.classList.remove('dragging');
    if (moved && !bridge.isReducedMotion()) {
      const vx = computeDragReleaseVelocity(samples, performance.now());
      bridge.setDragVx(vx);
      if (vx !== 0) bridge.schedule();
    }
  };

  const onPointerLeave = (e: PointerEvent): void => {
    bridge.onStagePointerX(null);
    pointer.inside = false;
    bridge.onPointerInside(false, 0, 0);
    glow.classList.remove('on');
    bridge.onPointerSky?.();
    if (!drag?.moved) stopDrag(e);
  };

  const onClickCapture = (e: MouseEvent): void => {
    if (!skipClick || e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const scrubber = scene.querySelector<HTMLElement>('.progress-wrap');
  const bubble = scrubber?.querySelector<HTMLElement>('.progress-bubble');
  let scrubId: number | null = null;
  const scrubTo = (clientX: number): void => {
    if (!scrubber) return;
    const rect = scrubber.getBoundingClientRect();
    const span = bridge.maxScroll();
    const r = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    bridge.setScrollTarget(null);
    bridge.setDragVx(0);
    scroller.scrollLeft = r * span;
    if (bubble) {
      bubble.textContent = interpolateYearAtX(r * span + scroller.clientWidth * 0.5, knots);
      bubble.style.transform = `translate3d(${(r * rect.width).toFixed(1)}px, 0, 0) translateX(-50%)`;
    }
    bridge.schedule();
  };
  const onScrubDown = (e: PointerEvent): void => {
    if (!scrubber || e.button !== 0 || !e.isPrimary) return;
    scrubId = e.pointerId;
    scrubber.setPointerCapture(e.pointerId);
    scrubber.classList.add('scrubbing');
    scrubTo(e.clientX);
    e.preventDefault();
  };
  const onScrubMove = (e: PointerEvent): void => {
    if (scrubId === e.pointerId) scrubTo(e.clientX);
  };
  const onScrubEnd = (e: PointerEvent): void => {
    if (!scrubber || scrubId !== e.pointerId) return;
    scrubId = null;
    scrubber.classList.remove('scrubbing');
    if (scrubber.hasPointerCapture(e.pointerId)) scrubber.releasePointerCapture(e.pointerId);
  };

  scroller.addEventListener('wheel', onWheel, { passive: false });
  scroller.addEventListener('pointerdown', onPointerDown);
  scroller.addEventListener('pointermove', onPointerMove);
  scroller.addEventListener('pointerup', stopDrag);
  scroller.addEventListener('pointercancel', stopDrag);
  scroller.addEventListener('lostpointercapture', stopDrag);
  scroller.addEventListener('pointerleave', onPointerLeave);
  scroller.addEventListener('click', onClickCapture, true);
  document.addEventListener('keydown', onKeyDown);
  if (scrubber) {
    scrubber.addEventListener('pointerdown', onScrubDown);
    scrubber.addEventListener('pointermove', onScrubMove);
    scrubber.addEventListener('pointerup', onScrubEnd);
    scrubber.addEventListener('pointercancel', onScrubEnd);
    scrubber.addEventListener('lostpointercapture', onScrubEnd);
  }

  return () => {
    scroller.removeEventListener('wheel', onWheel);
    scroller.removeEventListener('pointerdown', onPointerDown);
    scroller.removeEventListener('pointermove', onPointerMove);
    scroller.removeEventListener('pointerup', stopDrag);
    scroller.removeEventListener('pointercancel', stopDrag);
    scroller.removeEventListener('lostpointercapture', stopDrag);
    scroller.removeEventListener('pointerleave', onPointerLeave);
    scroller.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('keydown', onKeyDown);
    if (scrubber) {
      scrubber.removeEventListener('pointerdown', onScrubDown);
      scrubber.removeEventListener('pointermove', onScrubMove);
      scrubber.removeEventListener('pointerup', onScrubEnd);
      scrubber.removeEventListener('pointercancel', onScrubEnd);
      scrubber.removeEventListener('lostpointercapture', onScrubEnd);
    }
  };
}
