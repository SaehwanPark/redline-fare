import { describe, expect, it } from 'vitest';
import { advanceTimeCycle, nextTimeOfDay, TIME_STAGE_META } from '../src/shared/time-cycle';

describe('4-stage time-of-day cycle', () => {
  it('wraps cleanly through morning_rush -> midday -> evening_rush -> late_night -> morning_rush', () => {
    expect(nextTimeOfDay('morning_rush')).toBe('midday');
    expect(nextTimeOfDay('midday')).toBe('evening_rush');
    expect(nextTimeOfDay('evening_rush')).toBe('late_night');
    expect(nextTimeOfDay('late_night')).toBe('morning_rush');
  });

  it('advances stage only when autoCycleEnabled is true and duration elapses', () => {
    const held = advanceTimeCycle('midday', 100, 30, false);
    expect(held.changed).toBe(false);
    expect(held.timeOfDay).toBe('midday');

    const rolled = advanceTimeCycle('midday', TIME_STAGE_META.midday.durationSec - 1, 2, true);
    expect(rolled.changed).toBe(true);
    expect(rolled.timeOfDay).toBe('evening_rush');
    expect(rolled.stageElapsedSec).toBeCloseTo(1, 5);
  });
});
