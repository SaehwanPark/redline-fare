import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { frame } from './art-sheets.mjs';
import { file, read, backends, sha } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { slopeFrames, slopeDetail } from './art-verge-detail.mjs';
import { collectHatch, verifyHatch } from './art-hatch.mjs';
import { response } from './art-coat-materials.mjs';

const [version, dir] = process.argv.slice(2);
assert.equal(version, '1.36.2');
const path = 'docs/metrics/' + version + '-release-surfaces.json.gz';
const prior = (name) => packed('docs/metrics/1.35.0-' + name + '.json.gz');
const verge = prior('track-stability');
const slab = prior('bank');
const road = prior('track-views');
const current = packed('docs/metrics/' + version + '-release-views.json.gz').after.manifest;
const { revision, zip } = current;
const build = { version, revision, zip };
const tracks = ['gp', 'north', 'south'];
const cases = tracks.flatMap((id) =>
  backends.flatMap((g) => ['in', 'out'].map((d) => id + '-verge-' + d + '-' + g)),
);
const digest = (data) => sha(JSON.stringify(data));

function trace(base) {
  const record = read(base + '.trace.json');
  const bytes = gunzipSync(readFileSync(base + '.f64.gz'));
  assert.equal(sha(bytes), record.state.input);
  assert.equal(bytes.length, record.state.vehicle.tick * 72);
  assert.deepEqual(record.build, build);
  return { ...record, png: file(base + '.png'), result: read(base + '.json').result };
}

function switching(k) {
  const take = read(dir, k + '.json');
  for (const [i, r] of take.rows.entries()) {
    assert.equal(r.image, file(dir, k + '-' + i + '.png'));
    if (r.control) {
      assert.equal(r.control.before, file(dir, k + '-previous.png'));
      assert.equal(r.control.repeat, file(dir, k + '-repeat.png'));
    }
  }
  return take;
}
function bank(g, i) {
  const base = join(dir, 'S4-' + g);
  const shot = trace(base);
  const reference = slab[i].views[2];
  assert.deepEqual(shot.state, reference.state);
  const image = frame(base + '.png', 'null');
  assert.equal(image.length, 1280 * 720 * 3);
  const rgb = reference.patches.map((pair) =>
    pair.map(([p]) => Array.from(image.subarray(3 * p, 3 * p + 3))),
  );
  return { shot, rgb };
}
function collect() {
  const grid = read(dir, 'seams.json');
  assert.deepEqual(grid, { ...road.grid, revision });
  const hood = road.scenes.map((pair) => {
    const {
      state: { scenario },
    } = pair[1];
    const base = join(
      dir,
      'grid',
      scenario.id + '-' + pair[1].result.backend.toLowerCase().split('→').at(-1),
    );
    return { ...trace(base), stable: read(base + '.hold.json') };
  });
  return {
    build,
    exposure: collectHatch(join(dir, 'mesh', 'visibility')),
    grid: digest(grid),
    terrain: read(dir, 'planes.json'),
    hood,
    detail: slopeFrames(verge.detail, dir).map((pair) => pair[1]),
    switches: cases.map(switching),
    held: backends.map((g) => read(dir, 'hold-' + g + '.json')),
    stress: backends.map((g) => read(dir, 'hold-' + g + '-stress.json')),
    carousel: backends.map((g) => read(dir, 'bank-hold-' + g + '-stress.json')),
    bank: backends.map(bank),
  };
}
function verify(data) {
  verifyHatch(data.exposure);
  assert.deepEqual(data.build, build);
  assert.equal(data.grid, digest({ ...road.grid, revision }));
  assert.deepEqual(data.terrain, { ...verge.terrain, revision });
  assert.equal(data.hood.length, 10);
  let peak = 0;
  for (const [i, record] of data.hood.entries()) {
    const expected = road.scenes[i][1];
    assert.deepEqual(record.build, build);
    assert.deepEqual(record.state, expected.state);
    assert.deepEqual(record.result, expected.result);
    assert.equal(record.stable.rows.length, 120);
    assert(record.stable.rows.every((r) => r.changed === 0));
    peak = Math.max(peak, ...record.stable.rows.map((r) => r.peak));
  }
  assert.equal(data.switches.length, 12);
  for (const [i, r] of data.switches.entries()) {
    const reference = verge.switches[i];
    assert.equal(r.revision, revision);
    assert.deepEqual(r.start, reference.start);
    assert.equal(r.rows.length, 7);
    let count = 0;
    for (const [j, s] of r.rows.entries()) {
      const old = reference.rows[j];
      for (const k of ['state', 'backend', 'calls', 'triangles'])
        assert.deepEqual(s[k], old[k], cases[i] + ' ' + j);
      assert.equal(!!s.control, !!old.control);
      if (s.control) {
        count++;
        assert.deepEqual(s.control.switchedGroups, old.control.switchedGroups);
        for (const check of [s.control.seam, s.control.same])
          assert(check.changed <= 128 && check.delta <= 1);
      }
    }
    assert.equal(count, 1);
  }
  for (const [held, frames] of [
    [data.held, 240],
    [data.stress, 780],
    [data.carousel, 780],
  ]) {
    assert.equal(held.length, 2);
    for (const [i, r] of held.entries()) {
      const old =
        held === data.carousel
          ? verge.carousel[i][1]
          : frames === 240
            ? verge.close[i][1]
            : verge.stress[i];
      assert.deepEqual(r.build, build);
      assert.deepEqual(r.pose, old.pose);
      assert.equal(r.chrome, old.chrome);
      assert.equal(r.runs.length, 4);
      for (const [j, t] of r.runs.entries()) {
        const { rows, ...settings } = t,
          expected = { ...old.runs[j] };
        delete expected.rows;
        assert.deepEqual(settings, expected);
        assert.equal(rows.length, frames);
        assert(rows.every((x) => !x.visibleChange && x.peak >= 0 && x.peak < 8));
        peak = Math.max(peak, ...rows.map((x) => x.peak));
      }
    }
  }
  assert.equal(data.detail.length, 2);
  slopeDetail({
    detail: verge.detail.map((pair, i) => [pair[0], data.detail[i]]),
    slope: verge.slope,
    close: data.held.map((r) => [null, r]),
  });
  console.log('fixed views', 15600, 'peak', peak);
  assert.equal(data.bank.length, 2);
  const y = ([r, g, b]) => (54 * r + 183 * g + 19 * b) / 256;
  for (const [i, { shot, rgb }] of data.bank.entries()) {
    assert.deepEqual(shot.build, build);
    assert.deepEqual(shot.state, slab[i].views[2].state);
    assert.equal(rgb.length, 1536);
    for (const rows of [rgb.slice(0, 768), rgb.slice(768)]) {
      const values = rows.map(([wheel, edge]) => y(edge) - y(wheel)).sort((a, b) => a - b);
      const median = (values[383] + values[384]) / 2;
      const count = values.filter((x) => x >= 8).length;
      console.log(slab[i].gpu, 'median', median, 'resolved', count);
      assert(median >= 16 && count >= 576);
    }
  }
}

