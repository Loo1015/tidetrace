export interface SpringParams {
  x: number;
  v: number;
  target: number;
  stiffness: number;
  damping: number;
  dtSeconds: number;
}

export interface SpringState {
  x: number;
  v: number;
  settled: boolean;
}

/**
 * 纯数学弹簧步进（4 子步显式积分），复用于抽屉、时间线与星图微动效。
 */
export function stepSpring({ x, v, target, stiffness, damping, dtSeconds }: SpringParams): SpringState {
  const dt = Math.max(0, Math.min(dtSeconds, 0.034)) / 4;
  let pos = x;
  let vel = v;
  for (let i = 0; i < 4; i += 1) {
    vel += (-stiffness * (pos - target) - damping * vel) * dt;
    pos += vel * dt;
  }
  const settled = Math.abs(vel) < 2 && Math.abs(pos - target) < 0.4;
  return settled ? { x: target, v: 0, settled: true } : { x: pos, v: vel, settled: false };
}
