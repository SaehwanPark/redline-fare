import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { tsImport } from 'tsx/esm/api';
import { backends, file, sha } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { timing } from './art-motion-frames.mjs';
import { collectControls, reviewControls } from './art-motion-controls.mjs';
import { verifyRoad } from './art-motion-road.mjs';
import { peaks } from './art-motion-peaks.mjs';
import { recordings } from './art-motion-takes.mjs';

const args = process.argv.slice(2);
assert(args.length === 0 || args.length === 2, 'Provide both the take root and unpacked candidate');
const [root, candidate] = args;
const dest = 'docs/metrics/1.39.0-motion';
const path = join(dest, 'summary.json.gz');
const release = packed('docs/metrics/1.39.0-release-views.json.gz');
const prior = packed('docs/metrics/1.38.0-release-views.json.gz');
const refs = { base: release.before, prior: prior.after, final: release.after };
assert.deepEqual(refs.base.manifest, prior.before.manifest);
assert.deepEqual(
  Object.values(refs).map((v) => v.manifest.version),
  ['1.26.0', '1.38.0', '1.39.0'],
);
const summary = {
  builds: Object.values(refs).map(({ manifest: { version, revision, zip } }) => ({
    version,
    revision,
    zip,
  })),
  captures: [],
};
const ids = Object.keys(timing);
if (root) {
  assert.equal(file(candidate, 'sample.zip'), refs.final.manifest.zip);
  const { makeTake } = await tsImport('../dev/art/takes.ts', import.meta.url);
  mkdirSync(join(dest, 'inputs'), { recursive: true });
  for (const id of ids) {
    const { data } = await makeTake(candidate, id, release);
    writeFileSync(join(dest, 'inputs', id + '.f64.gz'), gzipSync(data, { level: 9 }));
  }
  copyFileSync(
    join(candidate, 'shadow-proof', 'shadow-road.json.gz'),
    join(dest, 'shadow.json.gz'),
  );
}
summary.shadow = verifyRoad(packed(join(dest, 'shadow.json.gz')), refs.final.manifest);
for (const [i, id] of ids.entries()) {
  const bytes = gunzipSync(readFileSync(join(dest, 'inputs', id + '.f64.gz')));
  const [from, frames, at] = timing[id];
  assert.equal(bytes.length, 72 * (from + 2 * (frames - 1)));
  if (id !== 'rail')
    assert.equal(
      sha(bytes.subarray(0, at * 72)),
      refs.final.rows[id + '-webgpu'].trace.state.input,
    );
  for (const api of backends) {
    const { shots, summary: pair } = recordings({ dest, root, refs, api, id });
    const key = id + '-' + api;
    const name = join(dest, key + '-controls.json.gz');
    const data = root ? collectControls(root, api, id) : packed(name);
    const controls = reviewControls(data, shots, refs, root);
    if (root) save(name, data);
    const row = { id, api, ...pair, controls, digest: file(name) };
    if (api === 'webgl2') {
      const other = summary.captures[2 * i];
      assert.equal(other.id, id);
      assert.equal(other.input, row.input);
      for (const k of Object.keys(refs)) {
        assert.equal(other[k].motion, row[k].motion);
        assert.equal(other[k].trajectory, row[k].trajectory);
        assert.deepEqual(
          other[k].starts.map((voice) => voice.map((x) => x[0])),
          row[k].starts.map((voice) => voice.map((x) => x[0])),
        );
      }
    }
    console.log(
      key,
      frames,
      controls.previous.pixels,
      controls.now.pixels,
      row.final.rise,
      row.final.calls,
    );
    summary.captures.push(row);
  }
}
assert.equal(summary.captures.length, 14);
const total = ids.reduce((n, id) => n + timing[id][1], 0);
assert.equal(total, 5100);
summary.peaks = peaks(summary, dest, root);
if (root) save(path, summary);
else assert.deepEqual(packed(path), summary);
console.log('Frames per version and renderer', total, 'shadow', summary.shadow);
