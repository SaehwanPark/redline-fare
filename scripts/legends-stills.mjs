// Compare both Chrome replays with both archived production passes. The
// historical development render is a reference image, not a ZIP response.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { argv } from 'node:process';
import { file, read } from './art-camera-views.mjs';
import { packed, save } from './art-water-strikes.mjs';
import { keys } from './art-zip-replay.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';

const archive = 'docs/data/legends/release/stills.json.gz';
const published = 'docs/data/legends/release/stills-published.json.gz';
const previous = packed('docs/metrics/1.39.0-release-views.json.gz').after;
const dir = argv[2];
const groups = ['production-views', 'production-repeat'];
const routes = [
  [0, 2],
  [1, 2],
  [0, 3],
  [1, 3],
  [2, 3],
];
const identity = ({ version, revision, zip }) => ({ version, revision, zip });
assert.equal(
  previous.manifest.zip,
  '784954ef387bd531e82b9e02f59ba2ce86d2b0a565575234f6eba64dbd515ec1',
);

function capture(ref) {
  assert(ref);
  assert.deepEqual(read(ref, 'candidate.json'), previous.manifest);
  const manifest = read(dir, 'candidate.json');
  for (const [root, build] of [
    [ref, previous.manifest],
    [dir, manifest],
  ]) {
    assert.equal(file(root, 'sample.zip'), build.zip);
    for (const [name, f] of Object.entries(build.files)) {
      assert.equal(file(root, 'site', name), f.sha256);
    }
  }
  const rows = {};
  for (const key of keys) {
    const old = previous.rows[key].main.passes;
    const paths = [ref, dir].flatMap((root) =>
      groups.map((group) => join(root, group, key + '.png')),
    );
    const png = paths.map((p) => file(p));
    assert.deepEqual(
      png.slice(0, 2),
      old.map((v) => v.png),
    );
    const passes = groups.map((group) => read(dir, group, key + '.json'));
    assert.deepEqual(
      png.slice(2),
      passes.map((v) => v.png),
    );
    rows[key] = {
      passes,
      pairs: routes.map(([a, b]) => (png[a] === png[b] ? [] : differences(paths[a], paths[b]))),
    };
  }
  return { manifest, rows };
}

function check({ manifest, rows }) {
  assert.equal(manifest.version, '1.40.1');
  assert.deepEqual(Object.keys(rows).sort(), [...keys].sort());
  let max = 0,
    exact = 0,
    duplicates = 0;
  for (const key of keys) {
    const { passes, pairs } = rows[key];
    const old = previous.rows[key].main.passes;
    assert.equal(passes.length, 2);
    const png = [...old, ...passes].map((v) => v.png);
    for (const p of passes) {
      assert.deepEqual(p.build, identity(manifest));
      assert.deepEqual(p.referenceBuild, identity(previous.manifest));
      assert(
        p.files['index.html'] && Object.keys(p.files).some((f) => f.includes('vendor-rapier')),
      );
      assert(Object.keys(p.files).some((f) => /^assets\/index-.*\.js$/.test(f)));
      for (const [name, hash] of Object.entries(p.files))
        assert.equal(hash, manifest.files[name].sha256);
      for (const v of old)
        for (const name of [
          'key',
          'input',
          'trajectory',
          'camera',
          'vehicle',
          'backend',
          'scale',
          'calls',
          'triangles',
          'coverage',
          'phase',
          'traffic',
        ])
          assert.deepEqual(p[name], v[name], key + ' ' + name);
      max = Math.max(max, p.calls);
      assert(p.calls > 0 && p.calls <= 100);
    }
    assert.equal(pairs.length, routes.length);
    routes.forEach(([a, b], i) => {
      verifyOutside(pairs[i]);
      assert.equal(png[a] === png[b], pairs[i].length === 0);
      if (pairs[i].length) console.log(key, a, b, pairs[i].slice(0, 4));
    });
    if (png[0] === png[2]) exact++;
    if (png[2] === png[3]) duplicates++;
  }
  console.log({ cases: keys.length, exact, duplicates, max });
}
// Preserve the first comparison. Check the repeat made from the repository
// tapes independently against both original 1.39.0 PNGs before recording it.
function compareTapes(saved, replay) {
  assert.deepEqual(replay.manifest, saved.manifest);
  check(saved);
  check(replay);
  for (const key of keys)
    for (const row of replay.rows[key].passes)
      for (const field of ['files', 'reference'])
        assert.deepEqual(row[field], saved.rows[key].passes[0][field]);
}

if (!dir || argv[3] === '--check') {
  const saved = packed(archive);
  const replay = packed(published);
  compareTapes(saved, replay);
  if (dir) checkHashes(saved, replay);
} else {
  const result = capture(argv[3]);
  if (argv[4] === '--published') {
    compareTapes(packed(archive), result);
    save(published, result);
  } else {
    assert.equal(argv.length, 4);
    check(result);
    save(archive, result);
  }
}

function checkHashes(saved, replay) {
  // A new raster still needs a full pixel comparison with the original ZIP.
  assert.deepEqual(read(dir, 'candidate.json'), saved.manifest);
  assert.equal(file(dir, 'sample.zip'), saved.manifest.zip);
  for (const key of keys) {
    const prior = saved.rows[key].passes;
    const known = [...prior, ...replay.rows[key].passes, ...previous.rows[key].main.passes].map(
      (p) => p.png,
    );
    for (const group of groups) {
      const current = read(dir, group, key + '.json');
      assert.equal(current.png, file(dir, group, key + '.png'));
      assert(known.includes(current.png), 'New raster variant ' + key);
      const reference = prior[0];
      for (const name of [
        'key',
        'build',
        'referenceBuild',
        'input',
        'trajectory',
        'camera',
        'vehicle',
        'scale',
        'backend',
        'calls',
        'triangles',
        'coverage',
        'traffic',
        'phase',
        'files',
        'reference',
      ])
        assert.deepEqual(current[name], reference[name], key + ' ' + name);
    }
  }
  console.log('Verified both fresh captures against the archived production hashes');
}
