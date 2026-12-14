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

export interface SpringAnimationOptions {
  from: number;
  to: number;
  v?: number;
  stiffness: number;
  damping: number;
  reducedMotion?: boolean;
  onUpdate: (value: number) => void;
  onDone?: () => void;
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

/**
 * 基于 requestAnimationFrame 的弹簧动画驱动器，返回清理取消函数。
 */
export function runSpringAnimation(options: SpringAnimationOptions): () => void {
  const { from, to, v = 0, stiffness, damping, reducedMotion = false, onUpdate, onDone } = options;
  if (reducedMotion || typeof requestAnimationFrame !== 'function') {
    onUpdate(to);
    onDone?.();
    return () => {};
  }

  let x = from;
  let vel = v;
  let last = performance.now();
  let canceled = false;
  let frame = 0;

  const tick = (now: number): void => {
    if (canceled) return;
    const dtSeconds = (now - last) / 1000;
    last = now;
    const next = stepSpring({ x, v: vel, target: to, stiffness, damping, dtSeconds });
    x = next.x;
    vel = next.v;
    onUpdate(x);
    if (next.settled) {
      frame = 0;
      onDone?.();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
  return () => {
    canceled = true;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}
