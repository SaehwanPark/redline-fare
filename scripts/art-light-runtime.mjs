import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { backends, file, read, views } from './art-camera-views.mjs';

const [version, baseline, initial, dir] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const archive = 'docs/metrics/' + version + '-light-runtime.json.gz';
const unpack = (path) => JSON.parse(gunzipSync(readFileSync(path)));
const { live } = unpack('docs/metrics/' + version + '-integrated.json.gz');

function collect() {
  const reference = views(initial);
  assert.deepEqual(views(dir), live);
  assert.equal(live.build.zip, file('artifacts/redline-fare-' + version + '.zip'));
  const runs = backends.map((key, index) => {
    const name = index ? 'WebGL2' : 'WebGPU';
    const id = 'old-city-' + key;
    const sessions = [baseline, initial, dir].map((root) => ({
      build: read(root, id + '.trace.json').build,
      city: read(root, 'city-allocations', key + '.json'),
      north: read(root, 'allocations', key + '.json'),
    }));
    const probes = [initial, dir].map((root) => ({
      build: read(root, 'steady', id + '.trace.json').build,
      png: file(root, 'steady', id + '.png'),
      steps: read(root, 'steady', id + '.steps.json'),
    }));
    const held = ['', '-80'].map((suffix) => {
      const shot = 'S2-' + key + suffix;
      const input = read(dir, 'still/drs-1', shot + '.trace.json');
      assert.deepEqual(input, read(dir, 'check/drs-1', shot + '.trace.json'));
      const image = file(dir, 'still/drs-1', shot + '.png');
      assert.equal(image, file(dir, 'check/drs-1', shot + '.png'));
      return { image, input, frame: read(dir, 'still/drs-1', shot + '.hold.json') };
    });
    return {
      sessions,
      probes,
      held,
      idle: read(dir, 'idle', key + '.json'),
      settings: read(dir, 'settings', key + '.json'),
      cold: read(dir, 'cold', 'local-' + key + '.json'),
      credits: read(dir, 'credits', key + '.json'),
      poles: read(dir, 'poles', name + '.json'),
      shadows: read(dir, 'poles', name + '.shadows.json'),
      occlusion: read(dir, 'traffic', name + '.json'),
    };
  });
  return { reference, runs, routes: read(dir, 'traffic', 'route-continuity.json') };
}

