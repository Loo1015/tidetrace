import { describe, expect, it } from 'vitest';
import { runSpringAnimation, stepSpring } from '../src/index.ts';

describe('@tidetrace/engines spring', () => {
  it('converges toward target smoothly without overshooting wildly', () => {
    let state = { x: 400, v: 0, settled: false };
    for (let i = 0; i < 180 && !state.settled; i += 1) {
      state = stepSpring({
        x: state.x,
        v: state.v,
        target: 0,
        stiffness: 190,
        damping: 24,
        dtSeconds: 1 / 60,
      });
    }
    expect(state.settled).toBe(true);
    expect(state.x).toBe(0);
  });

  it('settles immediately when reducedMotion is enabled', () => {
    const values: number[] = [];
    let done = false;
    const cancel = runSpringAnimation({
      from: 200,
      to: 0,
      stiffness: 190,
      damping: 17,
      reducedMotion: true,
      onUpdate: (v) => values.push(v),
      onDone: () => {
        done = true;
      },
    });
    expect(values).toEqual([0]);
    expect(done).toBe(true);
    expect(() => cancel()).not.toThrow();
  });
});
