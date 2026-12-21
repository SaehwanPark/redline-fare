// Compare an extracted distribution with the same capture in the development
// build, then with a fresh Chrome process replaying the same distribution.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { file, read, sha } from './art-camera-views.mjs';
import { regions } from './art-sight.mjs';
import { frame } from './art-sheets.mjs';

export const baselineZip = '71b94a7add6f051791c278053b7b6353788f67d99ec078ad1116687c859802d4';

export const keys = ['webgpu', 'webgl2'].flatMap((backend) =>
  Object.keys(regions).map((id) => id + '-' + backend),
);

export function delta(a, b) {
  assert(a.length === b.length && a.length === 1280 * 720 * 3);
  let changed = 0,
    peak = 0,
    beyond = 0;
  let maxX = -1,
    maxY = -1;
  for (let i = 0; i < a.length; i += 3) {
    const d = Math.max(
      Math.abs(a[i] - b[i]),
      Math.abs(a[i + 1] - b[i + 1]),
      Math.abs(a[i + 2] - b[i + 2]),
    );
    if (!d) continue;
    changed++;
    if (d > 1) beyond++;
    if (d > peak) {
      peak = d;
      maxX = (i / 3) % 1280;
      maxY = Math.floor(i / 3840);
    }
  }
  return { changed, peak, beyond, maxX, maxY };
}
const stable = ({ changed, peak }) => changed <= 128 && peak <= 1;

function capture(dir, group, key) {
  const result = read(dir, group, key + '.json');
  assert.equal(result.png, file(dir, group, key + '.png'));
  assert.equal(result.reference, file(dir, key + '.png'));
  return result;
}

function rawPair(dir, key, group, historical) {
  const passes = [group + '-views', group + '-repeat'];
  const images = [
    join(dir, key + '.png'),
    ...passes.map((dirName) => join(dir, dirName, key + '.png')),
  ];
  const [source, a, b] = images.map((f) => frame(f, 'null'));
  const repeat = delta(a, b);
  if (!historical) assert(stable(repeat), key + ' repeat ' + JSON.stringify(repeat));
  const revisit = repeat.beyond ? capture(dir, group + '-layers', key) : undefined;
  if (revisit) {
    const points = revisit.probe.points;
    assert.equal(points.length, repeat.beyond);
    for (const { pixel, delta } of points) {
      const i = 3 * pixel;
      assert.equal(
        delta,
        Math.max(
          Math.abs(a[i] - b[i]),
          Math.abs(a[i + 1] - b[i + 1]),
          Math.abs(a[i + 2] - b[i + 2]),
        ),
      );
    }
  }
  return {
    passes: passes.map((name) => capture(dir, name, key)),
    first: delta(source, a),
    second: delta(source, b),
    repeat,
    withinReference: stable(repeat),
    revisit,
  };
}

export function readZip(dir) {
  const manifest = read(dir, 'candidate.json');
  assert.equal(manifest.zip, file(dir, 'sample.zip'));
  for (const [name, { sha256 }] of Object.entries(manifest.files))
    assert.equal(file(dir, 'site', name), sha256);
  const rows = {};
  for (const key of keys) {
    const tape = gunzipSync(readFileSync(join(dir, key + '.f64.gz')));
    const trace = read(dir, key + '.trace.json');
    assert.equal(sha(tape), trace.state.input);
    assert.equal(tape.length, trace.state.vehicle.tick * 72);
    const { result } = read(dir, key + '.json');
    const row = {
      trace,
      result,
      sight: read(dir, key + '.sight.json'),
      png: file(dir, key + '.png'),
      main: rawPair(dir, key, 'production', manifest.zip === baselineZip && key.startsWith('S')),
    };
    if (manifest.zip === baselineZip && key.startsWith('S'))
      row.control = rawPair(dir, key, 'canvas-control', true);
    rows[key] = row;
  }
  return { manifest, rows };
}

