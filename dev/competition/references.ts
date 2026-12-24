import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import {
  courses,
  parseSetup,
  circuitPreset,
  circuitStart,
  type CourseId,
} from '../../src/shared/circuit/setup';
import { roadReferenceId } from '../../src/shared/circuit/challenge';
import { GhostRecorder, encodeGhost, decodeGhost } from '../../src/shared/circuit/ghost';
import { LapClock } from '../../src/shared/circuit/timing';
import { circuitLayout } from '../../src/shared/circuit/track';
import { STOCK_ASSISTS } from '../../src/shared/driver-settings';
import { VEHICLE_PRESET_ORDER, type VehicleId } from '../../src/shared/presets';
import { Driver } from '../circuit/driver';
import { readTrack } from '../legends/run';
import { makeInput } from '../headless/scenarios';

const seed = 71;
const digest = (bytes: Float64Array | Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');
async function lap(id: CourseId, car: VehicleId, input?: Float64Array) {
  const track = readTrack(id);
  const setup = parseSetup({ id, car, mode: 'Comfort' });
  const spec = circuitPreset(setup);
  const start = circuitStart(setup, track);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: car,
    drivingMode: setup.mode,
    seed,
  });
  try {
    sim.loadPreset(spec, true);
    const driver = input ? null : new Driver(track, spec, seed);
    const raw = makeInput(0, 0, 0, 0, false);
    raw.assists = STOCK_ASSISTS;
    const clock = new LapClock(track, start);
    const recorder = new GhostRecorder();
    const v = sim.getSnapshot();
    const tape = input ?? new Float64Array(Math.ceil(track.length / 8) * 120 * 3);
    const poses = createHash('sha256');
    const pose = new Float64Array(7);
    for (let i = 0; i < tape.length; i += 3) {
      if (driver) {
        const u = driver.drive(v, clock.loc);
        tape[i] = u.throttle;
        tape[i + 1] = u.brake;
        tape[i + 2] = u.steer;
      }
      raw.throttle = tape[i]!;
      raw.brake = tape[i + 1]!;
      raw.steer = tape[i + 2]!;
      sim.step(raw);
      clock.tick(v);
      const p = v.position,
        q = v.rotation;
      pose[0] = p.x;
      pose[1] = p.y;
      pose[2] = p.z;
      pose[3] = q.x;
      pose[4] = q.y;
      pose[5] = q.z;
      pose[6] = q.w;
      assert(
        pose.every(Number.isFinite) &&
          !clock.fault &&
          !clock.lastFault &&
          !v.totalCollisions &&
          !sim.getPoseRevision(),
        [id, car, v.tick, clock.fault].join('/'),
      );
      poses.update(pose);
      const ghost = recorder.tick(v, clock);
      if (!ghost) continue;
      assert(clock.valid === 1 && clock.best && clock.best.time === ghost.time);
      const bytes = encodeGhost(ghost);
      const decoded = decodeGhost(bytes, ghost.time);
      assert(decoded);
      assert.deepEqual(encodeGhost(decoded), bytes);
      const axes = tape.subarray(0, i + 3);
      const key = roadReferenceId(id, track.version, car);
      const ref = { file: id + '-' + car + '.bin', time: ghost.time, sha256: digest(bytes), seed };
      const report = {
        key,
        ref,
        parts: setup.parts,
        mode: setup.mode,
        assists: raw.assists,
        ticks: v.tick,
        input: digest(axes),
        poses: poses.digest('hex'),
        trace: digest(Float64Array.from(clock.best.trace)),
        splits: clock.best.splits,
      };
      return { axes, bytes, report };
    }
    throw Error('No valid lap ' + car + ' ' + id);
  } finally {
    sim.dispose();
  }
}
if (process.argv.includes('--gp-civic')) {
  const { bytes, report } = await lap('gp', 'ff_compact');
  const saved = JSON.parse(readFileSync('docs/data/competition/road-references.json', 'utf8'));
  assert.deepEqual(report, saved[0]);
  assert.deepEqual(
    bytes,
    Uint8Array.from(readFileSync('public/circuits/ghosts/' + report.ref.file)),
  );
  console.log(report.key, report.ticks, report.ref.sha256);
  process.exit(0);
}
const check = process.argv.includes('--check');
function emit(file: string, value: Uint8Array | string) {
  if (check) assert(readFileSync(file).equals(Buffer.from(value)), file);
  else writeFileSync(file, value);
}
const reports = [];
for (const { id } of courses)
  for (const car of VEHICLE_PRESET_ORDER) {
    const { axes, bytes, report } = await lap(id, car);
    const replay = await lap(id, car, axes);
    assert.deepEqual(replay.report, report);
    assert.deepEqual(replay.bytes, bytes);
    emit('public/circuits/ghosts/' + report.ref.file, bytes);
    reports.push(report);
    console.log(report.key, report.ref.time, report.ticks, bytes.length);
  }
const entries = Object.fromEntries(reports.map((r) => [r.key, r.ref]));
assert.equal(Object.keys(entries).length, 24);
emit('src/data/generated/road-references.json', JSON.stringify(entries, null, 2) + '\n');
emit('docs/data/competition/road-references.json', JSON.stringify(reports, null, 2) + '\n');