const data = dir ? collect() : unpack(archive);
const { runs, routes, reference } = data;
// Compare the complete inputs, vehicle and camera tracks, coverage and
// lossless image hashes before and after the allocation changes.
assert.deepEqual(reference.results, live.results);
assert.equal(live.build.version, version);
assert.equal(runs.length, 2);
assert.equal(routes.length, 64);
assert.equal(new Set(routes.map((r) => r.seed + '/' + r.presetId)).size, 64);
assert(routes.every((r) => r.peak <= 48 && !r.failures.length));
const chrome = live.results['broad-webgpu'].chrome;
for (const [i, run] of runs.entries()) {
  const { settings, idle, cold, credits, probes, sessions, poles, shadows, occlusion } = run;
  const key = backends[i];
  assert.equal(run.held.length, 2);
  for (const [j, { input, image, frame }] of run.held.entries()) {
    assert.deepEqual(input.build, live.build);
    assert.equal(input.state.chrome, chrome);
    assert.equal(input.state.input, live.results['S2-' + key].input);
    assert.equal(input.state.trajectory, live.results['S2-' + key].trajectory);
    assert.equal(input.state.scenario.scale, j ? 0.8 : 1);
    if (j === 0) assert.equal(image, live.results['S2-' + key].image);
    assert(frame.backend.toLowerCase().endsWith(key));
    assert.deepEqual([frame.width, frame.height], j ? [1024, 576] : [1280, 720]);
    assert.equal(frame.rows.length, 120);
    for (const [n, r] of frame.rows.entries()) {
      assert.equal(r.index, n);
      assert(!r.changed && r.peak >= 0 && r.peak < 8 && r.sum >= r.peak);
    }
  }
  assert.equal(idle.backend, key);
  assert.equal(credits.backend, key);
  assert.equal(cold.backend.toLowerCase(), key);
  assert.equal(settings.browser, chrome);
  assert.equal(idle.version, chrome);
  assert.equal(cold.browser, chrome);
  assert.equal(credits.version, version);
  for (const result of [settings, idle, cold, credits]) assert.deepEqual(result.errors, []);
  assert(cold.wireBytes > 0 && cold.wireBytes <= 20000000 && !cold.isolated);
  assert(credits.assets > 0 && credits.downloads.length === 4);
  for (const [k, v] of [settings.quality, settings.performance, settings.restored].entries()) {
    assert.deepEqual([v.width, v.height], k === 1 ? [768, 432] : [960, 540]);
    assert.deepEqual([v.hudWidth, v.hudHeight], [960, 540]);
    assert(v.drawCalls > 0 && v.drawCalls <= 100);
  }
  for (const s of settings.steering) assert(s.fast.initial > s.slow.initial);
  assert(idle.unchanged && idle.reduced.frames === 120 && idle.pause.frames === 120);
  for (const s of [idle.reduced, idle.resized, idle.modal, idle.controls, idle.pause])
    assert(s.frames > 0 && !s.draws && !s.updates);
  for (const s of [idle.animated, idle.closed, idle.resumed])
    assert(s.updates === s.frames && s.peak <= 100 && s.peak > 0);

  assert.equal(poles.length, 144);
  assert.equal(shadows.length, 12);
  for (let j = 0; j < 4; j++) {
    const series = poles.slice(36 * j, 36 * j + 36);
    const end = series.at(-1);
    assert(!series[0].broken && series.some((r) => r.broken) && !end.broken);
    assert.deepEqual([end.sounds, end.pulses, end.hits], [1, 1, 1]);
    for (const r of series) {
      assert(r.peak <= 100 && r.colliders === 2 && r.lights === r.signs);
      if (!r.away) {
        assert.notEqual(r.enabled, r.broken);
        if (r.id.startsWith('lamp')) assert.equal(r.lampParts, r.broken ? 0 : 4);
      }
    }
    for (const s of shadows.slice(j * 3, j * 3 + 3)) {
      assert(s.cast && s.isolated.pixels > 0);
      assert.equal(s.tick, series[s.frame].tick);
    }
  }
  assert(occlusion.length === 16 && occlusion.every((r) => r.same && r.control && r.peak <= 100));

  // The sampler includes the browser bridge and engine internals. Preserve
  // the samples, including controls, without inferring object lifetimes.
  assert.equal(sessions.length, 3);
  assert.equal(probes.length, 2);
  for (const [j, s] of sessions.entries()) {
    assert.deepEqual(s.north.route, sessions[0].north.route);
    for (const a of [s.city, s.north]) {
      assert.equal(a.chrome, chrome);
      assert.equal(a.backend, key);
      assert.equal(a.interval, 4096);
      assert.equal(a.startFrame, 1000);
      assert.equal(a.frames, a === s.city ? 2348 : 3920);
      assert(a.categories.renderer > 0 && a.bytesPerFrame > a.categories.renderer);
    }
    console.log(
      key,
      s.build.revision.slice(0, 7),
      'total / renderer B per frame',
      s.city.bytesPerFrame,
      s.city.categories.renderer,
      s.north.bytesPerFrame,
      s.north.categories.renderer,
    );
    if (!j) continue;
    const p = probes[j - 1];
    assert.deepEqual(s.build, j === 1 ? reference.build : live.build);
    assert.deepEqual(p.build, s.build);
    assert.equal(p.png, live.results['old-city-' + key].image);
    assert.equal(p.steps.length, 18);
    assert.equal(new Set(p.steps.map((r) => r.part + '/' + r.pass)).size, 18);
    for (const [k, r] of p.steps.entries()) {
      assert.equal(r.part, probes[0].steps[k].part);
      assert.equal(r.pass, (k % 2) + 1);
      assert.equal(r.times, 32768);
      assert(Number.isFinite(r.sum));
      assert.equal(
        Object.values(r.labels).reduce((a, b) => a + b, 0),
        r.total,
      );
      if (r.part === 'chase' || r.part === 'hood') assert.equal(r.sum, probes[0].steps[k].sum);
    }
  }
  console.log(
    key,
    'cold bytes',
    cold.wireBytes,
    'chase B per call',
    probes.map((p) =>
      p.steps.filter((r) => r.part === 'chase').map((r) => (r.total / r.times).toFixed(2)),
    ),
  );
}
if (dir) writeFileSync(archive, gzipSync(JSON.stringify(data), { level: 9 }));
