import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { circuitLayout } from '../../src/shared/circuit/track';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import { LEGEND_PHYSICS_VERSION, LEGEND_SETUP_VERSION } from '../../src/shared/circuit/challenge';
import { PHYSICS_VERSION } from '../../src/shared/circuit/timing';
import { STOCK_ASSISTS, type DriverAssists } from '../../src/shared/driver-settings';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
  type DrivingMode,
  type VehiclePreset,
} from '../../src/shared/presets';
import { applyUpgradeLoadout, type UpgradeLoadout } from '../../src/shared/upgrades';
import { FIXED_DT } from '../../src/shared/types';
import { makeInput } from '../headless/scenarios';
import { straight } from '../legends/straight';

const track = straight();
for (const p of track.points) p.left = p.right = 12;
const index = 350;
const layout = circuitLayout(track, index);
const speeds = [40, 60, 90, 120, 160, 200, 240, 280];
const assisted = [
  { ...STOCK_ASSISTS, response: 50 },
  { ...STOCK_ASSISTS, response: 150 },
  { ...STOCK_ASSISTS, countersteer: 0 },
  { ...STOCK_ASSISTS, stability: 0 },
];
const tiers = [0, 1, 2] as const;

export const protocol = {
  track: track.id,
  seed: 731,
  dt: FIXED_DT,
  index,
  road: speeds,
  legends: [...speeds, 320, 360, 400, 430],
  steering: [0.04, 0.07, 0.1, 0.14, 0.22, 0.32, 0.45, 0.6, 0.8, 1],
  settle: 26,
  lateral: 78,
  braking: 42,
  sample: 24,
  slipDeg: 12,
  launch: 720,
  roadPhysics: PHYSICS_VERSION,
  legendPhysics: LEGEND_PHYSICS_VERSION,
  legendSetup: LEGEND_SETUP_VERSION,
};

interface Configuration {
  preset: VehiclePreset;
  mode: DrivingMode;
  parts: UpgradeLoadout | null;
  assists: DriverAssists;
  physics: number;
}

export function configurations() {
  const rows: Configuration[] = [];
  for (const id of VEHICLE_PRESET_ORDER)
    for (const mode of DRIVING_MODE_ORDER)
      for (const suspension of tiers)
        for (const tires of tiers)
          for (const brakes of tiers)
            for (const turbo of tiers) {
              const parts = { suspension, tires, brakes, turbo };
              const { preset } = applyUpgradeLoadout(VEHICLE_PRESETS[id], parts);
              const endpoints =
                Object.values(parts).every((t) => t === 0) ||
                Object.values(parts).every((t) => t === 2);
              for (const assists of endpoints ? [STOCK_ASSISTS, ...assisted] : [STOCK_ASSISTS])
                rows.push({ preset, mode, parts, assists, physics: PHYSICS_VERSION });
            }
  for (const model of legends)
    rows.push({
      preset: legendPreset(model),
      mode: 'Sport',
      parts: null,
      assists: STOCK_ASSISTS,
      physics: LEGEND_PHYSICS_VERSION,
    });
  return rows;
}

const round = (x: number) => Math.round(x * 10000) / 10000;

export async function instrument() {
  const sim = await HeadlessSimulation.create({ layout, seed: protocol.seed });
  const field = sim.createCircuitField([{ preset: VEHICLE_PRESETS.ff_compact, mode: 'Sport' }]);
  const car = sim.getSnapshot();
  const input = makeInput(0, 0, 0, 0, false);
  const trace = new Float64Array(protocol.launch * 7);
  let digest = createHash('sha256');
  function step(j: number) {
    sim.step(input);
    const { position, linearVelocity, yawRateRadS } = car;
    const k = 7 * j;
    trace[k] = position.x;
    trace[k + 1] = position.y;
    trace[k + 2] = position.z;
    trace[k + 3] = linearVelocity.x;
    trace[k + 4] = linearVelocity.y;
    trace[k + 5] = linearVelocity.z;
    trace[k + 6] = yawRateRadS;
  }

  function sample(entry: number, steer: number) {
    const braking = steer === 0;
    const end = braking ? protocol.braking : protocol.lateral;
    const sign = Math.sign(steer);
    field.stage(0, index, 7 * sign, entry / 3.6);
    input.brake = input.steer = input.throttle = 0;
    let speed = 0,
      force = 0,
      slip = 0,
      down = 0,
      valid = true;
    for (let j = -protocol.settle; j < end; j++) {
      if (j === 0) {
        input.steer = steer;
        input.brake = Number(braking);
      }
      const { x, z } = car.linearVelocity;
      const v = Math.hypot(x, z);
      step(j + protocol.settle);
      if (j < end - protocol.sample) continue;
      const { x: u, z: w } = car.linearVelocity;
      // Resolve dv perpendicular to the previous direction of travel. Body yaw
      // alone would overrate a car rotating faster than its velocity vector.
      force += (braking ? v - Math.hypot(u, w) : (sign * (u * z - w * x)) / v) / FIXED_DT;
      speed += v * 3.6;
      down += car.track ? car.track.frontDownN + car.track.rearDownN : 0;
      slip = Math.max(slip, Math.abs(car.slipAngleDeg));
      if (
        car.uprightDot < 0.97 ||
        car.groundedWheels < 4 ||
        car.wheels.some((w) => w.surface !== 'asphalt')
      )
        valid = false;
    }
    digest.update(trace.subarray(0, 7 * (end + protocol.settle)));
    valid &&= !car.totalCollisions && !car.track?.angularLimits && slip <= protocol.slipDeg;
    return {
      valid,
      kmh: speed / protocol.sample,
      ms2: force / protocol.sample,
      slip,
      down: down / protocol.sample,
    };
  }

  function band(entry: number) {
    let best,
      accepted = 0;
    for (const steer of protocol.steering) {
      const l = sample(entry, steer),
        r = sample(entry, -steer);
      if (!l.valid || !r.valid) continue;
      accepted++;
      const lateral = Math.min(l.ms2, r.ms2);
      if (best && lateral <= best.lateral) continue;
      best = {
        steer,
        lateral,
        asymmetry: round(Math.abs(l.ms2 - r.ms2)),
        slip: round(Math.max(l.slip, r.slip)),
        lateralKmh: round((l.kmh + r.kmh) / 2),
        lateralDown: round((l.down + r.down) / 2),
      };
    }
    const b = sample(entry, 0);
    assert(best && best.lateral > 0 && b.valid && b.ms2 > 0, JSON.stringify({ entry, best, b }));
    return {
      entry,
      accepted,
      ...best,
      lateral: round(best.lateral),
      brakeKmh: round(b.kmh),
      brake: round(b.ms2),
      brakeDown: round(b.down),
    };
  }

  function measure(config: Configuration) {
    const { preset, mode, assists } = config;
    sim.setDrivingMode(mode);
    sim.loadPreset(preset, true);
    input.assists = assists;
    digest = createHash('sha256');
    field.stage(0, index, 0, 0);
    input.steer = input.brake = 0;
    input.throttle = 1;
    for (let j = 0; j < protocol.launch; j++) step(j);
    digest.update(trace);
    const launchKmh = round(car.speedKmh);
    const bands = (preset.track ? protocol.legends : protocol.road).map(band);
    assert.equal(sim.limitCounts.speed + sim.limitCounts.vertical, 0);
    return { ...config, launchKmh, bands, trace: digest.digest('hex') };
  }
  return { measure, dispose: () => sim.dispose() };
}

export type Measurement = ReturnType<Awaited<ReturnType<typeof instrument>>['measure']>;
