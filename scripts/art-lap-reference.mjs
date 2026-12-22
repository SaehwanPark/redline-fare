// Early 1.25.0 reports kept the inputs, lap times and ghost lengths.
// Reconstruct the omitted bytes using the driver that wrote each tape.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { sha } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';

const folder = 'docs/metrics/1.25.0-';
const destination = 'docs/metrics/1.38.0-lap-reference.json.gz';
const sessions = [
  ...packed(folder + 'circuit-controllers.json.gz').conditions,
  packed(folder + 'endurance.json.gz').north,
];
const readInput = (name) => gunzipSync(readFileSync(join(folder + 'inputs', name)));

async function rebuild(sources) {
  const result = {};
  for (const { input, inputSha256, records } of sessions) {
    const { revision, id, device, car, key, laps, simulated } = records.gpu;
    assert.match(revision, /^[0-9a-f]{40}$/);
    const root = resolve(sources, revision);
    const driver = await import(pathToFileURL(join(root, 'dev/circuit/production-record.ts')).href);
    const cwd = process.cwd();
    let tape;
    try {
      process.chdir(root);
      tape = device ? await driver.recordInputs(id, 0, device) : await driver.recordPad(id, 1800);
    } finally {
      process.chdir(cwd);
    }
    assert(Buffer.from(new Float64Array(tape.axes).buffer).equals(readInput(input)), input);
    assert.deepEqual(
      [tape.id, tape.car, tape.key, tape.laps, tape.seconds],
      [id, car, key, laps, simulated],
    );
    const ghost = Buffer.from(tape.ghost).toString('base64');
    result[input] = { revision, inputSha256, lap: tape.expected, ghost };
    console.log(input, revision, tape.seconds, tape.ghost.byteLength);
  }
  return result;
}

export function lapReference(rows = packed(destination)) {
  const entries = new Map();
  for (const { input, inputSha256, records } of sessions) {
    const { lap, ghost, revision, ...meta } = rows[input];
    const bytes = readInput(input);
    assert.equal(sha(bytes), inputSha256);
    assert.deepEqual(meta, { inputSha256 });
    const raw = Buffer.from(ghost, 'base64');
    assert.equal(raw.toString('base64'), ghost);
    const long = input === 'shipping-north-30min.f64.gz';
    const device = long ? 'pad' : records.gpu.device;
    const hz = device === 'pad' ? 40 : 60;
    for (const r of [records.gpu, records.gl]) {
      assert.equal(revision, r.revision);
      assert.equal(r.device, long ? undefined : device);
      assert.equal(bytes.length, r.frames * 24);
      assert.equal(r.frames / hz, r.simulated);
      assert.equal(r.period, Number((1000 / hz).toFixed(6)));
      assert.equal(lap.time, r.best);
      assert.deepEqual(lap.splits, r.splits);
      assert.equal(raw.length, r.ghostBytes);
    }
    entries.set(input, {
      device,
      hz,
      inputHz: hz,
      lapSha256: sha(JSON.stringify(lap)),
      ghostSha256: sha(raw),
    });
  }
  assert.equal(entries.size, 10);
  // The first valid lap remains the best in the 30-minute session.
  assert.deepEqual(entries.get('shipping-north-30min.f64.gz'), entries.get('north-pad.f64.gz'));
  assert.equal(Object.keys(rows).length, entries.size);
  return entries;
}

if (import.meta.main) {
  const dir = process.argv[2];
  const rows = dir ? await rebuild(dir) : packed(destination);
  lapReference(rows);
  if (dir) save(destination, rows);
  console.log('10 historical tapes, laps and ghosts checked');
}
