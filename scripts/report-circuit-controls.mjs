// Retain the replay key, outcomes and first-lap totals from each run. The
// larger corner and chunk series stay with the per-track input recordings.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [root = 'artifacts/circuits', destination = 'artifacts/circuits/control-laps.json.gz'] =
  process.argv.slice(2);

function collect(stage, devices) {
  const rows = [];
  for (const device of devices) {
    for (const track of ['gp', 'north', 'south']) {
      const path = join(root, 'v3-' + stage + '-' + device, track, 'results.json');
      const runs = JSON.parse(readFileSync(path, 'utf8'));
      assert.equal(runs.length, 48, path);
      for (const r of runs) {
        assert.equal(r.id, track);
        assert.equal(r.device, device);
        assert.equal(r.driver, 3);
        if (r.analysis) delete r.analysis.corners;
        delete r.telemetry.sections;
        r.key = [track, r.car, r.mode, Number(r.tuned), device].join('-');
        rows.push(r);
      }
    }
  }
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
  assert.equal(new Set(rows.map((r) => r.revision)).size, 1);
  return rows;
}

const devices = ['analog', 'keyboard', 'mouse'];
const before = collect('before', devices);
const after = collect('after', devices);
const five = collect('five', ['analog']);
const runner = after[0].revision;
writeFileSync(destination, gzipSync(JSON.stringify({ runner, before, after, five }), { level: 9 }));
console.log(destination, before.length, after.length, five.length);
