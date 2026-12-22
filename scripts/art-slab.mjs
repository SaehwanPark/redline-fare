import assert from 'node:assert/strict';
import { contactSheet, frame as decode } from './art-sheets.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { packed, save } from './art-water-strikes.mjs';
import { read, file, backends } from './art-camera-views.mjs';
import { Matrix4, Vector3, PerspectiveCamera } from 'three';

const wear = packed('docs/metrics/1.35.0-track-wear.json.gz').find((row) => row.id === 'north');
const road = 'public/circuits/north.json';
assert.equal(wear.pack, file(road));
const { points } = read(road);
const width = 1280,
  height = 720;
function mark(i, side, lateral) {
  const a = points[i - 1],
    b = points[i + 1];
  const [s, x, y, z, , , bank, , , slab] = points[i];
  assert(slab === 1 && s > 12024 && s < 12060);
  const [middle, half] = wear.profile[i];
  const u = middle + side * (half + lateral);
  const m = u / Math.hypot(b[1] - a[1], b[3] - a[3]);
  return new Vector3(x + (a[3] - b[3]) * m, y + bank * u, z + (b[1] - a[1]) * m);
}
function samples(view) {
  const [fov, ...matrix] = view;
  const cam = new PerspectiveCamera(fov, width / height, 0.1, 1200);
  cam.matrixWorldInverse.copy(new Matrix4().fromArray(matrix)).invert();
  const markers = [];
  // 6 to 32 m ahead, 10 cm station spacing. Sample the centre
  // and the edges of each tread and an equal width strip 0.85 m outside.
  for (const side of [-1, 1])
    for (let i = 3750; i < 3758; i++)
      for (let j = 0; j < 32; j++)
        for (const tread of [-0.08, 0, 0.08]) {
          const pair = [0, 0.85].map((offset) => {
            const v = mark(i, side, offset + tread).lerp(mark(i + 1, side, offset + tread), j / 32);
            v.project(cam);
            const x = Math.floor(((v.x + 1) * width) / 2),
              y = Math.floor(((1 - v.y) * height) / 2);
            assert(x >= 0 && x < width && y >= 0 && y < height && v.z < 1 && v.z > 0);
            return y * width + x;
          });
          markers.push(pair);
        }
  return markers;
}
function measure(root, backend) {
  const base = join(root, 'S4-' + backend);
  const { build, state } = read(base + '.trace.json');
  const marks = samples(state.camera);
  const frame = decode(base + '.png', 'null');
  assert.equal(frame.length, 3 * width * height);
  return {
    build,
    state,
    image: file(base + '.png'),
    patches: marks.map((pair) => pair.map((p) => [p, ...frame.subarray(3 * p, 3 * p + 3)])),
  };
}
const light = ([, r, g, b]) => (54 * r + 183 * g + 19 * b) / 256;

const directory = 'docs/images/art/1.35.0';
const archive = 'docs/metrics/1.35.0-bank.json.gz';
const prior = packed('docs/metrics/1.34.0-art.json.gz');
const result = packed('docs/metrics/1.35.0-art.json.gz');
const middle = {
  revision: 'ada2969b6272d235b52c6fc7051792eb9b20cbbf',
  version: '1.35.0',
  zip: '0c40c33e36ca402fb5528a43dad7910c4b680487ac42d2b3695451277e0ee8cb',
};
function coverage(data) {
  const marks = samples(data.state.camera);
  assert.equal(marks.length, 1536);
  assert.equal(data.patches.length, marks.length);
  for (const [i, row] of data.patches.entries()) {
    assert.deepEqual(
      row.map((p) => p[0]),
      marks[i],
    );
    assert(
      row.every(
        (p) => p.length === 4 && p.slice(1).every((v) => Number.isInteger(v) && v >= 0 && v < 256),
      ),
    );
  }
  return [data.patches.slice(0, 768), data.patches.slice(768)].map((group) => {
    const contrast = group.map(([mark, outer]) => light(outer) - light(mark)).sort((a, b) => a - b);
    return {
      median: (contrast[383] + contrast[384]) / 2,
      resolved: contrast.filter((v) => v >= 8).length,
    };
  });
}
const dir = process.argv.slice(2);
assert(dir.length === 3 || !dir.length);
function collect() {
  mkdirSync(directory, { recursive: true });
  return backends.map((gpu) => {
    const fileName = 'bank-' + gpu + '.jpg';
    contactSheet(
      directory,
      fileName,
      dir.map((d) => join(d, 'S4-' + gpu + '.png')),
      1,
      770,
      264,
      'crop=770:264:212:282',
    );
    return { gpu, sheet: file(directory, fileName), views: dir.map((d) => measure(d, gpu)) };
  });
}
const results = dir.length ? collect() : packed(archive);
assert.deepEqual(
  results.map((r) => r.gpu),
  backends,
);
for (const { gpu, sheet, views } of results) {
  const id = 'S4-' + gpu;
  assert.equal(sheet, file(directory, 'bank-' + gpu + '.jpg'));
  assert.deepEqual(
    views.map((r) => r.build),
    [prior.build, middle, result.build],
  );
  for (const v of views) assert.deepEqual(v.state, prior.files[id].trace.state);
  assert.equal(views[0].image, prior.files[id].png);
  assert.equal(views[2].image, result.files[id].png);
  const [old, low, now] = views.map(coverage);
  console.log(gpu, old, low, now);
  // In the banked section, both measured tyre paths should be
  // darker than the adjacent clean slab, including under the guide.
  for (const i of [0, 1]) {
    assert(now[i].median >= 16 && now[i].median > Math.max(old[i].median, low[i].median));
    assert(now[i].resolved >= 576 && now[i].resolved > Math.max(old[i].resolved, low[i].resolved));
  }
}
if (dir.length) save(archive, results);
