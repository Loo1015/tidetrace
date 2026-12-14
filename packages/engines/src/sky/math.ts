import {
  DEFAULT_PLATE_FRAME,
  SKY_HORIZON_MAX,
  SKY_HORIZON_MIN,
  SKY_HORIZON_STOPS,
  type SkyHideableLayer,
  type SkyPlateFrame,
} from './palettes.ts';

export function clampSkyT(value: number, max = 5): number {
  return Math.min(max, Math.max(0, value));
}

export function mix(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

export function smoothstep(a: number, b: number, value: number): number {
  const t = clampSkyT((value - a) / (b - a), 1);
  return t * t * (3 - 2 * t);
}

export function bell(x: number, center: number, radius: number): number {
  return Math.max(0, 1 - Math.abs(x - center) / radius);
}

export function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
}

/**
 * 确定性 Mulberry32 伪随机数生成器，保证跨端星座与山脊轮廓完全一致。
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSkyGradient(colors: readonly string[], hz: number): string {
  if (hz >= 100) {
    const positions = [0, 28, 55, 78, 93, 100];
    return `linear-gradient(180deg, ${positions.map((pos, i) => `${colors[i] ?? '#000'} ${pos}%`).join(', ')})`;
  }
  const positions = [
    0,
    hz * 0.28,
    hz * 0.55,
    hz * 0.78,
    hz * 0.93,
    hz,
    hz + 0.5,
    hz + (100 - hz) * 0.45,
    100,
  ];
  return `linear-gradient(180deg, ${colors.map((color, i) => `${color} ${positions[i] ?? 100}%`).join(', ')})`;
}

export function buildRidgePath(
  seed: number,
  width: number,
  height: number,
  base: number,
  amplitude: number,
  waves: number,
): string {
  const rand = createSeededRng(seed);
  const parts = Array.from({ length: waves }, (_, i) => ({
    frequency: (((0.8 + rand() * 2.4) * (i + 1)) / width) * 3.2,
    phase: rand() * 6.28,
    amplitude: (amplitude / (i * 0.8 + 1)) * (0.5 + rand() * 0.6),
  }));
  let d = `M0 ${height}`;
  for (let x = 0; x <= width; x += 10) {
    const y = parts.reduce((sum, p) => sum + Math.sin(x * p.frequency + p.phase) * p.amplitude, base);
    d += ` L${x} ${y.toFixed(1)}`;
  }
  return `${d} L${width} ${height} Z`;
}

export interface GimbalLayout {
  readonly pw: number;
  readonly ph: number;
  readonly plateLeft: number;
}

/**
 * 油画天幕底片云台缩放与水平对齐：图上 sunX 列对齐视口 68% 太阳列，同时覆盖地平线全部运动行程。
 */
export function computeGimbalLayout(
  viewportW: number,
  viewportH: number,
  frame: SkyPlateFrame = DEFAULT_PLATE_FRAME,
): GimbalLayout {
  if (viewportW <= 0 || viewportH <= 0) return { pw: 0, ph: 0, plateLeft: 0 };
  const iw = frame.w || DEFAULT_PLATE_FRAME.w;
  const ih = frame.h || DEFAULT_PLATE_FRAME.h;
  const ir = frame.horizon || DEFAULT_PLATE_FRAME.horizon;
  const ix = frame.sunX || DEFAULT_PLATE_FRAME.sunX;
  const scale = Math.max(
    viewportW / iw,
    (1.03 * (SKY_HORIZON_MAX / 100) * viewportH) / (ir * ih),
    (1.03 * ((100 - SKY_HORIZON_MIN) / 100) * viewportH) / ((1 - ir) * ih),
  );
  const pw = iw * scale;
  const ph = ih * scale;
  const plateLeft = Math.max(viewportW - pw, Math.min(0, 0.68 * viewportW - ix * pw));
  return { pw, ph, plateLeft };
}

export interface SkyFrameState {
  readonly t: number;
  readonly lowerIndex: number;
  readonly upperIndex: number;
  readonly gradOpacities: readonly number[];
  readonly plateOpacities: readonly number[];
  readonly horizonPct: number;
  readonly sunDown: number;
  readonly sunOpacity: number;
  readonly haloOpacity: number;
  readonly haloScale: number;
  readonly flareOpacity: number;
  readonly cloudsOpacity: number;
  readonly starsOpacity: number;
  readonly venusOpacity: number;
  readonly milkyOpacity: number;
  readonly moonOpacity: number;
  readonly moonOffsetPx: number;
  readonly warmRidgeOpacity: number;
  readonly coldRidgeOpacity: number;
  readonly nearOpacity: number;
  readonly ridgesOpacity: number;
  readonly safelightOpacity: number;
  readonly dawnOpacity: number;
  readonly gridOpacity: number;
  readonly dustWeight: number;
  readonly waterWeight: number;
  readonly meteorWeight: number;
}

