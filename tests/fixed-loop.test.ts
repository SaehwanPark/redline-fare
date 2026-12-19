import { describe, expect, it } from 'vitest';
import { FixedTimestepLoop } from '../src/core/fixed-loop';
import { FIXED_DT } from '../src/shared/types';

describe('FixedTimestepLoop', () => {
  it('accumulates exact 120Hz ticks and keeps alpha in [0, 1)', () => {
    const loop = new FixedTimestepLoop(FIXED_DT);
    let steps = 0;
    const alpha = loop.advance(1 / 60, () => {
      steps += 1;
    });
    expect(steps).toBe(2);
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThan(1);
  });

  it('clamps extreme frame deltas to prevent spiral-of-death stalls', () => {
    const loop = new FixedTimestepLoop(FIXED_DT, 0.05, 8);
    let steps = 0;
    const alpha = loop.advance(5.0, () => {
      steps += 1;
    });
    expect(steps).toBeLessThanOrEqual(8);
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThan(1);
  });

  it('ignores non-finite or negative frame deltas', () => {
    const loop = new FixedTimestepLoop(FIXED_DT);
    let steps = 0;
    loop.advance(Number.NaN, () => {
      steps += 1;
    });
    loop.advance(-0.2, () => {
      steps += 1;
    });
    expect(steps).toBe(0);
  });
});
