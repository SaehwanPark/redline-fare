import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

export function reference139() {
  const { after } = JSON.parse(
    gunzipSync(readFileSync('docs/metrics/1.39.0-release-views.json.gz')).toString('utf8'),
  );
  const controls = new Map<string, Buffer>();
  const keys = Object.keys(after.rows);
  assert.equal(keys.length, 20);
  for (const key of keys) {
    const row = after.rows[key];
    const scene = key.replace(/-web(gpu|gl2)$/, '');
    // S2 stops before S1 on GP. S3 and S4 stop before S5 on
    // Nordschleife. Both backends replay each of these exact prefixes.
    const name = scene === 'S2' ? 'S1' : scene === 'S3' || scene === 'S4' ? 'S5' : scene;
    const path = join('docs/data/legends/release/inputs', name + '.f64.gz');
    const { state } = row.trace;
    const tape = gunzipSync(readFileSync(path)).subarray(0, state.vehicle.tick * 72);
    assert.equal(tape.length, state.vehicle.tick * 72);
    assert.equal(createHash('sha256').update(tape).digest('hex'), state.input);
    controls.set(key, tape);
  }
  return { manifest: after.manifest, rows: after.rows, controls };
}
