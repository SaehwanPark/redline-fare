// Inspect the first two sets separately from the two complete passing
// replays. The rejected side image and every shadow-toggle colour are
// retained. Neither result can replace a car in a subsequent set.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file, sha } from './art-camera-views.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';
import { packed } from './art-water-strikes.mjs';
import { frame } from './art-sheets.mjs';

const images = 'docs/images/art/1.39.0/probes';
const target = 'awd_hatch-webgpu';
const sign = target + '-title';
const preview = (key) => join(images, 'sign-' + key + '.png');
const first = ['streets-before', ''];
const side = (item) => item.frames[0].sides.find((s) => s.sign === -1);
const sum = (x) => sha(JSON.stringify(x));

// Use a canonical order. The menu itself is a separate HUD check. The
// actual wheel inspections are full 1280x720 renderer captures.
function fingerprint(row) {
  return sum({
    key: row.key,
    chrome: row.chrome,
    seed: row.seed,
    version: row.version,
    revision: row.revision,
    zip: row.zip,
    // Parallel requests can complete in either order. Hash every path and value.
    files: Object.keys(row.responses.files)
      .sort()
      .map((path) => [path, row.responses.files[path]]),
    frames: row.frames.map(({ view, render, physics, pose, positions, sides }) => ({
      view,
      render,
      physics,
      pose,
      positions,
      sides: sides.map(({ sign, refs, changes, peak, sha }) => ({
        sign,
        refs,
        changes,
        peak,
        sha,
      })),
    })),
  });
}
function raw(base, i, j) {
  const item = globalThis.structuredClone(base[i][j]);
  for (const [k, f] of item.frames.entries()) {
    for (const [n, s] of f.sides.entries()) {
      const patch = base[0][j].frames[k].sides[n].patch;
      s.changes = [...patch, ...s.outside].sort((a, b) => a[0] - b[0]);
      assert.equal(sum(s.changes), s.digest);
    }
  }
  return item;
}

function collect(dir, key) {
  const item = packed(join(dir, key + '.json.gz'));
  assert.equal(item.key, key);
  for (const view of item.frames) {
    const base = join(dir, key + '-' + view.view);
    assert.equal(file(base + '.png'), view.image);
    for (const s of view.sides) assert.equal(file(base + '-' + s.sign + '.png'), s.sha);
  }
  return { digest: fingerprint(item), menu: item.frames.map((f) => f.image) };
}

function street(dir, base) {
  const original = base.map((items, i) =>
    items.map(({ key }) => collect(join(dir, first[i], 'parked-isolated'), key)),
  );
  const dest = join(dir, 'parked-isolated');
  const name = sign + '--1.png';
  const rejected = side(packed(join(dest, target + '.json.gz')));
  mkdirSync(images, { recursive: true });
  const sample = join(dir, 'tyre-check', '1', '1.39.0', 'parked-isolated', name);
  copyFileSync(join(dest, name), preview('initial'));
  copyFileSync(sample, preview('repeat'));
  const probes = base.map((items, i) =>
    Array.from({ length: 6 }, (_, j) => {
      const source = join(dir, 'awning-check', String(j + 1), items[0].version, 'parked-isolated');
      const record = collect(source, target);
      const print = (label) => file(source, sign + '-' + label + '.png');
      if (!i && !j) {
        copyFileSync(join(source, sign + '-bare.png'), preview('hidden'));
        copyFileSync(join(source, sign + '-uncovered.png'), preview('uncovered'));
      }
      return {
        ...record,
        atlas: print('signs'),
        bare: print('bare'),
        uncovered: print('uncovered'),
        restored: print('restored'),
      };
    }),
  );
  return { original, rejected, probes, digest: sum([original, rejected, probes]) };
}

