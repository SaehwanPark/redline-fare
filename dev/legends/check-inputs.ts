// Reopen each persisted input, independently recompute the entire session,
// then compare the real keyboard/mouse or virtual pad representation.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { legends, legendPreset } from '../../src/shared/circuit/legends';
import { courses } from '../../src/shared/circuit/setup';
import { decodeGhost, encodeGhost } from '../../src/shared/circuit/ghost';
import { devices } from '../circuit/devices';
import { hash, recordControls } from './inputs';
import { releaseSite } from './release-site';
import { drive, readTrack } from './run';

const { root, manifest, tools } = releaseSite();
const rows = [];
for (const car of legends) {
  for (const { id } of courses) {
    const track = readTrack(id);
    for (const suffix of [...devices, ...(id === 'north' ? [14729, 58313, 91009] : [])]) {
      const validation = typeof suffix === 'number';
      const device = validation ? 'analog' : suffix;
      const seed = validation ? suffix : 731;
      const laps = validation ? 1 : 5;
      const base = join(root, validation ? 'limits' : 'endurance', [car, id, suffix].join('-'));
      const r = JSON.parse(readFileSync(base + '.json', 'utf8'));
      const bytes = gunzipSync(readFileSync(base + '.f64.gz'));
      const tape = new Float64Array(Uint8Array.from(bytes).buffer);
      assert.equal(tape.length, 4 * r.ticks);
      assert.equal(hash(bytes), r.input);
      const spec = legendPreset(car);
      const { report, ghost, samples } = await drive(
        { track, spec, device, seed, laps, pace: r.pace },
        tape,
        validation,
      );
      assert.deepEqual(report, r);
      assert.deepEqual(Buffer.from(ghost), readFileSync(base + '.ghost'));
      const best = Math.min(...report.results.map((l) => l.time));
      const compressed = decodeGhost(ghost, best);
      assert(compressed);
      let match;
      if (validation) {
        const telemetry = gunzipSync(readFileSync(base + '.samples.gz'));
        assert.equal(hash(telemetry), hash(Float64Array.from(samples)));
        match = { telemetry: hash(telemetry) };
      } else {
        const t = await recordControls({ id, car, device, laps });
        const times = report.results.map((e) => e.time);
        const delta = Math.max(...times.map((v, i) => Math.abs(t.times[i]! - v)));
        const same = t.poses === r.poses;
        if (same) {
          assert.equal(delta, 0);
          assert.equal(t.ticks, r.ticks);
          assert.equal(t.best!.time, best);
          assert.deepEqual(t.ghost, encodeGhost(compressed, t.key));
          assert.equal(hash(Float64Array.from(t.best!.trace)), r.trace);
        }
        match = {
          key: t.key,
          axes: t.input,
          ticks: t.ticks,
          poses: t.poses,
          times: t.times,
          ghost: hash(t.ghost),
          trace: hash(Float64Array.from(t.best!.trace)),
          same,
          delta,
        };
      }
      rows.push({ car, ...report, match });
      console.log(car, id, suffix, r.ticks, match.same, match.delta);
    }
  }
}
assert.equal(rows.length, 60);
writeFileSync(
  join(root, 'replayed.json.gz'),
  gzipSync(JSON.stringify({ tools, zip: manifest.zip, rows })),
);
