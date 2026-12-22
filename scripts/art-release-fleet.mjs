// Preserve the 1.27 silhouette and tyre checks while measuring the 1.30
// ghost material at the original and current camera positions.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file, read } from './art-camera-views.mjs';
import { contactSheet } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';

const [version, dir] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const target = join('docs/images/art', version);
const archive = 'docs/metrics/' + version + '-release-fleet.json.gz';
const { photos, events } = packed('docs/metrics/1.27.0-vehicles.json.gz');
const light = packed('docs/metrics/1.30.0-art.json.gz').build;
const wheels = packed('docs/metrics/1.27.0-wheel-stress.json.gz');
const reference = 'b086436e2ea29a263c858c8a7395071c5d54b72e';
const runs = ['previous', 'fixed', 'live'];
const charts = ['rear', 'hood'];
function collect() {
  const root = join(dir, 'vehicle');
  const { build } = read(dir, 'broad-webgpu.trace.json');
  const pictures = photos.map(({ name }) =>
    runs.map((folder) => {
      const record = read(root, folder, name + '.json');
      assert.equal(record.sha256, file(root, folder, name + '.png'));
      return record;
    }),
  );
  const mounts = events.map(({ key }) => ({
    data: read(root, 'mounts', key + '.json'),
    image: file(root, 'mounts', key + '.png'),
  }));
  mkdirSync(target, { recursive: true });
  const sheets = charts.map((id, i) => {
    const sources = photos
      .filter((p) => p.name.endsWith('webgpu') && p.state.hood === Boolean(i))
      .map((p) => join(root, 'live', p.name + '.png'));
    assert.equal(sources.length, 16);
    const name = 'fleet-' + id + '.jpg';
    if (i)
      contactSheet(
        target,
        name,
        sources,
        4,
        400,
        140,
        'crop=840:294:220:426,scale=400:140:flags=lanczos',
      );
    else contactSheet(target, name, sources, 4, 320, 308, 'crop=320:308:480:400');
    return file(target, name);
  });
  return {
    build,
    pictures,
    mounts,
    sheets,
    stress: packed(join(root, 'wheel-stress.json.gz')),
    eventsDigest: file(root, 'wheel-events.json.gz'),
  };
}

const { build, pictures, mounts, sheets, stress, eventsDigest } = dir ? collect() : packed(archive);
assert.equal(build.version, version);
if (!dir) assert.deepEqual(build, packed('docs/metrics/' + version + '-art.json.gz').build);
assert.equal(eventsDigest, file('docs/metrics/1.27.0-wheel-events.json.gz'));
assert.equal(stress.revision, build.revision);
assert.equal(stress.runs.length, 144);
assert.deepEqual(stress, { ...wheels, revision: build.revision });
assert.equal(mounts.length, 24);
for (const [i, { data, image }] of mounts.entries()) {
  const { stats, ...state } = data;
  const old = events[i].pair[1];
  assert.deepEqual({ ...state, stats: old.stats }, old);
  assert.equal(stats.backendName, old.stats.backendName);
  assert(stats.drawCalls > 0 && stats.drawCalls <= 100 && stats.drsScale === 1);
  assert.match(image, /^[a-f0-9]{64}$/);
}
assert.deepEqual(
  sheets,
  charts.map((id) => file(target, 'fleet-' + id + '.jpg')),
);
assert.equal(pictures.length, 64);
let nights = 0,
  minimum = 1,
  retained = 1;
for (const [i, group] of pictures.entries()) {
  const original = photos[i];
  const { ghost, ...state } = original.state;
  const tint = ghost ? { ...ghost, opacity: 0.49 } : null;
  assert.equal(group.length, 3);
  const [previous, fixed, live] = group;
  assert.deepEqual(live.state, previous.state);
  assert.deepEqual(fixed.state, { ...state, ghost: tint });
  assert.deepEqual(live.state, { ...state, ghost: tint, camera: previous.state.camera });
  for (const row of group) {
    const { name, result, blend } = row;
    assert.equal(name, original.name);
    assert.equal(row.revision, row === previous ? light.revision : build.revision);
    assert.equal(row.cameraRevision, row === fixed ? reference : undefined);
    assert.deepEqual(row.start, original.start);
    for (const key of ['tick', 's', 'speed', 'lap', 'backend', 'ghost', 'scale'])
      assert.equal(result[key], original.current[key]);
    assert(result.calls > 0 && result.calls <= 100 && row.state.vehicle.totalCollisions === 0);
    if (!ghost) {
      assert.equal(blend, null);
      continue;
    }
    assert.equal(ghost.opacity, 0.44);
    assert(ghost.transparent && !ghost.depthWrite);
    assert.equal(blend.changed, 0);
    assert(blend.visible > 0 && blend.translucent <= blend.visible);
    assert(blend.translucent >= 0.9 * blend.visible, name + ' opaque');
  }
  if (ghost) {
    nights++;
    minimum = Math.min(minimum, live.blend.translucent / live.blend.visible);
    retained = Math.min(retained, live.blend.translucent / previous.blend.translucent);
    assert(retained >= 0.9, live.name + ' lost ghost');
  }
}
assert.equal(nights, 32);
console.log(
  version,
  '144 tyre runs, 24 mounts, 64 sets of three captures, 32 night ghosts',
  minimum,
  retained,
);
if (dir) save(archive, { build, pictures, mounts, sheets, stress, eventsDigest });