function lettering(firstSide, repeated, hidden, uncovered) {
  const changed = differences(preview('initial'), preview('repeat'));
  assert.equal(firstSide.sha, file(preview('initial')));
  assert.equal(repeated.sha, file(preview('repeat')));
  assert.deepEqual(firstSide.refs, repeated.refs);
  assert.equal(firstSide.sign, repeated.sign);
  if (firstSide.sha === repeated.sha) {
    assert.deepEqual(firstSide.changes, repeated.changes);
    return 0;
  }
  // The exact first pair must still fail the original comparison.
  assert.throws(() => verifyOutside(changed), assert.AssertionError);
  assert.equal(changed.length, 12);
  const indices = new Set(changed.map(([i]) => i));
  assert.deepEqual(
    firstSide.changes.filter(([i]) => indices.has(i)),
    changed,
  );
  assert.deepEqual(
    firstSide.changes.filter(([i]) => !indices.has(i)),
    repeated.changes,
  );
  const letters = [],
    canopy = [];
  let peak = 0;
  for (const [i, r, g, b, x, y, z] of changed) {
    const col = i % 1280,
      row = Math.floor(i / 1280);
    assert(col >= 1201 && col <= 1243 && row >= 260 && row <= 262);
    const pixel = (raster) => [...raster.subarray(3 * i, 3 * i + 3)];
    const bare = pixel(hidden);
    assert.notDeepEqual(pixel(uncovered), bare);
    assert.notDeepEqual(pixel(uncovered), [x, y, z]);
    if (bare[0] === x && bare[1] === y && bare[2] === z) canopy.push(col);
    else letters.push(col);
    peak = Math.max(peak, Math.abs(54 * (r - x) + 183 * (g - y) + 19 * (b - z)) / 256);
  }
  assert.deepEqual(letters, [1234, 1235, 1212, 1213, 1218, 1219]);
  assert.deepEqual(canopy, [1240, 1241, 1242, 1243, 1223, 1201]);
  assert.equal(peak, 2.07421875);
  assert.equal(firstSide.peak, peak);
  return indices.size;
}

function checkRecord(record, expected) {
  assert.equal(record.digest, fingerprint(expected), expected.version + ' ' + expected.key);
  assert.equal(record.menu.length, 2);
  for (const image of record.menu) assert.match(image, /^[0-9a-f]{64}$/);
}

export function signing(data, dir) {
  const base = data.isolated;
  if (dir) data.lettering = street(dir, base);
  const { original, rejected, probes, digest } = data.lettering;
  assert.equal(digest, sum([original, rejected, probes]));
  const hidden = frame(preview('hidden'), 'null');
  const bare = file(preview('hidden'));
  const uncovered = frame(preview('uncovered'), 'null');
  const clear = file(preview('uncovered'));
  assert.notEqual(bare, clear);
  assert.notEqual(bare, rejected.sha);
  assert.deepEqual(
    original.map((r) => r.length),
    [16, 16],
  );
  assert.deepEqual(
    probes.map((r) => r.length),
    [6, 6],
  );
  const sheet = probes[0][0].atlas;
  assert.match(sheet, /^[0-9a-f]{64}$/);
  let checks = 0,
    unmatched = 0;
  for (const [i, items] of base.entries()) {
    for (const [j, item] of items.entries()) {
      const source = raw(base, i, j);
      if (item.key === target) {
        const repeated = side(source);
        assert.equal(repeated.sha, file(preview('repeat')));
        assert.notEqual(repeated.sha, bare);
        for (const probe of probes[i]) {
          checkRecord(probe, source);
          assert.equal(probe.atlas, sheet);
          assert.equal(probe.bare, bare);
          assert.equal(probe.uncovered, clear);
          assert.equal(probe.restored, repeated.sha);
          checks++;
        }
        if (i === 1) {
          unmatched = lettering(rejected, repeated, hidden, uncovered);
          Object.assign(repeated, rejected);
        }
      }
      checkRecord(original[i][j], source);
    }
  }
  assert.equal(checks, 12);
  console.log('Initial isolate', unmatched, 'sign and canopy pixels. Controls', checks, sheet);
}
