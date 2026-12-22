import assert from 'node:assert/strict';
import { join } from 'node:path';
import { backends, file, read } from './art-camera-views.mjs';
import { captureRamp, rampGallery, tests } from './art-ramp-images.mjs';
import { checkResponses } from './art-curb-rides.mjs';
import { clearances } from './art-ramp-geometry.mjs';
import { decode } from './art-skyline-mask.mjs';
import { packed, save } from './art-water-strikes.mjs';

const [version, ...dirs] = process.argv.slice(2);
const preflight = dirs.at(-1) === '--preflight';
if (preflight) dirs.pop();
assert(version && (dirs.length === 3 || (!preflight && !dirs.length)));
const album = preflight ? join(dirs[2], 'inspection') : 'docs/images/art/' + version;
const archive = 'docs/metrics/' + version + '-ramp.json.gz';
const input = '2244ddd00c764cdc5e8bfd40990e5f59f87dcaf530291ef66e7fc01e63c79dd9';
const trajectory = 'd04cbafcfab4449c8d7e7896421bc0567c8e36f9e5e4e6515fb1268c38111db0';
const build = ({ version, revision, zip }) => ({ version, revision, zip });

function verifySearch({ build: site, input: hash, rows }, current) {
  assert.deepEqual(site, build(current.manifest));
  assert.equal(hash, input);
  assert.equal(rows.length, 256);
  for (const [i, { seed, original, ramp }] of rows.entries()) {
    assert.equal(seed, i + 20261219);
    assert.equal(original, null);
    if (ramp) {
      const { id, lateral: u, forward: d, metres } = ramp;
      assert(Number.isInteger(id) && id >= 0 && id < 48);
      assert(metres < 30 && d >= 1 && Math.abs(u) <= (d + 6) * 0.85);
      assert.equal(metres, Math.hypot(u, d));
    }
  }
  assert.equal(rows.filter((r) => r.ramp).length, 178);
  assert.equal(rows[0].ramp.id, 32);
}

function inspect(v, ref, id, tick, classic, api) {
  assert.equal(v.tick, tick);
  assert.equal(v.impacts, 0);
  assert.equal(v.scale, 1);
  assert(v.calls > 0 && v.calls <= 100);
  assert.equal(v.backend, api === 'webgpu' ? 'WebGPU' : 'WebGPU→WebGL2');
  assert.equal(v.other.id, id);
  assert.deepEqual(v.other, ref.other);
  assert.deepEqual(v.player, ref.player);
  assert.equal(v.brakes, v.other.braking * (classic ? 2 : 3));
  assert(v.instances >= v.brakes + (classic ? 4 : 7));
  const result = clearances(v);
  assert(result.nominal > 0 && result.minimum > 0);
  assert(result.playerRail > 1 && result.otherRail > 1);
  return result;
}

const area = (view) => decode(view.masks.body).count;
function lamps(view) {
  return decode(view.masks.lamps).count;
}
function checkMasks(v, base, before) {
  const { body, again, overlay } = v.masks;
  const pixels = decode(body).count;
  assert(pixels >= 1000);
  if (v.mode === 'fixed') assert(pixels >= 0.95 * area(base));
  if (before) assert(pixels >= 0.95 * area(before));
  const lit = v.tick === 1060 || v.tick === 1080;
  if (lit) {
    assert.equal(v.other.braking, 1);
    assert(lamps(v) > 300);
    if (before) assert(lamps(v) >= lamps(before));
  } else assert.equal(lamps(v), 0);
  assert.equal(decode(again).count, 0);
  assert(again.peak <= 1);
  if (v.mode === 'live') {
    assert.equal(decode(overlay).count, 0);
    assert(overlay.peak <= 2);
  } else assert.equal(overlay, undefined);
}

function checkRun({ manifest, views }, groups, g) {
  const classic = g === 0;
  const expected = ['1.26.0', '1.37.0', version][g];
  assert.equal(manifest.version, expected);
  if (!preflight) {
    const shipped = packed('docs/metrics/' + expected + '-art.json.gz').build;
    assert.equal(manifest.zip, shipped.zip);
    if (!classic) assert.deepEqual(build(manifest), shipped);
  }
  assert.equal(views.length, tests.length * 2);
  let peak = 0;
  const gaps = [];
  for (const [i, v] of views.entries()) {
    const { seed, id, api, chrome, rows, clearance } = v;
    const base = groups[0].views[i],
      prior = groups[1].views[i],
      other = views[i ^ 1];
    const [s, car, ticks] = tests[Math.floor(i / 2)];
    assert.deepEqual([seed, id, api], [s, car, backends[i % 2]]);
    assert.equal(chrome, groups[0].views[0].chrome);
    assert.deepEqual(v.build, build(manifest));
    assert.equal(v.input, input);
    assert.equal(v.trajectory, trajectory);
    assert.equal(v.phase, 'to_pickup');
    assert.deepEqual(v.traffic, base.traffic);
    assert.deepEqual(v.traffic, other.traffic);
    checkResponses(manifest.files, v.responses);
    assert.deepEqual(
      rows.map((r) => r.tick),
      ticks,
    );
    for (const [j, r] of rows.entries()) {
      const ref = base.rows[j].layers[0],
        live = r.layers[0];
      assert.deepEqual(
        r.layers.map((l) => l.mode),
        classic ? ['live'] : ['live', 'fixed'],
      );
      for (const [k, l] of r.layers.entries()) {
        inspect(l, ref, id, r.tick, classic, api);
        assert.deepEqual(l.geometry, live.geometry);
        assert.deepEqual(l.geometry, other.rows[j].layers[k].geometry);
        const prev = prior.rows[j].layers[k];
        if (!classic) assert.deepEqual(l.camera, prev.camera);
        const camera = k ? ref.camera : live.camera;
        assert.equal(l.projection.length, 17);
        assert(l.projection.every((x, m) => Math.abs(x - camera[m]) < 1e-10));
        checkMasks(l, ref, g === 2 ? prev : null);
        peak = Math.max(peak, l.calls);
      }
    }
    assert.equal(clearance.length, id === 1 ? 81 : 0);
    for (const [j, sample] of clearance.entries()) {
      const gap = inspect(sample, base.clearance[j], id, 1000 + j * 2, classic, api);
      assert.deepEqual(sample.geometry, other.clearance[j].geometry);
      if (!classic) {
        const prev = clearances(prior.clearance[j]);
        assert(gap.plan > 0);
        for (const key of ['minimum', 'otherRail', 'playerRail'])
          assert(gap[key] + 1e-6 >= prev[key]);
      }
      gaps.push(gap);
    }
  }
  const near = views[4].rows.slice(-2).map((r) => lamps(r.layers[0]));
  const minima = Object.fromEntries(
    Object.keys(gaps[0]).map((k) => [k, Math.min(...gaps.map((g) => g[k]))]),
  );
  console.log(expected, peak, near, minima);
}

const data = dirs.length
  ? {
      groups: dirs.map(captureRamp),
      search: read(dirs[2], 'ramp-search.json'),
      gallery: rampGallery(album, dirs),
    }
  : packed(archive);
assert.equal(data.groups.length, 3);
verifySearch(data.search, data.groups[2]);
data.groups.forEach((group, i) => checkRun(group, data.groups, i));
assert.equal(Object.keys(data.gallery).length, 6);
for (const [name, hash] of Object.entries(data.gallery)) assert.equal(file(album, name), hash);
if (dirs.length && !preflight) save(archive, data);
