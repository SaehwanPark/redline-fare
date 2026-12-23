import { describe, it, expect } from 'vitest';
import { legendPreset, legends, records } from '../src/shared/circuit/legends';
import { VEHICLE_PRESETS } from '../src/shared/presets';
import { TrackDynamics, aerodynamicLoads } from '../src/physics/track-dynamics';

describe('fixed circuit configurations', () => {
  it('keeps a fresh specification for each run and eight independent city cars', () => {
    expect(Object.keys(VEHICLE_PRESETS)).toHaveLength(8);
    for (const car of legends) {
      const p = legendPreset(car);
      expect(p.track?.model).toBe(car);
      expect(records[car]).toBeGreaterThan(0);
      p.tire.peakMu = 0;
      expect(legendPreset(car).tire.peakMu).toBeGreaterThan(0);
      expect(VEHICLE_PRESETS[p.id].tire.peakMu).toBeGreaterThan(0);
      expect(VEHICLE_PRESETS[p.id].track).toBeUndefined();
    }
  });
  it('matches the separate front and rear loads and uses different transmissions', () => {
    const a = legendPreset('gt2'),
      b = legendPreset('gt3');
    const out = new TrackDynamics(a.track!);
    aerodynamicLoads(a.track!, a.dragAreaCdA, (200 / 3.6) ** 2, out);
    expect(out.frontDownN / 9.81).toBeCloseTo(70);
    expect(out.rearDownN / 9.81).toBeCloseTo(200);
    aerodynamicLoads(b.track!, b.dragAreaCdA, (285 / 3.6) ** 2, out);
    expect((out.frontDownN + out.rearDownN) / 9.81).toBeGreaterThan(1000);
    expect(a.drivetrain.gearRatios).toHaveLength(7);
    expect(b.drivetrain.gearRatios).toHaveLength(7);
    expect(b.drivetrain.gearRatios).not.toEqual(a.drivetrain.gearRatios);
  });
});
