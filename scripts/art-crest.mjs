// The previous version was near the lower bound for the South skyline.
// Compare all six circuit views against Phase 12 as well as the previous
// release. Keep source pixels in the tile where the guide lost contrast.
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { backends, file, read } from './art-camera-views.mjs';
import { frame } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';

const version = '1.35.0';
const path = 'docs/metrics/' + version + '-crest.json.gz';
const first = packed('docs/metrics/1.26.0-art.json.gz');
const last = packed('docs/metrics/1.34.0-art.json.gz');
const [low, run, option] = process.argv.slice(2);
assert.equal(!!low, !!run);
assert(!option || (option === '--preflight' && run));
const weak = {
  revision: '1f59963e1366d4b52409daa86b7f79cbff7a5167',
  version,
  zip: '560db0c0c735f454ebd37db4132f1e465927ec3394fca3227e73e13b2de4668e',
};
const guideRevision = '19cf5c97c39882395eb5fbd56b4df94b34d13a9a';
const keys = backends.flatMap((g) => Array.from({ length: 6 }, (_, i) => 'S' + (i + 1) + '-' + g));
const at = (list, key) => list.find((r) => r.name === key);
function screen(folder, key) {
  const stem = join(folder, key);
  const raw = frame(stem + '.png', 'crop=84:68:610:258');
  return { ...read(stem + '.trace.json'), image: file(stem + '.png'), rgb: raw.toString('base64') };
}
function collect() {
  return {
    build: read(run, 'S6-webgpu.trace.json').build,
    gate: read(run, 'preflight.json').filter((r) => keys.includes(r.name)),
    samples: backends.map((g) =>
      [low, join(run, 'arrows', 'old', 'drs-1'), run].map((dir) => screen(dir, 'S6-' + g)),
    ),
  };
}
function range(row) {
  const bytes = Buffer.from(row.rgb, 'base64');
  assert.equal(bytes.length, 84 * 68 * 3);
  const y = [];
  for (let k = 0; k < bytes.length; k += 3)
    y.push((54 * bytes[k] + 183 * bytes[k + 1] + 19 * bytes[k + 2]) / 256);
  y.sort((a, b) => a - b);
  const dark = y[Math.floor(y.length * 0.02)],
    bright = y[Math.floor(y.length * 0.98)];
  return {
    dark,
    bright,
    range: bright - dark,
    clipped: y.filter((l) => l >= 253).length / y.length,
  };
}
function verify({ gate, samples, build }) {
  const live = option ? null : packed('docs/metrics/' + version + '-art.json.gz');
  assert.equal(build.version, version);
  if (live) assert.deepEqual(build, live.build);
  assert.equal(gate.length, keys.length);
  const passes = (b, a) => b.range + 1 >= 0.9 * a.range && b.clipped <= a.clipped + 0.02;
  for (const key of keys) {
    const before = at(first.gate, key),
      old = at(last.gate, key),
      now = at(gate, key);
    if (live) assert.deepEqual(now, at(live.gate, key));
    assert.deepEqual(now.a, old.b);
    assert.equal(now.frames, before.frames);
    assert(now.ok && passes(now.b, old.b) && passes(now.b, before.b), key);
    console.log(key, before.b.range, old.b.range, now.b.range);
  }
  assert.equal(samples.length, 2);
  for (const [i, group] of samples.entries()) {
    const key = 'S6-' + backends[i];
    assert.deepEqual(
      group.map((r) => r.build),
      [weak, { ...build, guideRevision }, build],
    );
    for (const r of group) assert.deepEqual(r.state, last.files[key].trace.state);
    if (live) assert.equal(group[2].image, live.files[key].png);
    const [failed, original, accepted] = group.map(range);
    const baseline = at(first.gate, key).b;
    assert(!passes(failed, baseline) && passes(failed, at(last.gate, key).b));
    assert(passes(original, baseline) && passes(accepted, baseline));
    assert.deepEqual(at(gate, key).b, { range: accepted.range, clipped: accepted.clipped });
    assert(accepted.bright > original.bright && original.bright > failed.bright);
    assert.equal(accepted.dark, failed.dark);
    console.log(key, 'crest', failed, original, accepted);
  }
}
const result = run ? collect() : packed(path);
verify(result);
if (run && !option) save(path, result);
