import assert from 'node:assert/strict';
import type { HeadlessSimulation } from '../../src/core/simulation';
import { CENTER_SEED } from '../../src/data/skills-course';
import { keyThrottle } from '../../src/input/key-throttle';
import { isRollingSpeed, isSkidding } from '../../src/shared/tire-feedback';
import { rollingError } from './rolling-check';
import { makeInput } from './scenarios';

// Start the slide well above the skills speed limit. Even with the optional
// stability and countersteer aids disabled, grip must return by the first
// protected tick. A high-speed skid is the positive control.
export function checkRecovery(sim: HeadlessSimulation, digital: boolean, dir: number) {
  sim.reset(CENTER_SEED);
  const v = sim.getSnapshot();
  const limit = sim.getPreset().tire.slipRatioPlateauStart;
  const response = dir > 0 ? 150 : 50;
  const input = makeInput(0, 0, 0, 0, digital);
  input.assists = { response, stability: 0, countersteer: 0 };
  input.keyboardResponse = response;
  let entry = 0,
    skidding = 0,
    checked = 0;
  let firstError: string | null = null;
  for (let i = 0; i < 4200; i++) {
    if (!entry && i >= 1320 && v.speedKmh >= 95) entry = i;
    const hand = entry > 0 && i < entry + 420;
    // Once the car is travelling backwards, S accelerates in reverse.
    const backwards = v.forwardSpeedMs < -4 && Math.abs(v.lateralSpeedMs) < -0.5 * v.forwardSpeedMs;
    const gas = entry ? !hand && backwards : i >= 120;
    input.steer = entry ? dir : 0;
    input.handbrake = Number(hand);
    input.brake = Number(entry > 0 && !hand && !backwards);
    input.throttle = gas ? (digital ? keyThrottle(input.throttle, v, input.steer) : 1) : 0;
    sim.step(input);
    if (!entry) continue;
    if (isSkidding(v.tireCue) && v.speedKmh >= 85) skidding++;
    if (isRollingSpeed(v.speedMs)) {
      checked++;
      const issue = rollingError(v, limit);
      if (issue && !firstError) firstError = 'recovery tick ' + v.tick + ' ' + issue;
    }
    if (v.speedKmh < 20) break;
  }
  const label = [v.presetId, v.drivingMode, v.dominantSurface, digital, dir].join(' ');
  assert(entry && skidding && checked && v.speedKmh < 20, 'Incomplete recovery ' + label);
  assert.equal(v.totalCollisions, 0, label);
  return { checked, skidding, firstError };
}
