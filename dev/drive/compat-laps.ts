import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core/simulation';
import { CircuitDriver } from '../../src/core/competition/driver';
import { isVehicleId, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { VEHICLE_ECONOMY_CATALOG } from '../../src/shared/progression';
import { UPGRADE_CATALOG } from '../../src/shared/upgrades';
import { legends } from '../../src/shared/circuit/legends';
import { parseSetup, circuitPreset, circuitStart, recordKey } from '../../src/shared/circuit/setup';
import { GhostRecorder, encodeGhost, decodeGhost } from '../../src/shared/circuit/ghost';
import { LapClock } from '../../src/shared/circuit/timing';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import { mountainModels, mountainPreset } from '../../src/shared/mountain-cars';
import { mountainKey } from '../../src/shared/mountain';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { boundRecord, parseLap, storedLap } from '../../src/circuit-store';

// Copy this file into the 1.74.0 source tree to produce the original records.
// The last two keys are display strings, not specification fields.
function hash(value: unknown) {
  return createHash('sha256')
    .update(value instanceof Uint8Array ? value : JSON.stringify(value))
    .digest('hex');
}
const evidence = process.argv[2] ?? 'artifacts/drive/56a/current';
mkdirSync(evidence, { recursive: true });
const rows = [];
const samples = [];
const seed = 71;
for (const id of ['gp', 'haruna'] as const) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const roster =
    id === 'gp'
      ? [...VEHICLE_PRESET_ORDER, ...legends]
      : [...VEHICLE_PRESET_ORDER, ...mountainModels];
  for (const car of roster) {
    const setup = parseSetup(
      isVehicleId(car) ? { car } : { group: 'legends', legend: car, legendGhost: 'personal' },
    );
    const mountain = mountainModels.find((m) => m === car);
    const pass = mountain ?? (isVehicleId(car) ? car : null);
    const key =
      id === 'gp'
        ? recordKey(setup, track.version, DEFAULT_SETTINGS)
        : mountainKey(track, pass!, DEFAULT_SETTINGS);
    const spec = id === 'gp' ? circuitPreset(setup) : mountainPreset(pass!);
    const start = id === 'gp' ? circuitStart(setup, track) : 10;
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(track, start),
      seed,
      drivingMode: 'Sport',
      presetId: spec.id,
    });
    try {
      if (id === 'gp' || spec.mountain) sim.loadPreset(spec, true);
      const clock = new LapClock(track, start),
        recorder = new GhostRecorder();
      const state = sim.getSnapshot(),
        driver = new CircuitDriver(track, seed, 1, undefined, spec);
      const field = [{ state, spec, loc: clock.loc }];
      let ghost = null;
      const path = createHash('sha256'),
        frame = new Float64Array(7),
        revision = sim.getPoseRevision();
      while (!ghost && state.tick < 160000) {
        const input = driver.drive(field, 0);
        frame[0] = input.throttle;
        frame[1] = input.brake;
        frame[2] = input.steer;
        sim.step(input);
        clock.tick(state);
        frame[3] = state.position.x;
        frame[4] = state.position.y;
        frame[5] = state.position.z;
        frame[6] = state.speedMs;
        path.update(frame);
        if (clock.fault || clock.lastFault || sim.getPoseRevision() !== revision)
          throw Error([id, car, state.tick, clock.fault, clock.lastFault].join(':'));
        ghost = recorder.tick(state, clock);
      }
      assert(clock.valid === 1 && clock.best && ghost, car);
      const record = storedLap(key, clock.best);
      assert.deepEqual(parseLap(key, track.length, record), clock.best);
      const bound = boundRecord(key);
      const bytes = encodeGhost(ghost, bound ? key : '');
      assert.deepEqual(decodeGhost(bytes, ghost.time, bound ? key : ''), ghost);
      const { name, description, ...physics } = spec;
      assert(name && description);
      rows.push({
        id,
        car,
        key,
        physics: hash(physics),
        path: path.digest('hex'),
        ticks: state.tick,
        time: clock.last,
        record: hash(record),
        ghost: hash(bytes),
      });
      samples.push({
        id,
        car,
        key,
        bound,
        setup,
        record,
        bytes: Buffer.from(bytes).toString('base64'),
      });
      console.log(id, car, state.tick, clock.last.toFixed(3));
    } finally {
      sim.dispose();
    }
  }
}
const comparison = {
  seed,
  economy: hash(VEHICLE_ECONOMY_CATALOG),
  parts: hash(UPGRADE_CATALOG),
  rows,
};
writeFileSync(evidence + '/samples.json.gz', gzipSync(JSON.stringify(samples)));
writeFileSync(evidence + '/comparison.json', JSON.stringify(comparison, null, 2) + '\n');
if (process.argv[3])
  assert.deepEqual(comparison, JSON.parse(readFileSync(process.argv[3], 'utf8')));
