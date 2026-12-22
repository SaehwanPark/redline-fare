import { describe, expect, it } from 'vitest';
import { CurbMotion } from '../src/dispatch/curb-motion';
import { CURB_STOP_ALIGN_SEC, CURB_STOP_TOTAL_SEC } from '../src/dispatch/curb-stop';
import { MINI_CITY_GRAPH } from '../src/data/mini-city';
import { FIXED_DT } from '../src/shared';

const anchor = MINI_CITY_GRAPH.curbAnchors[0]!;

describe('approach and final curb alignment', () => {
  it('stops at the target without overshoot around the short-move and coasting limits', () => {
    const motion = new CurbMotion();
    let minStep = 0,
      peak = 0;
    for (const v of [0, 0.01, 1.5, 12 / 3.6, 24 / 3.6, 30 / 3.6, 36 / 3.6]) {
      for (const distance of [
        0,
        0.0001,
        v * 0.3 - 1e-8,
        v * 0.3,
        v * 0.3 + 1e-8,
        0.5,
        1,
        3,
        4.5,
        5.2,
      ]) {
        if (distance < 0) continue;
        const target = { ...anchor, pos: { x: distance, y: 0, z: 0 }, yawRad: -Math.PI / 2 };
        motion.begin(0, 0, -Math.PI / 2, { x: v, y: 0, z: 0 }, target);
        expect(motion.duration).toBeGreaterThanOrEqual(CURB_STOP_ALIGN_SEC);
        expect(motion.duration).toBeLessThanOrEqual(CURB_STOP_TOTAL_SEC - 0.14);
        motion.sample(0);
        expect(motion.x).toBe(0);
        let last = 0;
        for (let i = 1; i <= 240; i++) {
          motion.sample(i * FIXED_DT);
          const step = motion.x - last;
          minStep = Math.min(minStep, step);
          peak = Math.max(peak, step / FIXED_DT);
          last = motion.x;
        }
        expect(motion.x).toBe(distance);
        expect(motion.z).toBe(0);
      }
    }
    expect(minStep).toBeGreaterThanOrEqual(-1e-12);
    expect(peak).toBeLessThanOrEqual(10 + 1e-9);
  });

  it('does not count speed away from the curb as forward travel and takes the short yaw path', () => {
    const target = { ...anchor, pos: { x: 0, y: 0, z: 4.9 }, yawRad: -Math.PI + 0.04 };
    const waits = new CurbMotion(),
      slides = new CurbMotion();
    waits.begin(0, 0, Math.PI - 0.04, { x: 0, y: 0, z: 0 }, target);
    slides.begin(0, 0, Math.PI - 0.04, { x: 6, y: 0, z: -3 }, target);
    for (const t of [0, 0.5, 1.26, 1.56, 1.86, 2]) {
      waits.sample(t);
      slides.sample(t);
      expect(slides.z).toBe(waits.z);
      expect(Math.abs(slides.yawRad - Math.PI)).toBeLessThan(0.041);
    }
    expect(slides.boarding(1)).toBe(0);
    expect(slides.boarding(1.56)).toBeCloseTo(0.5, 9);
    expect(slides.boarding(2)).toBe(1);
  });
});
