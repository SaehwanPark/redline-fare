// f is the zero-based frame index. Each exposure follows exactly two
// fixed physics ticks, including the first visible impact response.
import assert from 'node:assert/strict';
import { checkResponses } from './art-curb-rides.mjs';
import { sha } from './art-camera-views.mjs';

export const timing = {
  merge: [126, 780, 1342],
  'old-city': [14, 720, 410],
  S2: [11904, 720, 12624],
  S3: [90996, 720, 92196],
  S4: [57251, 720, 57971],
  S6: [25528, 720, 26248],
  rail: [240, 720, 1158],
};

export function crest(values) {
  const peak = Math.max(...values);
  assert(Number.isFinite(peak));
  return [values.indexOf(peak), peak];
}
const diff = (a, b) => a.map((v, i) => v - b[i]);
const distance = (a, b) => Math.hypot(...diff(a, b));
function turn(a, b) {
  const dot = a.reduce((s, v, i) => s + v * b[i], 0);
  return (360 / Math.PI) * Math.acos(Math.min(1, Math.abs(dot)));
}
function vector(a, n) {
  assert.equal(a.length, n);
  assert(a.every(Number.isFinite));
}
export function checkExposure(r, id, api, ref) {
  const [from, frames, at] = timing[id];
  assert.equal(r.id, id);
  assert.equal(r.backend, api);
  assert.equal(r.build, ref.manifest.zip);
  assert.deepEqual(r.viewport, { width: 1280, height: 720 });
  assert.deepEqual(
    [r.from, r.frames, r.at, r.last, r.index],
    [from, frames, at, from + 2 * (frames - 1), (at - from) / 2],
  );
  assert.equal(r.rows.length, frames);
  assert.equal(r.chrome, ref.rows[(id === 'rail' ? 'S1' : id) + '-' + api].trace.state.chrome);
  checkResponses(ref.manifest.files, r.receipt);
  assert.deepEqual(r.errors, []);
  for (const v of [r.input, r.trajectory]) assert.match(v, /^[a-f0-9]{64}$/);
}

// Renderer counters and the geometry of the ground shadow can differ
// while comparing two otherwise identical runs.
export function motionHash(rows) {
  return sha(
    JSON.stringify(rows, (key, x) =>
      ['backend', 'calls', 'triangles', 'shadow', 'sun'].includes(key) ? undefined : x,
    ),
  );
}

export function inspectFrames(take, original) {
  const { id, rows, from, backend } = take;
  let air = 0;
  const gaps = [],
    patches = [],
    sun = [],
    travel = [],
    rotation = [],
    zoom = [],
    height = [],
    wheels = [],
    delta = [];
  for (const [i, r] of rows.entries()) {
    const prev = rows[i - 1] ?? r;
    assert.equal(r.tick, from + i * 2);
    assert.equal(r.backend, backend === 'webgpu' ? 'WebGPU' : 'WebGPU→WebGL2');
    assert(Number.isInteger(r.calls) && r.calls > 0 && r.calls <= 100);
    assert(Number.isInteger(r.triangles) && r.triangles > 0);
    assert.equal(r.scale, 1);
    for (const v of [r.position, r.camera, r.shadow]) vector(v, 3);
    for (const q of [r.body, r.q]) {
      vector(q, 4);
      assert(Math.abs(Math.hypot(...q) - 1) < 1e-6);
    }
    assert(r.fov >= 50 && r.fov <= 75);
    assert(r.speed >= 0 && Number.isFinite(r.speed));
    assert.equal(r.cast, true);
    assert.equal(r.texel, original ? 0.09375 : 0.046875);
    vector(r.sun, 2);
    sun.push(Math.max(...r.sun.map((x) => Math.abs(x - Math.round(x)))));
    assert.equal(r.shadow[0], r.position[0]);
    assert.equal(r.shadow[2], r.position[2]);
    const offset = (v) => v.shadow[1] - v.position[1];
    height.push(1000 * Math.abs(offset(r) - offset(prev)));
    assert.equal(r.wheels.length, 4);
    assert.equal(r.patches, original ? null : 4);
    let gap = 0,
      shade = 0,
      motion = 0;
    for (const [j, w] of r.wheels.entries()) {
      vector(w.p, 3);
      vector(w.uv, 2);
      assert(w.uv[0] >= 0 && w.uv[0] < 1280 && w.uv[1] >= 0 && w.uv[1] < 720);
      motion = Math.max(motion, distance(w.uv, prev.wheels[j].uv));
      if (!w.ground) {
        assert.equal(w.gap, null);
        air++;
      } else {
        assert(Number.isFinite(w.gap));
        gap = Math.max(gap, 1000 * Math.abs(w.gap));
      }
      if (original) assert.equal(w.shade, null);
      else {
        assert(Number.isFinite(w.shade) && w.shade >= 0);
        shade = Math.max(shade, w.shade * 1000);
      }
    }
    gaps.push(gap);
    patches.push(shade);
    wheels.push(motion);
    travel.push(distance(r.camera, prev.camera));
    rotation.push(turn(r.q, prev.q));
    zoom.push(Math.abs(r.fov - prev.fov));
    delta.push(
      i < 2 ? 0 : distance(diff(r.camera, prev.camera), diff(prev.camera, rows[i - 2].camera)),
    );
  }
  const result = {
    air,
    gap: crest(gaps),
    patch: crest(patches),
    sun: crest(sun),
    rise: crest(height),
    wheelPx: crest(wheels),
    camera: crest(travel),
    turn: crest(rotation),
    zoom: crest(zoom),
    acceleration: crest(delta),
    calls: crest(rows.map((r) => r.calls)),
  };
  assert.equal(air, original && id === 'old-city' ? 21 : 0);
  if (!original) {
    assert(result.gap[1] <= 2 && result.patch[1] <= 2, 'Wheel or shadow left the contact plane');
    assert(result.sun[1] < 1e-6, 'Shadow map is no longer texel-aligned');
    assert(result.rise[1] < 10, 'Road shadow step over 1 cm');
    assert(result.turn[1] < 1 && result.zoom[1] < 0.1, 'Abrupt view change');
    assert(result.camera[1] < 1 && result.acceleration[1] < 0.1);
    assert(result.wheelPx[1] < 3, 'Projected wheel jumped');
  }
  if (id === 'old-city') {
    assert.equal(
      rows.findIndex((r) => r.phase === 'pickup_stop'),
      322,
    );
    assert.equal(
      rows.findIndex((r) => r.phase === 'to_dropoff'),
      original ? 358 : 416,
    );
    if (!original) {
      assert.equal(rows[322].passenger, true);
      assert.equal(rows[416].passenger, false);
    }
  }
  return result;
}
