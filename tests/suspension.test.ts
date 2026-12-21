import { describe, expect, it } from 'vitest';
import {
  computeAntiRollForce,
  computeSuspensionForce,
  nextDriveLoad,
  stepWeightTransfer,
  type SuspensionForceResult,
  type WeightTransferState,
} from '../src/physics/suspension';
import { VEHICLE_PRESETS } from '../src/shared/presets';

describe('suspension & weight transfer contracts', () => {
  const susp = VEHICLE_PRESETS.fr_coupe.suspension;

  it('filters alternating contact loads but releases an airborne wheel immediately', () => {
    let load = 3000;
    for (let i = 0; i < 120; i++) {
      load = nextDriveLoad(load, i % 2 ? 4000 : 2000);
      expect(Math.abs(load - 3000)).toBeLessThan(150);
    }
    for (let i = 0; i < 30; i++) load = nextDriveLoad(load, 2000);
    expect(Math.abs(load - 2000)).toBeLessThan(30);
    expect(nextDriveLoad(load, 0)).toBe(0);
    expect(nextDriveLoad(0, 3500)).toBe(3500);
  });

  it('never produces negative spring force and applies higher force when compressing', () => {
    const compOut: SuspensionForceResult = { springForceN: 0, compression: 0 };
    const rebOut: SuspensionForceResult = { springForceN: 0, compression: 0 };

    computeSuspensionForce(susp, 0.32, 0.34, 1 / 120, 0, compOut);
    computeSuspensionForce(susp, 0.32, 0.3, 1 / 120, 0, rebOut);
    expect(compOut.springForceN).toBeGreaterThan(rebOut.springForceN);

    const droopOut: SuspensionForceResult = { springForceN: 0, compression: 0 };
    computeSuspensionForce(susp, 0.45, 0.35, 1 / 120, 0, droopOut);
    expect(droopOut.springForceN).toBeGreaterThanOrEqual(0);
  });

  it('computes anti-symmetric anti-roll bar transfer force', () => {
    const leftMore = computeAntiRollForce(susp.antiRollFrontNm, 0.6, 0.2, susp.maxTravelM);
    const rightMore = computeAntiRollForce(susp.antiRollFrontNm, 0.2, 0.6, susp.maxTravelM);
    expect(leftMore).toBeGreaterThan(0);
    expect(leftMore).toBeCloseTo(-rightMore, 6);
  });

  it('pitches nose down on braking, leans right on left turn, and exaggerates visuals cleanly', () => {
    const state: WeightTransferState = {
      pitchRad: 0,
      rollRad: 0,
      visualPitchRad: 0,
      visualRollRad: 0,
      longG: 0,
      latG: 0,
    };
    for (let i = 0; i < 60; i += 1) {
      // Negative latAccelMs2 represents left-turn centripetal acceleration (-X)
      stepWeightTransfer(state, susp, -8.5, -6.0, 1 / 120);
    }
    expect(state.pitchRad).toBeLessThan(0);
    expect(state.rollRad).toBeLessThan(0);
    expect(state.visualPitchRad / state.pitchRad).toBeCloseTo(susp.visualExaggeration, 3);
    expect(state.visualRollRad / state.rollRad).toBeCloseTo(susp.visualExaggeration, 3);
    expect(susp.visualExaggeration).toBeGreaterThanOrEqual(1.3);
    expect(susp.visualExaggeration).toBeLessThanOrEqual(1.5);
  });
});
