import { isSkidding } from '../src/shared/tire-feedback';
import { keyThrottle } from '../src/input/key-throttle';
import { HeadlessSimulation } from '../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { FIXED_DT, type RawInputFrame, type SurfaceTag } from '../src/shared/types';
import type { DrivingMode } from '../src/shared/presets';
import { makeInput } from './headless/scenarios';

export const exercises = [
  'W',
  'step',
  'linear',
  '80%',
  '60%',
  '30+',
  '50+',
  'key-L',
  'key-R',
  'mouse-L',
  'mouse-R',
] as const;
export type Exercise = (typeof exercises)[number];
const seed = 20261219;
const rounded = (x: number) => Number(x.toFixed(4));

export async function measure(
  exercise: Exercise,
  drivingMode: DrivingMode = 'Comfort',
  baseSurface: SurfaceTag = 'asphalt',
  playback?: readonly RawInputFrame[],
) {
  const layout = {
    ...WHITEBOX_TEST_TRACK,
    baseSurface,
    halfExtentM: 1000,
    walls: [],
    curbs: [],
    surfacePads: [],
    cones: [],
  };
  const sim = await HeadlessSimulation.create({
    layout,
    seed,
    presetId: 'ff_compact',
    drivingMode,
  });
  try {
    const v = sim.getSnapshot();
    const inputs: RawInputFrame[] = [];
    const telemetry = [];
    const steer = exercise.endsWith('-L') ? 1 : exercise.endsWith('-R') ? -1 : 0;
    const entry = steer || exercise === '50+' ? 50 : exercise === '30+' ? 30 : 0;
    function drive(frame: RawInputFrame) {
      const input = playback ? playback[inputs.length] : frame;
      if (!input) throw Error('Short replay');
      inputs.push(input);
      sim.step(input);
      if (!Number.isFinite(v.speedKmh) || v.totalCollisions || v.uprightDot < 0.9)
        throw Error('Invalid trial');
    }
    for (let i = 0; i < 120; i++) drive(makeInput());
    while (v.speedKmh < entry && inputs.length < 3600) drive(makeInput(0.55));
    if (v.speedKmh < entry) throw Error('Entry speed unreachable');
    const start = inputs.length;
    let peak = 0,
      spin = 0,
      tcs = 0,
      skid = 0,
      yaw = 0,
      travel = 0;
    let first: number | null = null,
      target: number | null = null;
    let pedal = 0;
    for (let i = 1; i <= (steer ? 240 : 600); i++) {
      pedal =
        exercise === 'linear'
          ? Math.min(1, i / 60)
          : exercise === '80%'
            ? 0.8
            : exercise === '60%'
              ? 0.6
              : exercise === 'step'
                ? 1
                : keyThrottle(pedal, v, steer);
      drive(makeInput(pedal, 0, steer, 0, !exercise.startsWith('mouse')));
      const slip = Math.max(0, v.wheels[0].slipRatio, v.wheels[1].slipRatio);
      const warning = isSkidding(v.tireCue);
      if (slip > 0.28) {
        spin++;
        first ??= rounded(i * FIXED_DT);
      }
      if (v.speedKmh >= (entry ? entry + 20 : 50)) target ??= rounded(i * FIXED_DT);
      peak = Math.max(peak, slip);
      tcs += Number(v.tcsActive);
      skid += Number(warning);
      yaw += v.yawRateRadS * FIXED_DT;
      travel += v.speedMs * FIXED_DT;
      telemetry.push(
        [
          v.speedKmh,
          slip,
          v.maxGripUtilization,
          Number(v.tcsActive),
          Number(warning),
          v.position.x,
          v.position.z,
        ].map(rounded),
      );
    }
    if (playback && playback.length !== inputs.length) throw Error('Replay length mismatch');
    const result = {
      exercise,
      target,
      first,
      peak: rounded(peak),
      spin: rounded(spin * FIXED_DT),
      tcs: rounded(tcs * FIXED_DT),
      skid: rounded(skid * FIXED_DT),
      kmh: rounded(v.speedKmh),
      radius: steer ? rounded(travel / Math.abs(yaw)) : null,
    };
    return {
      seed,
      drivingMode,
      baseSurface,
      preset: sim.getPreset(),
      dt: FIXED_DT,
      start,
      inputs,
      result,
      columns: ['kmh', 'slip', 'grip', 'tcs', 'skid', 'x', 'z'],
      telemetry,
    };
  } finally {
    sim.dispose();
  }
}
