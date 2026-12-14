const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const TIMELINE_STRING_NODES = 160;

export interface PluckOutcome {
  readonly dir: 1 | -1;
  readonly impulse: number;
}

/**
 * 1D 阻尼琴弦波动方程求解器：
 * 光标划过时间线金线时激发弹性振动，沿线向两侧传播并在边缘与远端自然阻尼消散。
 */
export class TimelineStringWave {
  readonly nodeCount: number;
  private readonly u: Float32Array;
  private readonly v: Float32Array;
  private readonly acc: Float32Array;
  private _energy = 0;
  private pluckOriginIdx: number;

  constructor(nodeCount = TIMELINE_STRING_NODES) {
    this.nodeCount = nodeCount;
    this.u = new Float32Array(nodeCount);
    this.v = new Float32Array(nodeCount);
    this.acc = new Float32Array(nodeCount);
    this.pluckOriginIdx = nodeCount * 0.5;
  }

  get energy(): number {
    return this._energy;
  }

  sample(x: number, width: number): number {
    if (this._energy < 0.004 || width <= 0) return 0;
    const pos = clamp(x / width, 0, 1) * (this.nodeCount - 1);
    const i0 = pos | 0;
    const i1 = Math.min(this.nodeCount - 1, i0 + 1);
    const u0 = this.u[i0] ?? 0;
    const u1 = this.u[i1] ?? 0;
    return u0 + (u1 - u0) * (pos - i0);
  }

  pluck(screenX: number, vy: number, width: number): PluckOutcome {
    if (width <= 0) return { dir: 1, impulse: 0 };
    const center = clamp(screenX / width, 0.02, 0.98) * (this.nodeCount - 1);
    this.pluckOriginIdx = center;
    const dir: 1 | -1 = vy >= 0 ? 1 : -1;
    const mag = clamp(Math.abs(vy) * 0.2, 145, 360);
    const impulse = dir * mag;
    for (let i = 1; i < this.nodeCount - 1; i++) {
      const d = (i - center) / 2.8;
      if (Math.abs(d) > 4.0) continue;
      this.v[i] = (this.v[i] ?? 0) + impulse * Math.exp(-d * d);
    }
    this._energy = Math.max(this._energy, 12);
    return { dir, impulse };
  }

  step(dtSeconds: number): number {
    if (dtSeconds <= 0 || this._energy <= 0.003) return this._energy;
    const subSteps = 4;
    const h = Math.min(dtSeconds, 0.033) / subSteps;
    const c2 = 2500;
    const kRestore = 44;
    const baseDamp = 3.1;
    const n = this.nodeCount;

    for (let s = 0; s < subSteps; s++) {
      for (let i = 1; i < n - 1; i++) {
        const edge = Math.min(i, n - 1 - i);
        const edgeDamp = edge < 7 ? (7 - edge) * 1.4 : 0;
        const distFrac = Math.abs(i - this.pluckOriginIdx) / (n * 0.42);
        const spreadDamp = distFrac * distFrac * 5.2;
        const uPrev = this.u[i - 1] ?? 0;
        const uCurr = this.u[i] ?? 0;
        const uNext = this.u[i + 1] ?? 0;
        const vCurr = this.v[i] ?? 0;
        this.acc[i] =
          c2 * (uPrev - 2 * uCurr + uNext) -
          kRestore * uCurr -
          (baseDamp + edgeDamp + spreadDamp) * vCurr;
      }
      for (let i = 1; i < n - 1; i++) {
        const nextV = (this.v[i] ?? 0) + (this.acc[i] ?? 0) * h;
        this.v[i] = nextV;
        this.u[i] = clamp((this.u[i] ?? 0) + nextV * h, -36, 36);
      }
      this.u[0] = 0;
      this.u[n - 1] = 0;
      this.v[0] = 0;
      this.v[n - 1] = 0;
    }

    let maxE = 0;
    for (let i = 1; i < n - 1; i++) {
      const e = Math.abs(this.u[i] ?? 0) + Math.abs(this.v[i] ?? 0) * 0.02;
      if (e > maxE) maxE = e;
    }
    this._energy = maxE;
    if (this._energy <= 0.003) this.reset();
    return this._energy;
  }

  reset(): void {
    this.u.fill(0);
    this.v.fill(0);
    this.acc.fill(0);
    this._energy = 0;
  }
}

export function computeTimelineWaveY(
  x: number,
  elapsedSec: number,
  width: number,
  horizon: number,
  stringOffset: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return horizon;
  const wave = ((elapsedSec * 115) % (width + 440)) - 220;
  const dx = x - wave;
  return (
    horizon +
    Math.sin(x * 0.008 + elapsedSec * 0.42) * 2.2 +
    Math.sin(x * 0.003 - elapsedSec * 0.29) * 0.8 +
    Math.exp(-((dx / 130) ** 2)) * Math.sin(dx * 0.052 - elapsedSec * 1.8) * 11 +
    stringOffset
  );
}