// Save a hash when all measured pixels match the already archived array.
// Keep the new response whenever even one sample is different.
function fleet(data) {
  const old = packed('docs/metrics/1.36.0-coat.json.gz').line;
  if (dir) data.cars = [];
  else assert.equal(data.cars.length, 64);
  assert.equal(old.length, 64);
  let identical = 0,
    lit = 0,
    paint = 0,
    glass = 0,
    walls = 0,
    sky = 0,
    peak = 0;
  for (const [i, { views, samples }] of old.entries()) {
    const prior = views[1],
      car = prior.state.vehicle.presetId;
    const key =
      prior.state.scenario.view.id + '-' + prior.result.backend.toLowerCase().split('→').at(-1);
    if (dir) {
      const base = join(dir, 'lineup', car, key);
      const shot = trace(base),
        probe = read(base + '.reflections.json');
      const hash = digest(probe);
      data.cars.push({ shot, hash, probe: hash === digest(samples) ? undefined : probe });
    }
    const { shot, hash, probe } = data.cars[i];
    assert.deepEqual(shot.build, build);
    assert.deepEqual(shot.state, prior.state);
    assert.deepEqual(shot.result, prior.result);
    const record = probe ?? samples;
    assert.equal(hash, digest(record));
    assert.equal(record.backend, prior.result.backend);
    assert.deepEqual(record.wallInfo, samples.wallInfo);
    assert.equal(record.lamps, samples.lamps);
    const m = response(record);
    assert.equal(m.visible, 0);
    peak = Math.max(peak, m.peak);
    if (!probe) identical++;
    lit += m.paint.counts[0] + m.glass.counts[0];
    walls += m.paint.counts[1] + m.glass.counts[1];
    sky += m.paint.counts[2] + m.glass.counts[2];
    paint += m.paint.pixels;
    glass += m.glass.pixels;
  }
  console.log({ cars: 64, identical, lit, paint, glass, walls, sky, peak });
  assert(lit > 0 && walls > 0 && sky > 0);
}
// Match the title and first driving frame using the same keyboard clock
// across both ZIPs. The title font and live counters are outside the test.
function startingWheels(data) {
  const previous = packed('docs/metrics/1.36.1-parked.json.gz').after.pairs;
  if (dir) data.parked = previous.map(({ key }) => packed(join(dir, 'parked', key + '.json.gz')));
  assert.equal(data.parked.length, 16);
  let contacts = 0,
    peak = 0,
    triangles = 0;
  for (const [i, item] of data.parked.entries()) {
    const old = previous[i];
    for (const key of ['seed', 'chrome', 'key']) assert.equal(item[key], old[key]);
    for (const key of ['version', 'revision', 'zip']) assert.equal(item[key], build[key]);
    const files = item.responses.files;
    assert('index.html' in files && Object.keys(files).some((n) => n.includes('vendor-rapier')));
    for (const [key, hash] of Object.entries(files)) assert.equal(hash, current.files[key].sha256);
    assert.equal(item.frames.length, 2);
    for (const [j, f] of item.frames.entries()) {
      const reference = old.frames[j];
      if (dir) assert.equal(f.image, file(dir, 'parked', item.key + '-' + f.view + '.png'));
      for (const field of ['view', 'physics', 'render', 'pose', 'positions'])
        assert.deepEqual(f[field], reference[field]);
      assert.equal(f.positions.length, 4);
      for (const p of f.positions) {
        assert.equal(p.corners.length, 4);
        contacts++;
        peak = Math.max(peak, 1000 * Math.abs(p.lowest));
        triangles += p.corners.length / 2;
      }
      assert.equal(f.sides.length, 2);
      for (const [k, side] of f.sides.entries()) {
        if (dir)
          assert.equal(
            side.sha,
            file(dir, 'parked', item.key + '-' + f.view + '-' + side.sign + '.png'),
          );
        const expected = reference.sides[k];
        assert.equal(side.sign, expected.sign);
        assert.deepEqual(side.refs, expected.refs);
        assert(side.peak < 8);
        assert.deepEqual(side.changes, expected.changes);
      }
    }
  }
  assert.equal(contacts, 128);
  assert.equal(triangles, 256);
  assert(peak < 2);
  console.log('title and start', contacts, triangles, peak);
}

const data = dir ? collect() : packed(path);
verify(data);
fleet(data);
startingWheels(data);
if (dir) save(path, data);
