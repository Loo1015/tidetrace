import { describe, expect, it } from 'vitest';
import {
  EndOverscrollDetector,
  TimelineStringWave,
  computeBandLabelShift,
  computeDragReleaseVelocity,
  computeTimelineCardFit,
  computeTimelineWaveY,
  interpolateYearAtX,
  stepDragInertia,
  stepSmoothScroll,
} from '../src/index.ts';

describe('@tidetrace/engines timeline motion physics', () => {
  it('simulates 1D plucked string propagation, clamping, pinned ends, and damping decay', () => {
    const wave = new TimelineStringWave();
    expect(wave.energy).toBe(0);
    expect(wave.sample(500, 1000)).toBe(0);

    wave.pluck(500, 1200, 1000);
    expect(wave.energy).toBeGreaterThan(0);

    // Step forward: midpoint displaces while endpoints stay pinned at 0
    wave.step(0.016);
    const centerDisp = wave.sample(500, 1000);
    expect(Math.abs(centerDisp)).toBeGreaterThan(0.5);
    expect(Math.abs(centerDisp)).toBeLessThanOrEqual(36);
    expect(wave.sample(0, 1000)).toBe(0);
    expect(wave.sample(1000, 1000)).toBe(0);

    // Eventually damps back to 0 energy
    for (let i = 0; i < 400; i++) wave.step(0.016);
    expect(wave.energy).toBe(0);

    // Reduced motion returns flat horizon
    expect(computeTimelineWaveY(300, 2.5, 1200, 420, 12, true)).toBe(420);
    expect(computeTimelineWaveY(300, 2.5, 1200, 420, 0, false)).not.toBe(420);
  });

  it('converges smooth scroll, drag inertia, release velocity, and sticky band compensation', () => {
    let left = 0;
    let target: number | null = 500;
    for (let i = 0; i < 120 && target !== null; i++) {
      const next = stepSmoothScroll(left, target, 1000, 0.016);
      left = next.scrollLeft;
      target = next.target;
    }
    expect(left).toBe(500);
    expect(target).toBeNull();

    const releaseVx = computeDragReleaseVelocity(
      [
        { x: 500, t: 1000 },
        { x: 400, t: 1050 },
      ],
      1060,
    );
    expect(releaseVx).toBe(2000);

    // Stale sample (>80ms ago) returns 0
    expect(
      computeDragReleaseVelocity(
        [
          { x: 500, t: 1000 },
          { x: 400, t: 1050 },
        ],
        1200,
      ),
    ).toBe(0);

    let glideLeft = 0;
    let vx = 1000;
    for (let i = 0; i < 200 && vx !== 0; i++) {
      const next = stepDragInertia(glideLeft, vx, 1000, 0.016);
      glideLeft = next.scrollLeft;
      vx = next.velocity;
    }
    expect(glideLeft).toBeGreaterThan(100);
    expect(vx).toBe(0);

    const comp = computeBandLabelShift(300, 100, 22, 400);
    expect(comp.shift).toBe(222);
    expect(comp.fade).toBeGreaterThan(0.12);
    expect(comp.fade).toBeLessThan(1);
  });

  it('enforces two-stage end-overscroll gesture to jump into starmap', () => {
    const detector = new EndOverscrollDetector();
    expect(detector.feed(50, 1000)).toBe('none');
    expect(detector.feed(50, 1040)).toBe('hint'); // total 100 >= 90

    // Too early (<600ms after hint) does not jump
    expect(detector.feed(300, 1300)).toBe('none');

    // After 600ms delay AND 180ms quiet gap, a fresh wave >= 220 triggers jump
    expect(detector.feed(120, 1700)).toBe('none');
    expect(detector.feed(120, 1750)).toBe('jump');

    // Reverse scroll resets cleanly
    expect(detector.feed(-30, 1800)).toBe('none');
  });

  it('switches portrait cards from vertical Instax Mini to horizontal side-note when vertical room is tight', () => {
    // Generous room -> vertical Instax Mini card
    const vertical = computeTimelineCardFit({
      cardWidth: 200,
      cardHeight: 310,
      photoHeight: 220,
      aspectRatio: 0.75,
      isVideo: false,
      lower: false,
      room: 340,
      horizon: 500,
      upperStem: 40,
    });
    expect(vertical.side).toBe(false);
    expect(vertical.photoH).toBeGreaterThanOrEqual(158);

    // Tight room -> automatically switches to horizontal side-note card
    const sideNote = computeTimelineCardFit({
      cardWidth: 200,
      cardHeight: 310,
      photoHeight: 220,
      aspectRatio: 0.75,
      isVideo: false,
      lower: true,
      room: 210,
      horizon: 500,
      upperStem: 40,
    });
    expect(sideNote.side).toBe(true);
    expect(sideNote.cardFitW).toBeGreaterThan(sideNote.photoW);

    // Year knot interpolation
    const knots = [
      { x: 100, year: 2010 },
      { x: 500, year: 2020 },
    ];
    expect(interpolateYearAtX(50, knots)).toBe('2010');
    expect(interpolateYearAtX(300, knots)).toBe('2015');
    expect(interpolateYearAtX(700, knots)).toBe('2020');
  });
});
