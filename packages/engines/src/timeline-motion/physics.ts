const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export interface SmoothScrollStep {
  readonly scrollLeft: number;
  readonly target: number | null;
}

export function stepSmoothScroll(
  currentLeft: number,
  targetLeft: number,
  maxScroll: number,
  dtSeconds: number,
): SmoothScrollStep {
  const clampedTarget = clamp(targetLeft, 0, Math.max(0, maxScroll));
  const diff = clampedTarget - currentLeft;
  if (Math.abs(diff) < 1.2) {
    return { scrollLeft: clampedTarget, target: null };
  }
  const nextLeft = currentLeft + diff * (1 - Math.exp(-dtSeconds * 14));
  if (Math.abs(nextLeft - currentLeft) < 0.05) {
    return { scrollLeft: nextLeft, target: null };
  }
  return { scrollLeft: nextLeft, target: clampedTarget };
}

export interface InertiaStep {
  readonly scrollLeft: number;
  readonly velocity: number;
}

export function stepDragInertia(
  currentLeft: number,
  velocity: number,
  maxScroll: number,
  dtSeconds: number,
): InertiaStep {
  if (Math.abs(velocity) <= 12) return { scrollLeft: currentLeft, velocity: 0 };
  const nextLeft = clamp(currentLeft + velocity * dtSeconds, 0, Math.max(0, maxScroll));
  if (Math.abs(nextLeft - currentLeft) < 0.05) {
    return { scrollLeft: nextLeft, velocity: 0 };
  }
  const nextVelocity = velocity * Math.exp(-dtSeconds * 4.5);
  return { scrollLeft: nextLeft, velocity: Math.abs(nextVelocity) <= 12 ? 0 : nextVelocity };
}

export interface DragSample {
  readonly x: number;
  readonly t: number;
}

export function computeDragReleaseVelocity(
  samples: readonly DragSample[],
  nowMs: number,
): number {
  if (samples.length < 2) return 0;
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last) return 0;
  const dt = (last.t - first.t) / 1000;
  if (dt <= 0.005 || nowMs - last.t >= 80) return 0;
  const vx = -(last.x - first.x) / dt;
  return Math.abs(vx) > 40 ? clamp(vx, -3600, 3600) : 0;
}

export interface BandLabelCompensation {
  readonly shift: number;
  readonly fade: number;
}

export function computeBandLabelShift(
  scrollOffset: number,
  bandLeft: number,
  bandInset: number,
  maxShift: number,
): BandLabelCompensation {
  const safeMax = Math.max(0, maxShift);
  const shift = clamp(scrollOffset + bandInset - bandLeft, 0, safeMax);
  const fade = safeMax > 0 ? clamp(1 - (shift / safeMax) * 0.85, 0.12, 1) : 1;
  return { shift, fade };
}

export type EndOverscrollAction = 'none' | 'hint' | 'jump';

/**
 * 时间线滚到底端后的二段滚轮手势状态机：
 * 1) 累积 >= 90px 弹出「继续滚动，前往人物星图」提示；
 * 2) 经过 600ms 冷却 + 180ms 滚轮静默期后的新一波 >= 220px 滚动触发跳转。
 */
export class EndOverscrollDetector {
  private readonly hintDelayMs = 600;
  private readonly hintWindowMs = 3000;
  private readonly wheelQuietMs = 180;
  private overscroll = 0;
  private hintedAt: number | null = null;
  private lastWheelAt: number | null = null;
  private freshWheel = false;
  private jumped = false;

  reset(): void {
    this.overscroll = 0;
    this.hintedAt = null;
    this.lastWheelAt = null;
    this.freshWheel = false;
  }

  feed(delta: number, nowMs: number, hintStillVisible = true): EndOverscrollAction {
    if (delta <= 0) {
      this.reset();
      return 'none';
    }
    if (
      this.hintedAt !== null &&
      (nowMs - this.hintedAt >= this.hintWindowMs || !hintStillVisible)
    ) {
      this.reset();
    }
    const quiet = this.lastWheelAt === null || nowMs - this.lastWheelAt >= this.wheelQuietMs;
    this.lastWheelAt = nowMs;

    if (this.hintedAt === null) {
      if (quiet) this.overscroll = 0;
      this.overscroll += delta;
      if (this.overscroll >= 90) {
        this.hintedAt = nowMs;
        this.overscroll = 0;
        return 'hint';
      }
      return 'none';
    }

    if (this.jumped || nowMs - this.hintedAt < this.hintDelayMs) return 'none';
    if (quiet) {
      this.freshWheel = true;
      this.overscroll = 0;
    }
    if (this.freshWheel && (this.overscroll += delta) >= 220) {
      this.jumped = true;
      this.reset();
      return 'jump';
    }
    return 'none';
  }
}

