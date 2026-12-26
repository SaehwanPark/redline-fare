import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { mountainSimulation } from '../../src/mountain-simulation';
import { HeadlessSimulation } from '../../src/core/simulation';
import { CircuitDriver } from '../../src/core/competition/driver';
import { carId, sports, fleet, carGroup, type CarId } from '../../src/shared/fleet';
import {
  courses,
  circuitPreset,
  circuitStart,
  parseSetup,
  recordKey,
  type CourseId,
} from '../../src/shared/circuit/setup';
import {
  GhostRecorder,
  encodeGhost,
  decodeGhost,
  sampleGhost,
  type GhostLap,
} from '../../src/shared/circuit/ghost';
import { CleanRun } from '../../src/shared/circuit/clean-run';
import { LapClock } from '../../src/shared/circuit/timing';
import { mountainKey } from '../../src/shared/mountain';
import { circuitLayout, parseTrack, reverseRoute } from '../../src/shared/circuit/track';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { boundRecord, parseLap, storedLap } from '../../src/circuit-store';

const seed = 71;
const candidate = process.env.DRIVE_CANDIDATE;
const routes = [...courses.map((c) => c.id), 'down', 'up'] as const;
type Route = CourseId | 'up' | 'down';
const wanted = process.argv.find((arg) => arg.startsWith('--route='))?.slice(8);
const full = routes.find((id) => id === wanted);
if (wanted && !full) throw Error('Unknown route ' + wanted);
const dir =
  process.env.DRIVE_VIEWS_DIR ?? (full ? 'artifacts/drive/57c/solo' : 'artifacts/drive/57a');
