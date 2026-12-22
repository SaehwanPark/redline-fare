import { projectedCost, projectedSequence, streetCost } from './art-motion-cost.mjs';
import { trafficChange } from './art-traffic-cost.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';
import { startingWheels } from './art-release-tyres.mjs';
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
assert(['1.38.0', '1.39.0'].includes(version));
const moving = version === '1.39.0';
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

function trace(base, expected = build) {
  const record = read(base + '.trace.json');
  const bytes = gunzipSync(readFileSync(base + '.f64.gz'));
  assert.equal(sha(bytes), record.state.input);
  assert.equal(bytes.length, record.state.vehicle.tick * 72);
  assert.deepEqual(record.build, expected);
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
    const { vehicle, scenario } = record.state;
    const triangles = moving
      ? projectedCost(expected.result.triangles, scenario.track, vehicle.presetId, vehicle)
      : expected.result.triangles;
    assert.deepEqual(record.result, { ...expected.result, triangles });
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
      for (const k of ['state', 'backend', 'calls'])
        assert.deepEqual(s[k], old[k], cases[i] + ' ' + j);
      const expected = moving
        ? projectedCost(old.triangles, cases[i].split('-')[0], r.start.car, s.state)
        : old.triangles;
      assert.equal(s.triangles, expected, cases[i] + ' ' + j);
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
      const track = held === data.carousel ? 'north' : 'south';
      assert.deepEqual(r.pose, moving ? projectedSequence(track, old.pose) : old.pose);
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
  const previous = packed('docs/metrics/1.37.0-art.json.gz').build;
  const control = moving ? packed('docs/metrics/1.38.0-release-surfaces.json.gz') : null;
  const extras = [];
  if (dir) data.cars = [];
  else assert.equal(data.cars.length, 64);
  assert.equal(old.length, 64);
  let identical = 0,
    lit = 0,
    paint = 0,
    glass = 0,
    walls = 0,
    sky = 0,
    peak = 0,
    background = 0;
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
      const compare = (folder, source) => {
        const name = join(dir, folder, car, key);
        const control = {
          shot: trace(name, source),
          hash: digest(read(name + '.reflections.json')),
        };
        if (source === build)
          control.changes =
            shot.png === control.shot.png ? [] : differences(base + '.png', name + '.png');
        return control;
      };
      data.cars.push({
        shot,
        hash,
        probe: hash === digest(samples) ? undefined : probe,
        ...(control && {
          street: compare('control-lineup', control.build),
          stages: ['control-lineup', 'lineup', 'repeat-lineup'].map((folder) =>
            read(dir, folder, car, key + '.cost.json'),
          ),
        }),
        before: compare('previous-lineup', previous),
        repeat: compare('repeat-lineup', build),
      });
    }
    const { shot, hash, probe, before, repeat } = data.cars[i];
    assert.deepEqual(shot.build, build);
    assert.deepEqual(shot.state, prior.state);
    const triangles = prior.result.triangles + trafficChange(prior.result);
    const traffic = { ...prior.result, triangles };
    if (control) {
      const { street, stages } = data.cars[i];
      assert.deepEqual(street.shot.build, control.build);
      assert.deepEqual(street.shot.state, shot.state);
      assert.deepEqual(street.shot.result, control.cars[i].shot.result);
      assert.deepEqual(street.shot.result, traffic);
      assert.equal(street.hash, control.cars[i].hash);
      assert.equal(street.hash, hash);
      assert.match(street.shot.png, /^[0-9a-f]{64}$/);
      extras.push(streetCost(stages, traffic, shot.result));
    } else assert.deepEqual(shot.result, traffic, car + ' ' + key);
    const record = probe ?? samples;
    assert.equal(hash, digest(record));
    // Changes to passing traffic can affect the background. Keep the full
    // response of the player car identical to the preceding public build.
    for (const [control, source, result] of [
      [before, previous, prior.result],
      [repeat, build, shot.result],
    ]) {
      assert.equal(control.hash, hash, car + ' ' + key + ' reflection');
      assert.deepEqual(control.shot.build, source);
      assert.deepEqual(control.shot.state, shot.state);
      assert.deepEqual(control.shot.result, result);
      assert.match(control.shot.png, /^[0-9a-f]{64}$/);
    }
    assert.equal(repeat.changes.length === 0, repeat.shot.png === shot.png);
    verifyOutside(
      repeat.changes,
      ([p]) => record.paint.some(([i]) => i === p) || record.glass.some(([i]) => i === p),
    );
    background += repeat.changes.length;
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
  console.log({ cars: 64, identical, lit, paint, glass, walls, sky, peak, background });
  if (control) console.log('added street triangles', Math.min(...extras), Math.max(...extras));
  assert(lit > 0 && walls > 0 && sky > 0);
}
const data = dir ? collect() : packed(path);
verify(data);
fleet(data);
startingWheels(data, current, dir);
if (dir) save(path, data);
