import { gates } from '../../src/data/skills-course';
import type { SkillsTest } from '../../src/core/skills-test';
import { keyThrottle } from '../../src/input/key-throttle';
import { clamp, yawFromQuat } from '../../src/shared/math';
import { makeInput } from './scenarios';
import { rollingError } from './rolling-check';

export function skillsCommand(test: SkillsTest, digital: boolean, brakeAtZ = 163) {
  const v = test.sim.getSnapshot();
  const { x, z } = v.position;
  const target = test.gate;
  const next = gates[test.index + 1] ?? target;
  const dist = Math.hypot(x - target.x, z - target.z);
  const lead =
    Math.max(0, 10 - dist) / Math.max(1, Math.hypot(next.x - target.x, next.z - target.z));
  const yaw =
    Math.atan2(
      x - target.x - (next.x - target.x) * lead,
      z - target.z - (next.z - target.z) * lead,
    ) - yawFromQuat(v.rotation);
  const angle = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  const steer = clamp(angle * 1.65, -1, 1);
  const error = steer - 1.9 * v.steeringAngleRad;
  const turn = digital ? (Math.abs(error) > 0.085 ? Math.sign(error) : 0) : steer;
  const speed =
    test.section === 'launch'
      ? 54
      : test.section === 'brake'
        ? z > brakeAtZ
          ? 48
          : 0
        : test.section === 'platform'
          ? dist < 25
            ? 16
            : 32
          : test.section === 'mixed'
            ? 35
            : 25;
  const gas = v.speedKmh < speed - 0.5;
  const brake = v.speedKmh > speed + 2;
  return { gas, brake, turn };
}

export function driveSkills(test: SkillsTest, digital = true, frames: string[] = []) {
  const v = test.sim.getSnapshot();
  const elasticLimit = test.sim.getPreset().tire.slipRatioPlateauStart;
  let pedal = 0;
  const surfaces = new Set<string>();
  for (let i = 0; i < 5400 && !test.fault && !test.done; i++) {
    const { gas, brake, turn } = skillsCommand(test, digital);
    const input = makeInput(0, Number(brake), turn, 0, digital);
    frames.push((gas ? 'W' : brake ? 'S' : '') + (turn > 0 ? 'A' : turn < 0 ? 'D' : ''));
    for (let k = 0; k < 6; k++) {
      pedal = gas ? keyThrottle(pedal, v, input.steer) : 0;
      input.throttle = pedal;
      test.step(input);
      const issue = rollingError(v, elasticLimit);
      if (issue) throw Error(test.section + ' tick ' + v.tick + ' ' + issue);
      surfaces.add(v.dominantSurface);
    }
  }
  return { surfaces, frames };
}
