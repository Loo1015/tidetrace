import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLATE_FRAME,
  SKY_PALETTES,
  type SkyHideableLayer,
  buildRidgePath,
  buildSkyGradient,
  computeDuskTarget,
  computeGimbalLayout,
  computeSkyFrameState,
  createSeededRng,
  resolveRouteSkyTime,
} from '../src/index.ts';

describe('@tidetrace/engines sky math & palettes', () => {
  it('maps routes to canonical sky timeline positions and nudges dusk toward night (t=3)', () => {
    expect(resolveRouteSkyTime('timeline')).toBe(0);
    expect(resolveRouteSkyTime('desk')).toBe(1);
    expect(resolveRouteSkyTime('people')).toBe(2);
    expect(resolveRouteSkyTime('starmap')).toBe(3);
    expect(resolveRouteSkyTime('memorial')).toBe(4);
    expect(resolveRouteSkyTime('archive')).toBe(5);
    expect(resolveRouteSkyTime('unknown')).toBe(5);

    expect(computeDuskTarget(0)).toBeCloseTo(0.12, 5);
    expect(computeDuskTarget(2.95)).toBe(3);
    expect(computeDuskTarget(4)).toBeCloseTo(3.88, 5);
    expect(computeDuskTarget(3.05)).toBe(3);
  });

  it('produces deterministic seeded RNG, gradients, ridges, and gimbal framing', () => {
    const r1 = createSeededRng(42);
    const r2 = createSeededRng(42);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);

    const grad0 = buildSkyGradient(SKY_PALETTES.a.grads[0]!, 58);
    expect(grad0).toContain('linear-gradient(180deg,');
    expect(grad0).toContain('58%');

    const gradNight = buildSkyGradient(SKY_PALETTES.c.grads[3]!, 100);
    expect(gradNight).toContain('100%');

    const ridgeA = buildRidgePath(31, 1600, 400, 170, 95, 7);
    const ridgeB = buildRidgePath(31, 1600, 400, 170, 95, 7);
    expect(ridgeA).toBe(ridgeB);
    expect(ridgeA.startsWith('M0 400')).toBe(true);
    expect(ridgeA.endsWith('L1600 400 Z')).toBe(true);

    const gimbal = computeGimbalLayout(1440, 900, DEFAULT_PLATE_FRAME);
    expect(gimbal.pw).toBeGreaterThanOrEqual(1440);
    expect(gimbal.ph).toBeGreaterThanOrEqual(900);
    expect(gimbal.plateLeft).toBeLessThanOrEqual(0);
    expect(gimbal.plateLeft).toBeGreaterThanOrEqual(1440 - gimbal.pw);
  });

  it('computes atmospheric scene weights across sunset (0), starmap (3), darkroom (4), and dawn (5)', () => {
    const emptyReadies = [0, 0, 0, 0, 0, 0];
    const emptyHides = Array(6).fill(undefined);

    const sunset = computeSkyFrameState(0, emptyReadies, emptyHides, false);
    expect(sunset.horizonPct).toBe(58);
    expect(sunset.sunOpacity).toBe(1);
    expect(sunset.dustWeight).toBe(1);
    expect(sunset.waterWeight).toBe(1);
    expect(sunset.starsOpacity).toBe(0);

    const starmap = computeSkyFrameState(3, emptyReadies, emptyHides, true);
    expect(starmap.horizonPct).toBe(100);
    expect(starmap.starsOpacity).toBeGreaterThan(0.9);
    expect(starmap.milkyOpacity).toBeGreaterThan(0.9);
    expect(starmap.meteorWeight).toBeGreaterThan(0.9);
    expect(starmap.gridOpacity).toBeCloseTo(0.8, 3);
    expect(starmap.sunOpacity).toBe(0);

    const darkroom = computeSkyFrameState(4, emptyReadies, emptyHides, false);
    expect(darkroom.safelightOpacity).toBeCloseTo(1, 3);
    expect(darkroom.moonOpacity).toBeGreaterThan(0.8);

    const dawn = computeSkyFrameState(5, emptyReadies, emptyHides, false);
    expect(dawn.dawnOpacity).toBeCloseTo(1, 3);

    // Oil-painting plate ready at scene 0 hides procedural clouds
    const plateReadies = [1, 0, 0, 0, 0, 0];
    const plateHides: Array<Set<SkyHideableLayer> | undefined> = [
      new Set<SkyHideableLayer>(['grads', 'clouds']),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ];
    const platedSunset = computeSkyFrameState(0, plateReadies, plateHides, false);
    expect(platedSunset.plateOpacities[0]).toBe(1);
    expect(platedSunset.cloudsOpacity).toBe(0);
    expect(platedSunset.sunOpacity).toBe(1);
  });
});