export function computeSkyFrameState(
  rawT: number,
  plateReadies: readonly number[],
  plateHides: readonly (ReadonlySet<SkyHideableLayer> | undefined)[],
  hasGrid: boolean,
): SkyFrameState {
  const cur = clampSkyT(rawT);
  const i = Math.floor(cur);
  const fr = cur - i;
  const lower = (1 - fr) * (plateReadies[i] ?? 0);
  const upper = fr * (plateReadies[i + 1] ?? 0);
  const gradientShare = 1 - lower - upper;
  const fadedUpper = gradientShare > 0 ? clampSkyT((fr - upper) / gradientShare, 1) : 0;
  const fadedLowerPlate = upper < 1 ? clampSkyT(lower / (1 - upper), 1) : 0;

  const gradOpacities = SKY_HORIZON_STOPS.map((_, n) => (n === i ? 1 : n === i + 1 ? fadedUpper : 0));
  const plateOpacities = SKY_HORIZON_STOPS.map((_, n) =>
    n === i ? fadedLowerPlate : n === i + 1 ? upper : 0,
  );

  const show = (name: SkyHideableLayer): number =>
    1 -
    (plateHides[i]?.has(name) ? lower : 0) -
    (plateHides[i + 1]?.has(name) ? upper : 0);

  const hzLow = SKY_HORIZON_STOPS[i] ?? 58;
  const hzHigh = SKY_HORIZON_STOPS[i + 1] ?? hzLow;
  const horizonPct = mix(hzLow, hzHigh, fr);

  const sunDown = smoothstep(0, 1.05, cur);
  const sunOpacity = (1 - smoothstep(0.9, 1.25, cur)) * show('sun');
  const haloOpacity = (1 - smoothstep(0.2, 2.1, cur) * 0.95) * show('halo');
  const haloScale = 1 - smoothstep(0, 2, cur) * 0.25;
  const flareOpacity = (1 - smoothstep(0, 1, cur)) * 0.9 * show('sun');
  const cloudsOpacity = (cur <= 1 ? 0.5 + cur * 0.5 : 1 - smoothstep(1, 2.4, cur)) * show('clouds');
  const rawStars =
    smoothstep(1.15, 3, cur) * (cur > 3 ? 1 - (Math.min(cur, 4) - 3) * 0.22 : 1) +
    (cur > 4 ? (cur - 4) * 0.1 : 0);
  const starsOpacity = rawStars * show('stars');
  const venusOpacity = Math.max(bell(cur, 1.7, 0.95), smoothstep(2.6, 3.2, cur) * 0.5) * show('stars');
  const rawMilky =
    smoothstep(2.2, 3, cur) * (cur > 3 ? 1 - smoothstep(3, 4, cur) * 0.65 : 1) +
    (cur > 4 ? smoothstep(4, 5, cur) * 0.1 : 0);
  const milkyOpacity = rawMilky * show('milky');
  const moonOpacity = smoothstep(3.55, 4.15, cur);
  const moonOffsetPx = (1 - smoothstep(3.5, 4.6, cur)) * 60;
  const coldK = smoothstep(1.15, 2.6, cur);
  const nearOpacity = smoothstep(0.6, 1.6, cur) * (1 - smoothstep(2.3, 2.9, cur)) * show('near');
  const ridgesOpacity = (1 - bell(cur, 3, 0.8)) * (1 - bell(cur, 4, 1) * 0.3) * show('ridges');
  const safelightOpacity = bell(cur, 4, 0.9);
  const dawnOpacity = smoothstep(4.3, 5, cur);
  const gridOpacity = hasGrid ? smoothstep(2.4, 3, cur) * 0.8 : 0;
  const dustWeight = 1 - smoothstep(0.7, 1.8, cur);
  const waterWeight = (1 - smoothstep(0.5, 1.3, cur)) * show('sun');
  const meteorWeight = smoothstep(2.5, 3, cur) * (1 - smoothstep(4.2, 4.8, cur));

  return {
    t: cur,
    lowerIndex: i,
    upperIndex: Math.min(SKY_HORIZON_STOPS.length - 1, i + 1),
    gradOpacities,
    plateOpacities,
    horizonPct,
    sunDown,
    sunOpacity,
    haloOpacity,
    haloScale,
    flareOpacity,
    cloudsOpacity,
    starsOpacity,
    venusOpacity,
    milkyOpacity,
    moonOpacity,
    moonOffsetPx,
    warmRidgeOpacity: 1 - coldK,
    coldRidgeOpacity: coldK,
    nearOpacity,
    ridgesOpacity,
    safelightOpacity,
    dawnOpacity,
    gridOpacity,
    dustWeight,
    waterWeight,
    meteorWeight,
  };
}
