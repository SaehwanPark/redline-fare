import { riverTransition } from './river-transition.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import assert from 'node:assert/strict';

const [before, after, ...options] = process.argv.slice(2);
assert(before && after, 'Pass two capture directories');
const scenes = ['broad', 'merge', 'parkway', 'old-city', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
const rows = [];
const moving = options.includes('--camera');
const identical = options.includes('--repeat');
const migration = options.includes('--rail-rebase');
const river = options.includes('--waterfront');
assert(!migration || (!identical && !moving));
assert(!river || (!migration && !identical && !moving));
const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
function frame(dir, name) {
  const base = join(dir, name);
  const { build, state } = load(base + '.trace.json');
  const { result } = load(base + '.json');
  const input = gunzipSync(readFileSync(base + '.f64.gz'));
  assert.equal(createHash('sha256').update(input).digest('hex'), state.input);
  assert.equal(input.length, state.vehicle.tick * 72);
  assert.equal(result.tick, state.vehicle.tick);
  assert.equal(result.backend, state.scenario.backend);
  assert.equal(result.scale, 1);
  assert(result.calls > 0 && (result.peakCalls ?? result.calls) <= 100 && result.triangles > 0);
  const pixels = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', base + '.png', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
    { maxBuffer: 4000000 },
  );
  assert.equal(pixels.length, 1280 * 720 * 3);
  return { build, state, result, pixels };
}
function match(a, b) {
  const { camera, ...rest } = a;
  const { camera: other, ...candidate } = b;
  if (migration) {
    assert.equal(rest.physics, 2);
    assert.equal(candidate.physics, 3);
    assert.deepEqual({ ...rest, physics: 3 }, candidate);
  } else assert.deepEqual(rest, candidate);
  if (!moving) assert.deepEqual(camera, other);
}
for (const backend of ['webgpu', 'webgl2'])
  for (const scene of scenes) {
    const name = scene + '-' + backend;
    const a = frame(before, name),
      b = frame(after, name);
    assert.equal(a.state.scenario.view?.id ?? a.state.scenario.id, scene);
    assert(a.result.backend.toLowerCase().endsWith(backend));
    if (migration) {
      assert.equal(a.build.version, '1.27.0');
      assert.equal(b.build.version, '1.27.1');
    }
    const expected = river ? riverTransition(a, b) : a.state;
    match(expected, b.state);
    if (river) {
      const vehicle = { ...b.state.vehicle, tick: b.state.vehicle.tick + 1 };
      assert.throws(() => match(expected, { ...b.state, vehicle }));
    }
    if (identical) assert.deepEqual(a.build, b.build);
    const altered = { ...a.state, scenario: { ...a.state.scenario } };
    altered.scenario.seed++;
    assert.throws(() => match(a.state, altered));
    if (!moving) assert.throws(() => match(a.state, { ...a.state, camera: [] }));
    let changed = 0,
      peak = 0,
      total = 0;
    for (let i = 0; i < a.pixels.length; i += 3) {
      let delta = 0;
      for (let j = i; j < i + 3; j++) {
        const d = Math.abs(a.pixels[j] - b.pixels[j]);
        total += d;
        delta = Math.max(delta, d);
      }
      if (delta > 0) changed++;
      peak = Math.max(peak, delta);
    }
    const mae = total / a.pixels.length;
    if (identical || migration) assert(peak <= 1 && changed <= 128, name + ' exceeds repeat drift');
    const row = {
      name,
      tick: b.result.tick,
      changed,
      peak,
      mae,
      calls: b.result.calls,
      triangles: b.result.triangles,
      input: b.state.input,
      trajectory: b.state.trajectory,
      cameraEqual: JSON.stringify(a.state.camera) === JSON.stringify(b.state.camera),
    };
    rows.push(row);
    console.log(name, row.tick, changed, peak, mae.toFixed(4), row.calls);
  }
const images = rows.map(({ name, tick, changed, mae }) => {
  const pair = [before, after].map((dir) => {
    const src = relative(after, join(dir, name + '.png'))
      .split('/')
      .map(encodeURIComponent)
      .join('/');
    return '<a href="' + src + '"><img width="480" src="' + src + '"></a>';
  });
  return (
    '<section><h2>' +
    name +
    ' · ' +
    tick +
    ' ticks · ' +
    changed +
    ' px · MAE ' +
    mae.toFixed(4) +
    '</h2>' +
    pair.join('') +
    '</section>'
  );
});
writeFileSync(join(after, 'comparison.json'), JSON.stringify(rows, null, 2) + '\n');
writeFileSync(
  join(after, 'index.html'),
  `<!doctype html><meta charset=utf-8><title>Drive, Let's Drive!</title>
<style>body{margin:auto;max-width:980px;background:#101822;color:#efefef;font:14px system-ui}h2{font-size:15px}img{margin-right:8px}section{white-space:nowrap}a{display:inline-block;overflow:hidden}img:hover{transform:scale(2.667)}</style>
<h1>Drive, Let's Drive! · 기준 / 후보</h1>마우스로 두 화면의 같은 위치를 확대합니다. 클릭하면 원본을 엽니다.
${images.join('')}
<script>for(const s of document.querySelectorAll('section')){s.onmousemove=e=>{if(e.target.tagName!=='IMG')return; const r=e.target.parentNode.getBoundingClientRect();for(const img of s.querySelectorAll('img')){img.style.transformOrigin=(e.clientX-r.left)+'px '+(e.clientY-r.top)+'px';img.style.transform='scale(2.667)'}};s.onmouseleave=()=>{for(const img of s.querySelectorAll('img'))img.style.transform=''}}</script>`,
);