function photo(row, meta, key) {
  const { trace, result } = row;
  const { state, build } = trace;
  const { version, revision, zip } = meta;
  assert.deepEqual(build, { version, revision, zip });
  assert.equal(state.vehicle.totalCollisions, 0);
  assert.equal(state.scenario.backend, result.backend);
  assert.equal(state.vehicle.tick, result.tick);
  assert.equal(result.scale, 1);
  assert.deepEqual(state.viewport, { width: 1280, height: 720 });
  assert.equal(state.dpr, 1);
  assert.equal(state.parts, 'stock');
  assert.equal(state.settings.language, 'ko');
  assert.equal(state.reducedMotion, false);
  assert.equal(
    key,
    (state.scenario.view?.id ?? state.scenario.id) +
      '-' +
      (result.backend === 'WebGPU' ? 'webgpu' : 'webgl2'),
  );
  const sets = row.control ? [row.main, row.control] : [row.main];
  for (const pair of sets) {
    assert.equal(pair.passes.length, 2);
    assert.equal(pair.withinReference, stable(pair.repeat));
    for (const f of pair.revisit ? [...pair.passes, pair.revisit] : pair.passes) {
      assert.equal(f.key, key);
      assert.deepEqual(f.build, build);
      assert.equal(f.input, state.input);
      assert.equal(f.trajectory, state.trajectory);
      assert.deepEqual(f.vehicle, state.vehicle);
      assert.deepEqual(f.camera, state.camera);
      assert.equal(f.reference, row.png);
      assert.equal(!!f.canvasControl, pair === row.control);
      assert.equal(f.backend, result.backend);
      assert.equal(f.scale, 1);
      assert.equal(f.calls, result.calls);
      assert.equal(f.triangles, result.triangles);
      assert(f.calls > 0 && f.calls <= 100);
      assert(
        f.files['index.html'] &&
          Object.keys(f.files).some((name) => name.includes('vendor-rapier')),
      );
      assert(Object.keys(f.files).some((name) => /^assets\/index-.*\.js$/.test(name)));
      for (const [file, digest] of Object.entries(f.files))
        assert.equal(digest, meta.files[file].sha256);
      for (const range of f.ranges) {
        const match = /^(.+\.ogg) bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
        assert(match && f.files[match[1]]);
        assert.equal(Number(match[4]), meta.files[match[1]].bytes);
        assert(Number(match[2]) <= Number(match[3]) && Number(match[3]) < Number(match[4]));
      }
      if (state.scenario.view) {
        assert.equal(f.traffic, state.scenario.traffic);
        assert.equal(f.phase, state.scenario.phase);
        assert.equal(f.coverage, null);
      } else {
        assert.deepEqual(f.coverage.alpha, []);
        assert(f.coverage.textures.length > 0);
        for (const texture of f.coverage.textures) {
          assert.equal(texture.rgba.length, 32);
          assert.equal(texture.mask.length, 32);
        }
      }
    }
    const [a, b] = pair.passes;
    assert.deepEqual(a.files, b.files, key + ' resources');
    if (meta.zip !== baselineZip) assert.deepEqual(a.coverage, b.coverage, key + ' source images');
    for (const [x, y, stat] of [
      [a.png, row.png, pair.first],
      [b.png, row.png, pair.second],
      [a.png, b.png, pair.repeat],
    ]) {
      if (x === y) assert.equal(stat.changed, 0);
      assert.equal(stat.peak > 1, stat.beyond > 0);
    }
  }
}

function mask(f) {
  return (
    f.coverage?.textures
      .map((t) => [t.width, t.height, Buffer.from(t.mask).toString('hex')].join('/'))
      .sort() ?? []
  );
}

function historicTextures(pair) {
  const { repeat, revisit } = pair;
  if (!repeat.beyond) return;
  const probe = revisit.probe;
  assert.equal(probe.points.length, repeat.beyond);
  assert.equal(probe.normal.length, repeat.beyond);
  assert.equal(probe.repeat.length, repeat.beyond);
  assert(probe.repeat.every((d) => d === 0));
  assert.equal(new Set(probe.points.map(({ pixel }) => pixel)).size, repeat.beyond);
  for (const [i, { pixel, delta }] of probe.points.entries()) {
    assert(Number.isInteger(pixel) && pixel >= 0 && pixel < 1280 * 720);
    assert(delta > 1 && delta <= repeat.peak);
    // On the legacy course the two tree cutouts are 256 and 384 wide.
    // The 512-square turf tile also varies in the CPU-only diagnostic.
    const sizes = revisit.canvasControl ? ['512x512'] : ['256x512', '384x512'];
    assert(
      sizes.some((k) => probe.hidden[k]?.[i] > 0),
      'Unattributed historic sample ' + pixel,
    );
  }
}

export function verifyZip(data) {
  const { manifest, rows } = data;
  const legacy = manifest.zip === baselineZip;
  if (legacy) assert.equal(manifest.version, '1.26.0');
  else assert.match(manifest.version, /^1\.3[12]\.[01]$/);
  assert.match(manifest.revision, /^[a-f0-9]{40}$/);
  assert.match(manifest.zip, /^[a-f0-9]{64}$/);
  assert.equal(Object.keys(manifest.files).length, 32);
  assert.equal(
    Object.values(manifest.files).reduce((a, f) => a + f.bytes, 0),
    manifest.static,
  );
  assert(manifest.static <= 20 * 1024 ** 2 && manifest.bytes <= 50_000_000);
  assert.deepEqual(Object.keys(rows).sort(), [...keys].sort());
  for (const key of keys) {
    const row = rows[key];
    photo(row, manifest, key);
    const { main, control } = row;
    const normal = main.passes;
    const same = JSON.stringify(mask(normal[0])) === JSON.stringify(mask(normal[1]));
    if (legacy && key.startsWith('S')) {
      assert(control);
      // The historic release can rasterise a different cutout even
      // when its random seed is identical. Keep both unmodified trials.
      if (!stable(main.repeat)) assert(!same, key + ' unexplained drift');
      assert.deepEqual(mask(control.passes[0]), mask(control.passes[1]), key);
      // The optional CPU probe reports its own full-image result. Its
      // purpose is to isolate the cutout mask and retain other drift.
      historicTextures(main);
      historicTextures(control);
    } else {
      assert(!control && same, key + ' source masks');
      for (const stat of [main.first, main.second, main.repeat])
        assert(stable(stat), key + ' ' + JSON.stringify(stat));
    }
    console.log(
      manifest.version,
      key,
      ...[main.first, main.second, main.repeat].map((s) => s.changed + '/' + s.peak),
      same ? 'same' : 'different',
      control?.repeat.changed ?? '',
    );
  }
}
