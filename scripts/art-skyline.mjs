// Isolate the WebGL2 vertex binding from changes in raster sampling across
// APIs. Compare an ordinary ZIP with both the failed draw and a positive
// control using the original byte buffer and an integer attribute pointer.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file } from './art-camera-views.mjs';
import { isolate, matchControl } from './art-street-controls.mjs';
import { capture, sites, visibility } from './art-skyline-mask.mjs';
import { contactSheet } from './art-sheets.mjs';
import { packed, save } from './art-water-strikes.mjs';

const [version, ...args] = process.argv.slice(2);
const first = version === '1.37.0';
const preflight = args.at(-1) === '--preflight';
if (preflight) {
  args.pop();
  assert(args.length, 'Preflight requires fresh captures');
}
assert(/^\d+\.\d+\.\d+$/.test(version));
assert(!args.length || args.length === (first ? 3 : 1));
const archive = (v) => 'docs/metrics/' + v + '-skyline.json.gz';
const album = 'docs/images/art/1.37.0';
const [old, rejected, live] = args;
const output = preflight ? join(args.at(-1), 'inspection') : album;

function gallery() {
  mkdirSync(output, { recursive: true });
  return Object.fromEntries(
    sites.map((s) => {
      const name = s + '.jpg';
      const paths = [old, live].map((d) => join(d, 'skyline', s + '-webgl2-48-hud.png'));
      contactSheet(output, name, paths, 1, 960, 297, 'crop=1280:396:0:0,scale=960:297:flags=area');
      return [name, file(output, name)];
    }),
  );
}

function checkBatch(batch, reference, control, role, street) {
  const { manifest, views } = batch;
  const binding = role === 'binding';
  const broken = role === 'previous' || role === 'rejected';
  const ids = sites.flatMap((s) => (binding ? [s + '-webgl2'] : [s + '-webgpu', s + '-webgl2']));
  assert.deepEqual(
    views.map((v) => v.key),
    ids,
  );
  let submitted = 0,
    failed = 0,
    peak = 0,
    matched = 0,
    repeat = 0;
  const minima = [1, 1, 1];
  for (const v of views) {
    const gl = v.key.endsWith('webgl2');
    const fault = broken && gl;
    const scene = sites.indexOf(v.approach.id);
    assert.equal(v.key, v.approach.id + '-' + (gl ? 'webgl2' : 'webgpu'));
    const original = reference.views[scene * 2];
    const baseline = gl ? control.views[scene] : original;
    assert.equal(Boolean(v.bindingControl), binding);
    assert.deepEqual(v.approach, original.approach);
    assert.deepEqual(v.settings, original.settings);
    assert.equal(v.settings.graphics, 'quality');
    assert.equal(v.chrome, original.chrome);
    assert.equal(v.seed, 20261219);
    if (!fault) assert.equal(v.warnings, 0);
    const { files } = v.responses;
    assert('index.html' in files && Object.keys(files).some((k) => k.includes('vendor-rapier')));
    for (const [key, value] of Object.entries(files))
      assert.equal(value, manifest.files[key].sha256);
    assert.deepEqual(
      v.frames.map((f) => f.frame),
      [12, 48, 71, 90],
    );
    for (const [i, f] of v.frames.entries()) {
      const ref = original.frames[i];
      const compare = baseline.frames[i];
      assert.equal(f.backend.endsWith('WebGL2'), gl);
      assert.equal(f.state.tick, f.frame * 6);
      assert.equal(f.state.car, 'ff_compact');
      assert.deepEqual(f.state, ref.state);
      assert.equal(f.displayed, Math.round(f.state.speed));
      assert.equal(f.scale, 1);
      assert.equal(f.calls, ref.calls);
      assert(f.calls > 0 && f.calls <= 100);
      peak = Math.max(peak, f.calls);
      assert.deepEqual([f.count, f.split], [48240, 32508]);
      if (gl) {
        const { input, storage, integer, submitted: n, failed: lost, errors } = f.gl;
        // The control records the original binding before the override.
        assert.deepEqual(
          [input, storage, integer],
          broken || binding ? [5124, 5121, false] : [5126, 5126, false],
        );
        assert(n >= f.frame && n > (v.frames[i - 1]?.gl.submitted ?? 0));
        assert.equal(lost, fault ? n : 0);
        assert.deepEqual(errors, fault ? [1282] : []);
        if (i === 3) {
          submitted += n;
          failed += lost;
        }
      } else assert.equal(f.gl, undefined);
      for (const name of ['hud', 'full', 'noCity', 'noSteel', 'hidden', 'again'])
        assert.match(f.images[name], /^[0-9a-f]{64}$/);
      const index = scene * 2 + Number(gl);
      const clean = street?.before.views[index].frames[i].deltas;
      if (clean) visibility(street.after.views[index].frames[i].deltas, clean, false);
      const coverage = visibility(f.deltas, compare.deltas, fault, false, clean);
      repeat += f.deltas.again.changed;
      if (role === 'current') {
        if (f.images.full === compare.images.full && f.images.hud === compare.images.hud) matched++;
        if (gl) {
          const cross = visibility(f.deltas, ref.deltas, false, true);
          for (const [j, [, r]] of cross.entries()) minima[j] = Math.min(minima[j], r);
          console.log(
            v.key,
            f.state.tick,
            coverage.map((p) => p[0]).join('/'),
            cross.map((p) => p[1].toFixed(6)).join('/'),
          );
        }
      }
    }
  }
  console.log(role, manifest.version, { submitted, failed, peak, matched, repeat });
  if (role === 'current') {
    if (first) assert.equal(matched, 24, 'Check both the canvas and the HUD');
    console.log('WebGL2 to WebGPU minima', minima);
  }
}

function verify({ previous, binding, rejected: bad, images }, current, street) {
  if (version === '1.39.0') matchControl(street, current, 'skyline');
  assert.equal(previous.manifest.version, '1.36.1');
  assert.equal(bad.manifest.version, '1.36.2');
  assert.equal(
    bad.manifest.zip,
    '712fb02b50f97eedb94f5322eb883f6b543ae6ac7166a1237e40c88c7a471a19',
  );
  assert.deepEqual(binding.manifest, previous.manifest);
  assert.equal(current.manifest.version, version);
  for (const {
    manifest: { version: v, revision, zip },
  } of [previous, ...(preflight ? [] : [current])]) {
    assert.deepEqual(
      { version: v, revision, zip },
      packed('docs/metrics/' + v + '-art.json.gz').build,
    );
  }
  for (const s of sites) assert.equal(images[s + '.jpg'], file(first ? output : album, s + '.jpg'));
  for (const [k, p] of Object.entries({ previous, binding, rejected: bad, current }))
    checkBatch(p, previous, binding, k, k === 'current' ? street : undefined);
}

const base =
  first && live
    ? {
        previous: capture(old),
        binding: capture(old, true),
        rejected: capture(rejected),
        images: gallery(),
      }
    : packed(archive('1.37.0'));
const current = args.length
  ? capture(args.at(-1))
  : (first ? base : packed(archive(version))).current;
const street =
  version !== '1.39.0'
    ? undefined
    : args.length
      ? isolate(args.at(-1), (dir) => capture(dir, false, true))
      : packed(archive(version)).street;
verify(base, current, street);
if (args.length && !preflight)
  save(archive(version), first ? { ...base, current } : { current, street });
