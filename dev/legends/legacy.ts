import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core/simulation';
import { parseTrack, circuitLayout } from '../../src/shared/circuit/track';
import { LapClock, PHYSICS_VERSION } from '../../src/shared/circuit/timing';
import { GhostRecorder, encodeGhost } from '../../src/shared/circuit/ghost';
import { VEHICLE_PRESETS, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { parseSetup, recordKey } from '../../src/shared/circuit/setup';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { Driver } from '../circuit/driver';

const [id, dir, action] = process.argv.slice(2);
assert(id && dir && (action === 'capture' || action === 'compare'));
assert.equal(PHYSICS_VERSION, 3);
const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
const start = track.points.length - 36,
  seed = 71;
mkdirSync(dir, { recursive: true });
const hash = (input: ArrayBufferView) =>
  createHash('sha256')
    .update(new Uint8Array(input.buffer, input.byteOffset, input.byteLength))
    .digest('hex');
const rows = [];
const fixtures = process.env.REDLINE_LEGACY_FIXTURES;
const saved = [];
if (fixtures) {
  assert.equal(action, 'compare');
  mkdirSync(fixtures, { recursive: true });
}
for (const car of VEHICLE_PRESET_ORDER) {
  const key = dir + '/' + id + '-' + car;
  const replay = action === 'compare';
  const tape = replay
    ? new Float64Array(Uint8Array.from(readFileSync(key + '.f64')).buffer)
    : new Float64Array(3 * 220000);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: car,
    drivingMode: 'Sport',
    seed,
  });
  const v = sim.getSnapshot(),
    clock = new LapClock(track, start),
    driver = new Driver(track, VEHICLE_PRESETS[car], seed),
    rec = new GhostRecorder();
  const pose = new Float64Array((7 * tape.length) / 3);
  let ghost = '';
  let crossing = 0;
  let bytes: Uint8Array | undefined;
  while (clock.lap < 2 && v.tick < tape.length / 3) {
    const k = v.tick * 3,
      u = driver.input;
    if (replay) {
      u.throttle = tape[k]!;
      u.brake = tape[k + 1]!;
      u.steer = tape[k + 2]!;
    } else {
      driver.drive(v, clock.loc);
      tape[k] = u.throttle;
      tape[k + 1] = u.brake;
      tape[k + 2] = u.steer;
    }
    sim.step(u);
    const p = v.position,
      q = v.rotation;
    pose.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], (v.tick - 1) * 7);
    clock.tick(v);
    if (clock.lap === 1 && !crossing) crossing = v.tick;
    const completed = rec.tick(v, clock);
    if (completed) {
      bytes = encodeGhost(completed);
      ghost = hash(bytes);
    }
  }
  assert(clock.best && ghost && clock.valid === 1 && !sim.getPoseRevision() && !v.totalCollisions);
  const input = tape.subarray(0, 3 * v.tick);
  const row = {
    id,
    car,
    ticks: v.tick,
    time: clock.best.time,
    splits: clock.best.splits,
    inputs: hash(input),
    poses: hash(pose.subarray(0, v.tick * 7)),
    trace: hash(Float64Array.from(clock.best.trace)),
    ghost,
  };
  if (!replay) writeFileSync(key + '.f64', input);
  if (fixtures) {
    assert(bytes && crossing > 0);
    const approach = input.subarray(0, 3 * crossing);
    const setup = parseSetup({ id, car });
    saved.push({
      ...row,
      key: recordKey(setup, track.version, DEFAULT_SETTINGS),
      record: clock.best,
      data: Buffer.from(bytes).toString('base64'),
      // Keep the original driver's steering through the flying start.
      // The northern approach already turns before the timing line.
      entry: {
        ticks: crossing,
        input: hash(approach),
        poses: hash(pose.subarray(0, 7 * crossing)),
        axes: Buffer.from(approach.buffer, approach.byteOffset, approach.byteLength).toString(
          'base64',
        ),
      },
    });
  }
  rows.push(row);
  console.log(id, car, row.time);
  sim.dispose();
}
if (action === 'capture')
  writeFileSync(dir + '/' + id + '.json', JSON.stringify(rows, null, 2) + '\n');
else assert.deepEqual(rows, JSON.parse(readFileSync(dir + '/' + id + '.json', 'utf8')));

// Only export records after comparing all eight input, pose, trace and
// replay hashes to the archived results on this course.
if (fixtures) writeFileSync(fixtures + '/' + id + '.json', JSON.stringify(saved));