export interface TimelineCardFitInput {
  readonly cardWidth: number;
  readonly cardHeight: number;
  readonly photoHeight: number;
  readonly aspectRatio: number;
  readonly isVideo: boolean;
  readonly lower: boolean;
  readonly room: number;
  readonly horizon: number;
  readonly upperStem: number;
  readonly minScale?: number;
}

export interface TimelineCardFitResult {
  readonly fit: number;
  readonly photoMax: number;
  readonly photoW: number;
  readonly photoH: number;
  readonly cardFitW: number;
  readonly side: boolean;
  readonly mat: boolean;
  readonly halfWidth: number;
  readonly estimatedTop: number;
}

/**
 * 时间线相纸自适配算法：
 * 竖屏/方图优先走 Instax Mini 竖卡，空间放不下「照片+标题」时自动切横向「侧写卡」（左竖图右文字），永不裁切或溢出下轨。
 */
export function computeTimelineCardFit(input: TimelineCardFitInput): TimelineCardFitResult {
  const floor = input.minScale ?? 0.72;
  const ar = input.aspectRatio > 0 ? input.aspectRatio : 1.28;
  const chromeH = Math.max(82, input.cardHeight - input.photoHeight);

  if (input.photoHeight > 0 && !input.isVideo && ar < 1.15) {
    const isPortrait = ar < 0.92;
    const minPh = isPortrait ? 158 : 136;
    let ph = isPortrait ? Math.min(220, 176 / ar) : 186;
    if (ph + chromeH > input.room) ph = input.room - chromeH;
    if (ph >= minPh) {
      const pw = Math.round(ph * ar);
      const cardW = Math.max(pw + 20, isPortrait ? 176 : pw + 20);
      const isMat = isPortrait && pw + 20 < 176;
      return {
        fit: 1,
        photoMax: ph,
        photoW: pw,
        photoH: Math.round(ph),
        cardFitW: cardW,
        side: false,
        mat: isMat,
        halfWidth: cardW / 2 + 6,
        estimatedTop: input.horizon - input.upperStem - (ph + chromeH) - 20,
      };
    }

    const sidePh = Math.round(clamp(input.room - 24, 134, 218));
    const sidePw = Math.max(76, Math.round(sidePh * ar));
    const sideCardW = sidePw + 134 + 34;
    return {
      fit: 1,
      photoMax: sidePh,
      photoW: sidePw,
      photoH: sidePh,
      cardFitW: sideCardW,
      side: true,
      mat: false,
      halfWidth: sideCardW / 2 + 6,
      estimatedTop: input.horizon - input.upperStem - (sidePh + 24) - 20,
    };
  }

  const cut =
    input.room < input.cardHeight * floor && input.photoHeight > 0
      ? Math.min(input.photoHeight - 56, input.cardHeight - input.room / floor)
      : 0;
  const effectiveH = Math.max(1, input.cardHeight - cut);
  const fit = clamp(input.room / effectiveH, floor, 1);
  return {
    fit,
    photoMax: cut > 0 ? input.photoHeight - cut : 0,
    photoW: 0,
    photoH: 0,
    cardFitW: 0,
    side: false,
    mat: false,
    halfWidth: (input.cardWidth * fit) / 2 + 6,
    estimatedTop: input.horizon - input.upperStem - effectiveH * fit - 20,
  };
}

export interface TimelineYearKnot {
  readonly x: number;
  readonly year: number;
}

export function interpolateYearAtX(x: number, knots: readonly TimelineYearKnot[]): string {
  if (!knots.length) return '';
  const first = knots[0]!;
  if (x <= first.x) return String(Math.round(first.year));
  for (let i = 1; i < knots.length; i++) {
    const prev = knots[i - 1]!;
    const curr = knots[i]!;
    if (x <= curr.x) {
      const span = Math.max(1, curr.x - prev.x);
      const frac = clamp((x - prev.x) / span, 0, 1);
      return String(Math.round(prev.year + (curr.year - prev.year) * frac));
    }
  }
  return String(Math.round(knots[knots.length - 1]!.year));
}
