import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readTrack } from '../legends/run';
import { mountainSimulation } from '../../src/mountain-simulation';
import { reverseRoute, type Track } from '../../src/shared/circuit/track';
import { edge } from '../../src/shared/circuit/ribbon';
import { LapClock } from '../../src/shared/circuit/timing';
import { CircuitDriver } from '../../src/core/competition/driver';
import { legends, carId, type Legend } from '../../src/shared/fleet';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { type VehicleSnapshot } from '../../src/shared/types';
import { type VehiclePreset } from '../../src/shared/presets';
import { yawFromQuat } from '../../src/shared/math';
import { drills, mountainKey, recoveryPoint } from '../../src/shared/mountain';
import { mountainRun } from '../../src/mountain-run';
import {
  encodeGhost,
  decodeGhost,
  GhostRecorder,
  type GhostLap,
} from '../../src/shared/circuit/ghost';
import { parseLap, storedLap } from '../../src/circuit-store';

const dir = 'artifacts/drive/57b',
  seed = 41001;
mkdirSync(dir, { recursive: true });

// Horizontal gap between the rotated body rectangle and the collision mesh.
// Clip each rail segment to the body, then compare both sets of endpoints.
function clearance(track: Track, index: number, v: VehicleSnapshot, spec: VehiclePreset) {
  const yaw = yawFromQuat(v.rotation),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const w = spec.halfWidthM,
    l = spec.halfLengthM;
  let gap = Infinity;
  for (const band of [-4, 4]) {
    let a = 0,
      b = 0;
    const first = Math.max(0, index - 5);
    for (let i = first; i <= Math.min(track.points.length - 1, index + 6); i++) {
      const p = track.points[i]!,
        d = edge(p, band);
      const dx = p.x + p.rx * d - v.position.x,
        dz = p.z + p.rz * d - v.position.z;
      const x = c * dx - s * dz,
        z = s * dx + c * dz;
      gap = Math.min(gap, Math.hypot(Math.max(0, Math.abs(x) - w), Math.max(0, Math.abs(z) - l)));
      if (i !== first) {
        const u = x - a,
          t = z - b;
        const q = Math.abs(x + a) <= 2 * w + Math.abs(u) && Math.abs(z + b) <= 2 * l + Math.abs(t);
        if (q && Math.abs(a * t - b * u) <= w * Math.abs(t) + l * Math.abs(u)) return 0;
        for (const r of [-w, w])
          for (const f of [-l, l]) {
            const h = Math.max(0, Math.min(1, ((r - a) * u + (f - b) * t) / (u * u + t * t)));
            gap = Math.min(gap, Math.hypot(a + h * u - r, b + h * t - f));
          }
      }
      a = x;
      b = z;
    }
  }
  return gap;
}
async function drive(track: Track, car: Legend, input?: Float64Array) {
  const uphill = track.direction === 'reverse',
    setup = { car, uphill, drill: null, time: 'midday' as const };
  const run = await mountainRun(track, setup, DEFAULT_SETTINGS);
  const { clock, start } = run;
  assert.equal(start, 10);
  const sim = await mountainSimulation(track, start, car, seed);
  const tape = input ?? new Float64Array(120000 * 3);
  try {
    const spec = sim.getPreset(),
      state = sim.getSnapshot(),
      loc = clock.loc;
    const pilot = new CircuitDriver(track, seed, 1, undefined, spec);
    const field = [{ state, spec, loc }];
    const recorder = new GhostRecorder(),
      gates: number[] = [];
    let ghost: GhostLap | null = null;
    const key = mountainKey(track, car, DEFAULT_SETTINGS),
      cfg = spec.track!.electric;
    const hash = createHash('sha256'),
      frame = new Float64Array(5);
    assert.equal(carId(spec), car);
    assert.equal(state.track?.electric?.energyKWh, cfg?.initialKWh);
    const rev = sim.getPoseRevision(),
      launch = clearance(track, start, state, spec);
    assert(launch > 0 && track.points[start]!.s < -140);
    const apex = uphill ? 2211.99 : 7095.47;
    let margin = Infinity,
      grounded = 4,
      load = Infinity,
      frames = 0,
      lift = 0,
      unloaded = 0,
      minSpeed = Infinity,
      balance = 0;
    while (!clock.finished && state.tick * 3 < tape.length) {
      const k = state.tick * 3,
        u = input ? pilot.input : pilot.drive(field, 0);
      if (input) {
        u.throttle = tape[k]!;
        u.brake = tape[k + 1]!;
        u.steer = tape[k + 2]!;
      } else {
        tape[k] = u.throttle;
        tape[k + 1] = u.brake;
        tape[k + 2] = u.steer;
      }
      sim.step(u);
      clock.tick(state);
      if (clock.fault || clock.lastFault || sim.getPoseRevision() !== rev)
        throw Error([track.direction, car, state.tick, loc.s, clock.fault].join(':'));
      const next = track.gates[gates.length];
      if (next !== undefined && loc.s >= track.points[next]!.s) gates.push(state.tick);
      ghost = recorder.tick(state, clock) ?? ghost;
      if (Math.abs(loc.s - apex) <= 35) {
        frames++;
        if (state.groundedWheels < 4) lift++;
        if (state.wheels.some((w) => w.normalLoadN <= 0)) unloaded++;
        margin = Math.min(margin, clearance(track, loc.index, state, spec));
        grounded = Math.min(grounded, state.groundedWheels);
        for (const w of state.wheels) load = Math.min(load, w.normalLoadN);
        minSpeed = Math.min(minSpeed, state.speedKmh);
      }
      const e = state.track?.electric;
      if (cfg) {
        assert(e && e.energyKWh >= 0 && e.energyKWh <= cfg.capacityKWh);
        balance = Math.max(
          balance,
          Math.abs(cfg.initialKWh + e.recoveredKWh - e.deliveredKWh - e.lossesKWh - e.energyKWh),
        );
      }
      frame[0] = state.position.x;
      frame[1] = state.position.y;
      frame[2] = state.position.z;
      frame[3] = state.speedMs;
      frame[4] = e?.energyKWh ?? 0;
      hash.update(frame);
    }
    assert.equal(clock.valid, 1);
    assert.equal(gates.length, track.gates.length);
    assert.equal(gates.at(-1), state.tick);
    assert(frames > 0 && margin > 0 && grounded > 0 && balance < 1e-7);
    assert(clock.best && ghost);
    const record = storedLap(key, clock.best),
      bytes = encodeGhost(ghost, key);
    assert.deepEqual(parseLap(key, track.length, record), clock.best);
    assert.deepEqual(decodeGhost(bytes, clock.last, key), ghost);
    for (const wrong of [
      mountainKey(reverseRoute(track), car, DEFAULT_SETTINGS),
      key.replace(':4:', ':3:'),
      key.replace('legends:1', 'legends:2'),
    ]) {
      assert.equal(parseLap(wrong, track.length, record), null);
      assert.equal(decodeGhost(bytes, clock.last, wrong), null);
    }
    const row = {
      car,
      uphill,
      seed,
      key,
      ticks: state.tick,
      gates,
      time: clock.last,
      apex,
      margin,
      grounded,
      load,
      frames,
      minSpeed,
      width: 2 * spec.halfWidthM,
      launch,
      lift,
      unloaded,
      recovery: Infinity,
      points: track.recovery.length,
      start: cfg?.initialKWh,
      end: state.track?.electric?.energyKWh,
      balance,
      path: hash.digest('hex'),
      ghost: createHash('sha256').update(bytes).digest('hex'),
    };
    const controls = tape.slice(0, state.tick * 3);
    if (!input) {
      const fresh = new LapClock(track, start);
      for (const station of track.recovery) {
        const index = recoveryPoint(track, station);
        sim.recoverCircuit(index);
        fresh.recover(index);
        assert.equal(fresh.fault, 'recovery');
        assert.equal(carId(sim.getPreset()), car);
        const gap = clearance(track, index, state, spec);
        assert(gap > 0);
        row.recovery = Math.min(row.recovery, gap);
      }
      for (const drill of drills) {
        const r = await mountainRun(track, { ...setup, drill }, DEFAULT_SETTINGS);
        assert(r.timer && !r.replay && !r.clock.save);
        const practice = await mountainSimulation(track, r.start, car, seed);
        try {
          practice.reset();
          pilot.reset();
          const v = practice.getSnapshot(),
            cars = [{ spec, loc: r.clock.loc, state: v }];
          while (!r.done && v.tick < 120000) {
            practice.step(pilot.drive(cars, 0));
            r.tick(v);
          }
          assert(r.done && !r.timer.fault, [car, drill, r.timer.fault].join(':'));
        } finally {
          practice.dispose();
        }
      }
    }
    return { row, controls };
  } finally {
    sim.dispose();
  }
}
const down = readTrack('haruna'),
  rows = [];
for (const track of [down, reverseRoute(down)])
  for (const car of legends) {
    const { row, controls } = await drive(track, car);
    const file = dir + '/' + track.direction + '-' + car + '.f64.gz';
    writeFileSync(file, gzipSync(controls));
    const copy = await drive(track, car, controls);
    const { recovery, ...a } = row;
    const { recovery: unchecked, ...b } = copy.row;
    assert(recovery > 0 && recovery < unchecked);
    assert.deepEqual(a, b);
    console.log(
      track.direction,
      car,
      row.ticks,
      row.gates.length,
      row.margin.toFixed(3),
      row.grounded,
      Math.round(row.load),
      row.end,
    );
    rows.push(row);
  }
writeFileSync(dir + '/pass.json.gz', gzipSync(JSON.stringify(rows)));