mkdirSync(dir, { recursive: true });
function hash(data: Uint8Array | Float64Array) {
  return createHash('sha256').update(data).digest('hex');
}
async function trial(id: Route, car: CarId, laps: number, tape: Float64Array, play: boolean) {
  const name = id === 'up' || id === 'down' ? 'haruna' : id;
  const road = parseTrack(
    JSON.parse(
      readFileSync(
        (candidate ? candidate + '/site' : 'public') + '/circuits/' + name + '.json',
        'utf8',
      ),
    ),
    name,
  );
  const track = id === 'up' ? reverseRoute(road) : road;
  const setup = parseSetup({
    id,
    group: carGroup(car),
    car,
    sport: car,
    legend: car,
  });
  const start = track.closed ? circuitStart(setup, track) : 10;
  const spec = circuitPreset(setup);
  const key = track.closed
    ? recordKey(setup, track.version, DEFAULT_SETTINGS)
    : mountainKey(track, car, DEFAULT_SETTINGS);
  // A production mountain session starts regular cars without a second preset reset.
  const pass = !!candidate && !track.closed;
  const sim = pass
    ? await mountainSimulation(track, start, car, seed)
    : await HeadlessSimulation.create({
        layout: circuitLayout(track, start),
        seed,
        drivingMode: 'Sport',
        presetId: spec.id,
      });
  try {
    if (!pass) sim.loadPreset(spec, true);
    assert.equal(carId(sim.getPreset()), car);
    const state = sim.getSnapshot(),
      revision = sim.getPoseRevision();
    const clean = new CleanRun();
    const clock = new LapClock(track, start, undefined, clean),
      recorder = new GhostRecorder(),
      pilot = new CircuitDriver(track, pass ? 41001 : seed, 1, undefined, spec);
    const field = [{ spec, state, loc: clock.loc }];
    const gates: number[] = [],
      times: number[] = [],
      trace = createHash('sha256'),
      xyz = new Float64Array(4);
    let ghost: GhostLap | null = null,
      gate = 0,
      brake = 0,
      low = 0,
      exit = 0,
      brakeTick = 0,
      lowTick = 0,
      exitTick = 0;
    while (clock.valid < laps && state.tick * 3 < tape.length) {
      const k = state.tick * 3;
      const input = play ? pilot.input : pilot.drive(field, 0);
      if (play) {
        input.throttle = tape[k]!;
        input.brake = tape[k + 1]!;
        input.steer = tape[k + 2]!;
      } else {
        tape[k] = input.throttle;
        tape[k + 1] = input.brake;
        tape[k + 2] = input.steer;
      }
      const lap = clock.lap;
      sim.step(input);
      clock.tick(state);
      xyz[0] = state.position.x;
      xyz[1] = state.position.y;
      xyz[2] = state.position.z;
      xyz[3] = state.speedMs;
      trace.update(xyz);
      const v = state.speedMs * 3.6;
      // Follow a single braking zone through the first 30 km/h of reacceleration.
      if (!exitTick) {
        if (input.brake > 0.3 && v > 120 && v > brake) {
          brake = low = v;
          brakeTick = lowTick = state.tick;
        }
        if (v < low) {
          low = v;
          lowTick = state.tick;
        }
        if (input.throttle > 0.3 && low < brake - 30 && v >= low + 30) {
          exit = v;
          exitTick = state.tick;
        }
      }
      if (clock.fault || clock.lastFault || sim.getPoseRevision() !== revision)
        throw Error(
          [id, car, state.tick, clock.fault, clock.lastFault, clock.loc.s, clock.loc.lateral].join(
            ':',
          ),
        );
      if (clock.lap !== lap) {
        if (lap) {
          assert.equal(gate, track.gates.length - (track.closed ? 0 : 1));
          times.push(clock.last);
        }
        gates.push(state.tick);
        gate = 1;
      }
      const next = track.gates[gate];
      if (
        !clock.finished &&
        clock.lap &&
        next !== undefined &&
        clock.loc.s >= track.points[next]!.s
      ) {
        gates.push(state.tick);
        gate++;
      }
      ghost = recorder.tick(state, clock) ?? ghost;
    }
    assert.equal(clock.valid, laps);
    assert.equal(clean.completed, laps);
    assert.equal(clean.lastSeconds, clock.last);
    assert.equal(clean.lastFinish, clock.lastTick);
    assert.equal(gates.length, track.gates.length * laps + Number(track.closed));
    assert(gates.every((t, i) => t > (gates[i - 1] ?? 0)));
    assert(ghost && clock.best);
    const record = storedLap(key, clock.best);
    assert.deepEqual(parseLap(key, track.length, record), clock.best);
    const binding = boundRecord(key) ? key : '';
    const bytes = encodeGhost(ghost, binding),
      restored = decodeGhost(bytes, clock.best.time, binding);
    assert.deepEqual(restored, ghost);
    if (binding) assert.equal(decodeGhost(bytes, clock.best.time, binding + ':other'), null);
    const pose = new Float64Array(7);
    for (let tick = 0; tick <= restored.time * 120; tick++) {
      sampleGhost(restored, tick / 120, pose);
      assert(pose.every(Number.isFinite));
    }
    const ticks = state.tick;
    return {
      id,
      car,
      key,
      seed,
      ...(pass ? { pilotSeed: 41001 } : {}),
      ticks,
      gates,
      times,
      clean: clean.clean,
      firstFault: clean.lastFault,
      failedAt: clean.lastFailedAt,
      brake,
      low,
      exit,
      brakeTick,
      lowTick,
      exitTick,
      path: trace.digest('hex'),
      input: hash(tape.subarray(0, ticks * 3)),
      record: hash(Buffer.from(JSON.stringify(record))),
      ghost: hash(bytes),
    };
  } finally {
    sim.dispose();
  }
}

const rows = [];
for (const id of full ? [full] : courses.map((c) => c.id))
  for (const car of full ? fleet : sports) {
    const laps = !full && id === 'gp' ? 5 : 1;
    const tape = new Float64Array(160000 * 3);
    const row = await trial(id, car, laps, tape, false);
    const input = tape.slice(0, row.ticks * 3);
    writeFileSync(dir + '/' + id + '-' + car + '.f64.gz', gzipSync(input));
    const replay = await trial(id, car, laps, input, true);
    assert.deepEqual(row, replay);
    console.log(
      id,
      car,
      row.ticks,
      row.gates.length,
      ...[row.brake, row.low, row.exit].map((v) => v.toFixed(1)),
    );
    if (laps > 1)
      assert(
        row.brakeTick < row.lowTick &&
          row.lowTick < row.exitTick &&
          row.exitTick - row.brakeTick < 3600 &&
          row.brake > 120 &&
          row.low < row.brake - 30 &&
          row.exit > row.low + 30,
      );
    rows.push(row);
  }
writeFileSync(dir + '/' + (full ?? 'solo') + '.json.gz', gzipSync(JSON.stringify(rows)));
