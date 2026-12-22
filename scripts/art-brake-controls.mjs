import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { riverTransition } from './river-transition.mjs';

const archive = 'docs/metrics/1.33.0-art-controls.json.gz';
const versions = ['1.26.0', '1.28.0', '1.30.0', '1.32.0'];
const frames = { merge: 669, parkway: 307 };
const names = Object.keys(frames).flatMap((scene) =>
  ['webgpu', 'webgl2'].map((b) => scene + '-' + b),
);
const packed = (path) => JSON.parse(gunzipSync(readFileSync(path)));
const sha = (b) => createHash('sha256').update(b).digest('hex');
function collect(folder, key) {
  const prefix = join(folder, key);
  const load = (suffix) => JSON.parse(readFileSync(prefix + suffix + '.json', 'utf8'));
  return {
    trace: load('.trace'),
    result: load('').result,
    sight: load('.sight'),
    png: sha(readFileSync(prefix + '.png')),
    tape: readFileSync(prefix + '.f64.gz').toString('base64'),
  };
}

// Two scenes used the 0.6 s curb snap as a launch. Render both sides from
// rest at that curb so the visual comparison has identical inputs, traffic,
// clock and trajectory. The original pickups keep their own separate tapes.
function verify(data) {
  assert.deepEqual(Object.keys(data.files), versions);
  for (const version of versions) {
    const published = packed('docs/metrics/' + version + '-art.json.gz');
    const files = data.files[version];
    assert.deepEqual(Object.keys(files), names);
    for (const key of names) {
      const {
        trace: { build, state: s },
        result,
        sight,
        tape,
        png,
      } = files[key];
      const old = published.files[key].trace;
      const v = s.scenario.view,
        a = old.state.scenario.view;
      assert.equal(build.version, version);
      assert.equal(build.zip, published.build.zip);
      assert.match(build.revision, /^[0-9a-f]{40}$/);
      assert.equal(a.approach, 22);
      assert.equal(old.state.scenario.phase, 'to_dropoff');
      assert.deepEqual(v, {
        ...a,
        origin: a.pickup,
        pickup: a.drop,
        drop: a.pickup,
        approach: 0,
        frame: frames[a.id],
        x: v.x,
        z: v.z,
      });
      assert.equal(s.scenario.seed, 20261219);
      assert.equal(s.scenario.phase, 'to_pickup');
      assert.equal(s.vehicle.tick, 2 * v.frame + 4);
      assert.equal(result.tick, s.vehicle.tick);
      assert.equal(result.backend, s.scenario.backend);
      assert.equal(result.scale, 1);
      assert(result.calls > 0 && result.calls <= 100 && sight.length > 0);
      assert.match(png, /^[0-9a-f]{64}$/);
      const bytes = gunzipSync(Buffer.from(tape, 'base64'));
      assert.equal(bytes.length, result.tick * 72);
      assert.equal(sha(bytes), s.input);
      const p = s.vehicle.position,
        q = old.state.vehicle.position;
      assert(Math.hypot(p.x - v.x, p.z - v.z) < 0.0001);
      assert(Math.hypot(p.x - q.x, p.z - q.z) < (v.id === 'merge' ? 0.004 : 0.115));
      const start = data.files['1.26.0'][key].trace.state;
      if (version === '1.32.0') {
        assert.deepEqual(s, riverTransition(data.files['1.30.0'][key].trace, files[key].trace));
      } else {
        assert.deepEqual(s, { ...start, physics: version === '1.26.0' ? 2 : 3, camera: s.camera });
      }
      const raw = gunzipSync(Buffer.from(data.launch[key], 'base64'));
      assert.equal(sha(raw), old.state.input);
      assert.equal(raw.length, old.state.vehicle.tick * 72);
    }
  }
  return data;
}

export function brakeControls() {
  return verify(packed(archive));
}

if (import.meta.main) {
  const [original, ...folders] = process.argv.slice(2);
  if (original) {
    assert.equal(folders.length, versions.length);
    const byKey = (fn) => Object.fromEntries(names.map((k) => [k, fn(k)]));
    const data = verify({
      launch: byKey((k) => readFileSync(join(original, k + '.f64.gz')).toString('base64')),
      files: Object.fromEntries(versions.map((v, i) => [v, byKey((k) => collect(folders[i], k))])),
    });
    writeFileSync(archive, gzipSync(JSON.stringify(data)));
  }
  const { files } = brakeControls();
  for (const k of names) {
    const s = files['1.32.0'][k].trace.state;
    console.log(k, s.vehicle.tick, s.input, s.trajectory);
  }
}
