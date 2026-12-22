import { HeadlessSimulation, type ReplayDocument } from '../../src/core';
import { SkillsTest } from '../../src/core/skills-test';
import { gates, skillsLayout } from '../../src/data/skills-course';
import { keyThrottle } from '../../src/input/key-throttle';
import type { DriverAssists } from '../../src/shared/driver-settings';
import { VEHICLE_PRESETS, type DrivingMode, type VehicleId } from '../../src/shared/presets';
import {
  FIXED_DT,
  type SurfaceTag,
  type VehicleSnapshot,
  type RawInputFrame,
} from '../../src/shared/types';
import { applyUpgradeLoadout, type UpgradeLoadout } from '../../src/shared/upgrades';
import { detectSnapshotAnomalies, makeInput } from './scenarios';
import { skillsCommand } from './skills-driver';
import { rollingError } from './rolling-check';
import { CourseMeter } from './course-meter';

export interface CourseConfig {
  seed: number;
  presetId: VehicleId;
  drivingMode: DrivingMode;
  surface: SurfaceTag;
  parts: UpgradeLoadout;
  assists: DriverAssists;
}
export const MAX_TICKS = 270 * 120;

// Feed the same 0.001-step float32 values that the production recorder exports.
function recorded(value: number) {
  return Math.fround(Math.round(value * 1000) / 1000);
}

function pilot(test: SkillsTest) {
  const input = makeInput(0, 0, 0, 0, false);
  let gas = false,
    pedal = 0,
    pulse = -1;
  return (tick: number) => {
    if (tick % 6 === 0) {
      // Brake 13 m before the center of the 18 m box, including short-stopping RR cars.
      const command = skillsCommand(test, false, gates[1]!.z + 13);
      gas = command.gas;
      input.brake = Number(command.brake);
      if (test.section === 'mixed' && test.sim.getSnapshot().position.x <= 0 && pulse < 0)
        pulse = tick;
      const elapsed = pulse < 0 ? Infinity : tick - pulse;
      // Disturb the line after S-bend recovery. Apply equal and opposite steering for 350 ms.
      input.steer = recorded(elapsed < 42 ? 0.7 : elapsed < 84 ? -0.7 : command.turn);
    }
    pedal = gas ? keyThrottle(pedal, test.sim.getSnapshot(), input.steer) : 0;
    input.throttle = recorded(pedal);
    return input;
  };
}

function playback(input: ReplayDocument) {
  let index = 0;
  const frame = makeInput();
  return (tick: number) => {
    const next = input.samples[index];
    if (next?.tick === tick) {
      index++;
      frame.throttle = next.throttle;
      frame.brake = next.brake;
      frame.steer = next.steer;
      frame.handbrake = next.handbrake;
      frame.isDigitalSteer = next.isDigitalSteer;
      frame.keyboardResponse = next.keyboardResponse ?? 100;
    }
    return frame;
  };
}

export async function runCourse(
  config: CourseConfig,
  input?: ReplayDocument,
  observe?: (
    v: Readonly<VehicleSnapshot>,
    aligning: boolean,
    frame: Readonly<RawInputFrame>,
  ) => void,
) {
  const { seed, presetId, drivingMode, surface, parts, assists } = config;
  const sim = await HeadlessSimulation.create({
    seed,
    presetId,
    drivingMode,
    layout: skillsLayout(surface),
  });
  try {
    const spec = applyUpgradeLoadout(VEHICLE_PRESETS[presetId], parts);
    sim.loadPreset(spec.preset);
    sim.setWetRailGripMult(spec.comfort.wetRailGripMult);
    const test = new SkillsTest(sim);
    const meter = new CourseMeter(test);
    const drive = input ? playback(input) : pilot(test);
    const v = sim.getSnapshot();
    const errors: string[] = [];
    for (let i = 0; i < (input?.totalTicks ?? MAX_TICKS) && !test.done && !test.fault; i++) {
      const frame = drive(i);
      frame.assists = assists;
      const section = test.section;
      meter.before(section, frame);
      test.step(frame);
      meter.after(section);
      observe?.(v, test.aligning, frame);
      const issue = rollingError(v, spec.preset.tire.slipRatioPlateauStart);
      if (issue) {
        errors.push(v.tick + ': ' + issue);
        break;
      }
      const anomalies = detectSnapshotAnomalies(v);
      if (anomalies.length) {
        for (const a of anomalies) errors.push(a.tick + ': ' + a.kind + ' ' + a.detail);
        break;
      }
      if (v.groundedWheels >= 2 && !v.autoStopActive && v.dominantSurface !== surface) {
        errors.push(v.tick + ': surface ' + v.dominantSurface);
        break;
      }
    }
    // Completing every exercise is independent of the Civic licensing grade.
    if (!test.done && test.fault !== 'score')
      errors.push(test.section + ': ' + (test.fault ?? 'incomplete'));
    if (sim.getPoseRevision()) errors.push('Unexpected pose correction');
    const result = meter.finish();
    if (input && v.tick !== input.totalTicks) errors.push('Playback tick count changed');
    const replay = sim.captureReplay();
    if (replay.dtSec !== FIXED_DT || replay.totalTicks !== v.tick)
      errors.push('Recorder tick mismatch');
    return { config, input: replay, result, errors };
  } finally {
    sim.dispose();
  }
}
