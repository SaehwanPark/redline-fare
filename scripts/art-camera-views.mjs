import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

export const backends = ['webgpu', 'webgl2'];
const scenes = ['broad', 'merge', 'parkway', 'old-city', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'];
export const read = (...paths) => JSON.parse(readFileSync(join(...paths), 'utf8'));
export const sha = (data) => createHash('sha256').update(data).digest('hex');
export const file = (...paths) => sha(readFileSync(join(...paths)));

// Share one physics signature across chase, hood and reduced-motion views.
export function cameraState(snapshot) {
  const {
    camera,
    reducedMotion,
    scenario: { viewMode, ...scenario },
    ...state
  } = snapshot;
  return {
    camera,
    reducedMotion,
    scenario,
    viewMode,
    state,
    signature: sha(JSON.stringify({ scenario, ...state })),
  };
}

export function views(dir, hood = false, selected = hood ? scenes.slice(4) : scenes) {
  const results = {};
  let build;
  for (const backend of backends) {
    for (const id of selected) {
      const key = id + '-' + backend;
      const trace = read(dir, key + '.trace.json');
      build ??= trace.build;
      assert.deepEqual(trace.build, build);
      const { camera, reducedMotion, scenario, viewMode, state, signature } = cameraState(
        trace.state,
      );
      assert.equal(viewMode, hood ? 'hood' : undefined);
      assert.equal(scenario.scale, 1);
      assert(scenario.backend.toLowerCase().endsWith(backend));
      assert.equal(state.input, sha(gunzipSync(readFileSync(join(dir, key + '.f64.gz')))));
      const { result } = read(dir, key + '.json');
      assert.equal(state.vehicle.tick, result.tick);
      assert.equal(state.vehicle.totalCollisions, 0);
      assert(result.calls > 0 && result.calls <= 100);
      const frames = read(dir, key + '.sight.json').map(({ tick, speed, fov, eye, targets }) => ({
        tick,
        speed,
        fov,
        eye,
        targets: targets.map(({ name, distance, covered, outside, blocked, offscreen }) => {
          assert(Number.isInteger(blocked) && Number.isInteger(offscreen));
          return [name, distance, covered, outside, blocked, offscreen];
        }),
      }));
      results[key] = {
        signature,
        input: state.input,
        trajectory: state.trajectory,
        chrome: state.chrome,
        camera,
        reducedMotion,
        image: file(dir, key + '.png'),
        frames,
      };
    }
  }
  return { build, results };
}

const count = (mask) => mask.toString(2).replaceAll('0', '').length;
function visible(reference, current, key, reduce) {
  assert.equal(reference.signature, current.signature, key + ' state or environment');
  assert.equal(current.reducedMotion, reduce);
  assert.equal(reference.frames.length, current.frames.length);
  let hidden = 0,
    gained = 0,
    box = 0,
    total = 0;
  const onset = {};
  for (const [i, f] of current.frames.entries()) {
    const a = reference.frames[i];
    assert.equal(f.tick, a.tick);
    assert.equal(f.speed, a.speed);
    assert.equal(f.targets.length, a.targets.length);
    if (reduce) assert.equal(f.fov, 64);
    for (const [j, [name, d, covered, outside, blocked, offscreen]] of f.targets.entries()) {
      const [target, metres, body, off, mesh, crop] = a.targets[j];
      assert.equal(target, name);
      assert.equal(d, metres);
      const label = key + ' ' + f.tick + ' ' + name;
      assert(covered <= body && covered + outside <= body + off, label + ' box');
      // Keep every sample that was clear in the first run. Counts alone
      // would miss an obstruction trading places with another sample.
      const lost = blocked | offscreen,
        old = mesh | crop;
      assert.equal(lost & ~old, 0, label + ' geometry');
      assert.equal(count(offscreen), outside);
      assert.equal(blocked & offscreen, 0);
      total += 15;
      hidden += count(lost);
      gained += count(old & ~lost);
      box += body - covered;
      const type = name.startsWith('line-') ? 'line' : name;
      if (!lost) onset[type] ??= { tick: f.tick, distance: d };
    }
  }
  return { hidden, gained, total, box, onset };
}

export function checkViews(name, base, sample, reduce = false) {
  assert.deepEqual(Object.keys(sample.results), Object.keys(base.results));
  const totals = [];
  for (const backend of backends) {
    let total = 0,
      hidden = 0,
      gained = 0,
      box = 0;
    for (const [key, value] of Object.entries(sample.results)) {
      if (!key.endsWith(backend)) continue;
      const r = visible(base.results[key], value, key, reduce);
      total += r.total;
      hidden += r.hidden;
      gained += r.gained;
      box += r.box;
    }
    assert(total > 0);
    totals.push({ total, hidden, gained, box });
  }
  assert.deepEqual(totals[0], totals[1]);
  console.log(name, totals[0]);
}
