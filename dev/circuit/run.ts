import { FlyingLap } from './reports';
import { TrackTelemetry } from './telemetry';
import { LapClock, PHYSICS_VERSION } from '../../src/shared/circuit/timing';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { parseTrack, circuitLayout } from '../../src/shared/circuit/track';
import {
  VEHICLE_PRESET_ORDER,
  DRIVING_MODE_ORDER,
  VEHICLE_PRESETS,
  type VehicleId,
  type DrivingMode,
} from '../../src/shared/presets';
import { applyUpgradeLoadout, DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { sourceRevision } from '../headless/revision';
import { Driver } from './driver';
import { DeviceInput, devices } from './devices';
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
const option = (key: string) => args.find((a) => a.startsWith('--' + key + '='))?.split('=')[1];
const id = option('track') ?? 'lab',
  seed = Number(option('seed') ?? 71),
  laps = Number(option('laps') ?? 1);
function readDevice(value: string) {
  const device = devices.find((d) => d === value);
  assert(device, 'Unknown device ' + value);
  return device;
}
const device = readDevice(option('device') ?? 'analog');
const stride = device === 'mouse' ? 4 : 3;
assert(
  Number.isInteger(laps) && laps > 0 && Number.isInteger(seed) && seed >= 0 && seed <= 4294967295,
);
const folder =
  option('out') ?? 'artifacts/circuits/' + (device === 'analog' ? '' : device + '/') + id;
mkdirSync(folder, { recursive: true });
const track = parseTrack(
  JSON.parse(
    readFileSync((id === 'lab' ? 'dev/circuit/' : 'public/circuits/') + id + '.json', 'utf8'),
  ),
  id,
);
const start = track.points.length - 36,
  revision = sourceRevision();
async function run(car: VehicleId, mode: DrivingMode, tuned: boolean, replay?: Float64Array) {
  const spec = applyUpgradeLoadout(
    VEHICLE_PRESETS[car],
    tuned ? { turbo: 2, brakes: 2, tires: 2, suspension: 2 } : DEFAULT_UPGRADE_LOADOUT,
  ).preset;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: car,
    drivingMode: mode,
    seed,
  });
  sim.loadPreset(spec, true);
  const metrics = new TrackTelemetry(track);
  const driver = new Driver(track, spec, seed);
  const input = device === 'analog' ? null : new DeviceInput(device, spec);
  driver.input.isDigitalSteer = device === 'keyboard';
  const clock = new LapClock(track, start);
  // Use the out-lap spawn distance even on the first steering sample, as
  // the browser reference and exercises do. A new projection starts at 0.
  const loc = clock.loc;
  const v = sim.getSnapshot();
  const maxTicks = Math.ceil((track.length / 7) * 120 * (laps + 0.25));
  const diagnostics = args.includes('--diagnose') ? new FlyingLap(track, maxTicks) : null;
  const tape = new Float64Array(maxTicks * stride);
  let distance = 0,
    peak = 0,
    maxSide = 0,
    air = 0,
    maxAir = 0,
    minHeight = 10,
    maxHeight = 0,
    ticks = 0,
    status = 'timeout',
    gates = 0;
  const profile = args.includes('--profile') && !replay;
  const chunkMs: number[] = [],
    heapBytes: number[] = [];
  let cx = v.currentChunkCx,
    cz = v.currentChunkCz;
  let previous = track.points[start]!.s;
  for (let t = 0; t < maxTicks; t++) {
    const u = driver.input;
    const at = stride * t;
    if (replay) {
      u.throttle = replay[at]!;
      u.brake = replay[at + 1]!;
      u.steer = replay[at + 2]!;
      if (device === 'mouse') u.mouseSteerNorm = replay[at + 3]!;
    } else if (args.includes('--fault')) {
      u.throttle = 1;
      u.steer = t > 360 ? 1 : 0;
    } else {
      driver.drive(v, loc);
      input?.update(u, v);
    }
    tape[at] = u.throttle;
    tape[at + 1] = u.brake;
    tape[at + 2] = u.steer;
    if (device === 'mouse') tape[at + 3] = u.mouseSteerNorm;
    const before = profile ? performance.now() : 0;
    sim.step(u);
    if (profile && (cx !== v.currentChunkCx || cz !== v.currentChunkCz)) {
      chunkMs.push(performance.now() - before);
      cx = v.currentChunkCx;
      cz = v.currentChunkCz;
    }
    ticks = t + 1;
    clock.tick(v);
    metrics.sample(v, loc);
    if (clock.lap === 1) diagnostics?.sample(v, loc);
    const ds = loc.s - previous;
    distance += ds - Math.round(ds / track.length) * track.length;
    previous = loc.s;
    peak = Math.max(peak, v.speedKmh);
    maxSide = Math.max(maxSide, Math.abs(loc.lateral));
    minHeight = Math.min(minHeight, loc.height);
    maxHeight = Math.max(maxHeight, loc.height);
    air = v.groundedWheels === 0 ? air + 1 : 0;
    maxAir = Math.max(maxAir, air);
    if (
      !Number.isFinite(distance + v.speedMs + loc.height + v.uprightDot) ||
      !v.activeStaticColliders ||
      v.activeChunkCount > 9 ||
      v.uprightDot < 0.7 ||
      loc.height < 0.3 ||
      air > 120 ||
      v.tick !== ticks ||
      sim.getPoseRevision() !== 0
    ) {
      status = 'physics';
      break;
    }
    if (Math.abs(loc.lateral) > loc.width || v.totalCollisions) {
      status = 'off';
      break;
    }
    if (ds < -track.length / 2) {
      gates++;
      if (profile) {
        global.gc?.();
        heapBytes.push(process.memoryUsage().heapUsed);
      }
    }
    if (gates > laps) {
      status = distance > track.length * laps && clock.valid === laps ? 'pass' : 'shortcut';
      break;
    }
  }
  const report = {
    id,
    pack: track.version,
    physics: PHYSICS_VERSION,
    valid: clock.valid,
    best: clock.best?.time,
    sectors: clock.best?.splits,
    reason: clock.lastFault,
    revision,
    driver: 3,
    startS: track.points[start]!.s,
    seed,
    device,
    assists: 'default',
    car,
    drive: spec.drivetrain.type,
    mode,
    tuned,
    status,
    ticks,
    distance,
    s: loc.s,
    peak,
    maxSide,
    minHeight,
    maxHeight,
    maxAir,
    limits: sim.limitCounts,
    telemetry: metrics.result(),
    analysis: diagnostics?.result(),
  };
  if (profile)
    writeFileSync(
      folder + '/' + car + '-' + mode + '-' + Number(tuned) + '-profile.json',
      JSON.stringify({ gc: !!global.gc, heapBytes, chunkMs }),
    );
  sim.dispose();
  return { report, tape: tape.subarray(0, ticks * stride) };
}
const reports = [];
for (const car of VEHICLE_PRESET_ORDER)
  for (const mode of DRIVING_MODE_ORDER)
    for (const tuned of args.includes('--all') ? [false, true] : [false]) {
      if (args.includes('--one') && reports.length) continue;
      if ((option('car') && option('car') !== car) || (option('mode') && option('mode') !== mode))
        continue;
      const { report: r, tape } = await run(car, mode, tuned);
      const key = folder + '/' + car + '-' + mode + '-' + Number(tuned);
      reports.push(r);
      console.log(
        car,
        mode,
        tuned,
        r.status,
        r.s.toFixed(1),
        r.peak.toFixed(1),
        r.maxSide.toFixed(2),
        r.minHeight.toFixed(2),
        r.maxAir,
        r.ticks,
      );
      if (args.includes('--repeat')) {
        const second = await run(car, mode, tuned);
        assert.deepEqual(second.report, r);
        assert.deepEqual(second.tape, tape);
      }
      if (r.status !== 'pass' || args.includes('--record')) {
        writeFileSync(key + '.f64', tape);
        writeFileSync(key + '.json', JSON.stringify(r));
        const replay = await run(car, mode, tuned, tape);
        assert.deepEqual(replay.report, r);
      }
    }
writeFileSync(folder + '/results.json', JSON.stringify(reports, null, 2));
assert.ok(
  reports.length && reports.every((r) => r.status === (args.includes('--fault') ? 'off' : 'pass')),
);
