import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core/simulation';
import { parseTrack, circuitLayout, type Track } from '../../src/shared/circuit/track';
import { LapClock } from '../../src/shared/circuit/timing';
import { GhostRecorder, encodeGhost } from '../../src/shared/circuit/ghost';
import type { VehiclePreset } from '../../src/shared/presets';
import type { VehicleSnapshot } from '../../src/shared/types';
import { DeviceInput, type Device } from '../circuit/devices';
import { LimitDriver } from './driver';

export function readTrack(id: string) {
  return parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
}
export interface Trial {
  track: Track;
  spec: VehiclePreset;
  device: Device;
  seed: number;
  laps: number;
  pace: number;
  fault?: boolean;
  inspect?: (v: Readonly<VehicleSnapshot>, s: number) => void;
}
const digest = (v: Float64Array | Uint8Array) => createHash('sha256').update(v).digest('hex');
export async function drive(trial: Trial, replay?: Float64Array, telemetry = false) {
  const { track, spec, device, seed, laps, pace } = trial;
  const start = track.points.findIndex((p) => p.s >= track.length - 600);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: spec.id,
    drivingMode: 'Sport',
    seed,
  });
  sim.loadPreset(spec, true);
  try {
    const driver = new LimitDriver(track, spec, seed, pace),
      control = new DeviceInput(device, spec);
    const clock = new LapClock(track, start),
      v = sim.getSnapshot(),
      rec = new GhostRecorder();
    const maxTicks = Math.ceil(120 * (60 + (track.length / 14) * laps));
    const inputs = replay ?? new Float64Array(maxTicks * 4);
    const poses = new Float64Array(maxTicks * 7);
    const samples: number[] = [];
    const results = [];
    let ghost = new Uint8Array(0),
      peak = 0,
      maxSide = 0,
      minHeight = 10,
      maxHeight = 0,
      air = 0,
      maxAir = 0,
      braking = false,
      brakes = 0,
      abs = 0;
    const brakesAt: number[] = [];
    const u = driver.input;
    u.isDigitalSteer = device === 'keyboard';
    while (v.tick < maxTicks && clock.lap <= laps) {
      const t = v.tick,
        loc = clock.loc;
      if (replay) {
        // Keep the pre-step target in the diagnostic stream. The controls
        // still come entirely from the recorded tape.
        if (telemetry) driver.target = driver.targetAt(loc.index);
        assert(t * 4 < replay.length);
        u.throttle = replay[t * 4]!;
        u.brake = replay[t * 4 + 1]!;
        u.steer = replay[t * 4 + 2]!;
        u.mouseSteerNorm = replay[t * 4 + 3]!;
      } else {
        driver.drive(v, loc);
        if (trial.fault && clock.lap === 1 && clock.elapsed > 5) u.steer = 1;
        control.update(u, v);
        inputs[t * 4] = u.throttle;
        inputs[t * 4 + 1] = u.brake;
        inputs[t * 4 + 2] = u.steer;
        inputs[t * 4 + 3] = u.mouseSteerNorm;
      }
      if (!braking && u.brake > 0.1) {
        brakes++;
        brakesAt.push(loc.s);
      }
      braking = u.brake > 0.1;
      sim.step(u);
      const lap = clock.lap;
      clock.tick(v);
      trial.inspect?.(v, loc.s);
      const completed = rec.tick(v, clock);
      if (completed && clock.personal) ghost = encodeGhost(completed);
      if (lap && lap !== clock.lap)
        results.push({ time: clock.last, splits: [...clock.lastSplits], fault: clock.lastFault });
      const p = v.position,
        q = v.rotation,
        d = v.track;
      assert(
        d &&
          Number.isFinite(
            p.x +
              p.y +
              p.z +
              q.x +
              q.y +
              q.z +
              q.w +
              v.speedKmh +
              loc.s +
              d.dragN +
              d.frontDownN +
              d.rearDownN,
          ),
      );
      poses.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], 7 * t);
      if (telemetry)
        samples.push(
          v.tick,
          clock.lap,
          loc.s,
          clock.elapsed,
          Math.hypot(v.linearVelocity.x, v.linearVelocity.z) * 3.6,
          driver.target * 3.6,
          u.throttle,
          u.brake,
          u.steer,
          v.gear,
          v.engineRpm,
          d.frontDownN,
          d.rearDownN,
          d.dragN,
          d.axleFrontNm,
          d.axleRearNm,
          d.absMask,
          loc.lateral,
          loc.height,
          v.uprightDot,
          q.x,
          q.y,
          q.z,
          q.w,
        );
      for (const w of v.wheels) {
        assert(Number.isFinite(w.normalLoadN + w.slipAngleRad + w.slipRatio + w.compression));
        if (telemetry)
          samples.push(+w.grounded, w.normalLoadN, w.slipAngleRad, w.slipRatio, w.compression);
      }
      peak = Math.max(peak, v.speedKmh);
      maxSide = Math.max(maxSide, Math.abs(loc.lateral));
      minHeight = Math.min(minHeight, loc.height);
      maxHeight = Math.max(maxHeight, loc.height);
      air = v.groundedWheels ? 0 : air + 1;
      maxAir = Math.max(maxAir, air);
      if (d.absMask) abs++;
      if (clock.fault || v.totalCollisions || loc.height < 0.25 || v.uprightDot < 0.7) break;
    }
    const tape = inputs.subarray(0, v.tick * 4);
    const report = {
      id: track.id,
      device,
      seed,
      pace,
      start: track.points[start]!.s,
      ticks: v.tick,
      valid: clock.valid,
      results,
      peak,
      maxSide,
      minHeight,
      maxHeight,
      maxAir,
      brakes,
      abs,
      firstBrake: brakesAt[0],
      fault: clock.fault,
      at: clock.loc.s,
      collisions: v.totalCollisions,
      revisions: sim.getPoseRevision(),
      speed: sim.limitCounts.speed,
      vertical: sim.limitCounts.vertical,
      angular: v.track?.angularLimits,
      input: digest(tape),
      poses: digest(poses.subarray(0, v.tick * 7)),
      ghost: digest(ghost),
      trace: digest(Float64Array.from(clock.best?.trace ?? [])),
    };
    return { report, tape, ghost, samples };
  } finally {
    sim.dispose();
  }
}
export async function check(trial: Trial, key: string, details = false) {
  const a = await drive(trial, undefined, details);
  const r = a.report;
  console.log(key, JSON.stringify(r));
  mkdirSync(key.slice(0, key.lastIndexOf('/')), { recursive: true });
  writeFileSync(key + '.json', JSON.stringify(r, null, 2) + '\n');
  writeFileSync(key + '.f64.gz', gzipSync(a.tape));
  if (details) writeFileSync(key + '.samples.gz', gzipSync(Float64Array.from(a.samples)));
  writeFileSync(key + '.ghost', a.ghost);
  const b = await drive(trial, a.tape, details);
  if (details)
    assert.equal(digest(Float64Array.from(b.samples)), digest(Float64Array.from(a.samples)));
  assert.deepEqual(b.report, r);
  if (trial.fault) assert.equal(r.fault, 'outside');
  else {
    assert.equal(r.valid, trial.laps);
    assert(
      a.ghost.length > 0 &&
        !r.fault &&
        !r.collisions &&
        !r.revisions &&
        !r.speed &&
        !r.vertical &&
        !r.angular,
    );
  }
  return r;
}
