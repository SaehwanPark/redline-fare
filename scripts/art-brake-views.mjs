import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { contactSheet } from './art-sheets.mjs';

const prefix = 'docs/images/art/1.33.0';
const archive = 'docs/metrics/1.33.0-brake-views.json.gz';
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const backends = ['webgpu', 'webgl2'];
const file = (gpu) => join(prefix, 'braking-' + gpu + '.jpg');
function capture(folder, key, ticks) {
  const stem = join(folder, key);
  const read = (k) => JSON.parse(readFileSync(stem + '.' + k + '.json', 'utf8'));
  const image = (tick) => stem + '-boarding-' + tick + '.png';
  return {
    ...read('braking'),
    trace: read('trace'),
    images: ticks.map((t) => ({ tick: t, sha256: sha(image(t)) })),
  };
}
function collect(a, b) {
  mkdirSync(prefix, { recursive: true });
  const common = [658, 694, 730];
  return backends.map((gpu) => {
    const key = 'old-city-' + gpu;
    const before = capture(a, key, common),
      after = capture(b, key, [...common, 774, 802, 846]);
    const files = [a, b].flatMap((folder) =>
      common.map((t) => join(folder, key + '-boarding-' + t + '.png')),
    );
    contactSheet(
      prefix,
      'braking-' + gpu + '.jpg',
      files,
      3,
      640,
      360,
      'scale=640:360:flags=lanczos',
    );
    return { gpu, before, after, sheet: sha(file(gpu)) };
  });
}
function verify(data) {
  assert.deepEqual(
    data.map((x) => x.gpu),
    backends,
  );
  for (const { gpu, before: a, after: b, sheet } of data) {
    const symbol = 'old-city-' + gpu;
    assert.equal(a.input, b.input);
    assert.match(a.input, /^[0-9a-f]{64}$/);
    assert.equal(sheet, sha(file(gpu)));
    assert.deepEqual(a.trace.state, b.trace.state);
    for (const run of [a, b]) {
      const old = run === a;
      const version = old ? '1.32.0' : '1.33.0';
      const published = JSON.parse(
        gunzipSync(readFileSync('docs/metrics/' + version + '-art.json.gz')),
      );
      assert.deepEqual(run.trace, published.files[symbol].trace);
      assert.deepEqual(
        run.images.map((r) => r.tick),
        old ? [658, 694, 730] : [658, 694, 730, 774, 802, 846],
      );
      assert(run.images.every((x) => /^[0-9a-f]{64}$/.test(x.sha256)));
      assert.equal(run.curves.length, old ? 161 : 219);
      for (const [i, v] of run.curves.entries()) {
        assert.equal(v.tick, 410 + 2 * i);
        assert.equal(v.collisions, 0);
        assert(v.calls > 0 && v.calls <= 100);
        assert.equal(
          v.phase,
          i < 124 ? 'to_pickup' : i === run.curves.length - 1 ? 'to_dropoff' : 'pickup_stop',
        );
        if (i >= 124) assert(Math.abs(v.speed - v.displayed) < 3.51);
      }
      const peak = Math.max(...run.curves.slice(124).map((v) => v.speed));
      assert(old ? peak > 35 : peak < 18.5);
      console.log(
        gpu,
        version,
        peak,
        run.images.map(({ tick }) => run.curves[(tick - 410) / 2].displayed).join('/'),
      );
    }
    assert.equal(a.images[0].sha256, b.images[0].sha256);
    assert.notEqual(a.images[1].sha256, b.images[1].sha256);
    for (let i = 0; i <= 124; i++) {
      for (const key of ['x', 'z', 'speed', 'phase'])
        assert.equal(a.curves[i][key], b.curves[i][key]);
    }
  }
}
const [a, b] = process.argv.slice(2);
if (a) {
  const data = collect(a, b);
  verify(data);
  writeFileSync(archive, gzipSync(JSON.stringify(data)));
} else verify(JSON.parse(gunzipSync(readFileSync(archive))));
