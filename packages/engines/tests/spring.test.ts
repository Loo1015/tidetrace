import { describe, expect, it } from 'vitest';
import { stepSpring } from '../src/index.ts';

describe('@tidetrace/engines spring physics', () => {
  it('converges smoothly to target value', () => {
    let state = { x: 200, v: 0, settled: false };
    for (let i = 0; i < 200 && !state.settled; i += 1) {
      state = stepSpring({
        x: state.x,
        v: state.v,
        target: 0,
        stiffness: 190,
        damping: 17,
        dtSeconds: 1 / 60,
      });
    }
    expect(state.settled).toBe(true);
    expect(state.x).toBe(0);
  });
});
