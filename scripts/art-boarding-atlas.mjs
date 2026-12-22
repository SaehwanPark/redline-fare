// Read the procedural texture only after the car has left the stop.
// Compare the five HUD images as a unit, with the original pose and clock.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { backends, file, read, sha } from './art-camera-views.mjs';

const roles = ['prior', 'live'];

// Keep one actual PNG per atlas. Two distinct atlases can produce
// identical drive images if all their changed texels are out of view.
export function textures(maps, dir) {
  const folder = 'docs/images/art/1.39.0/probes';
  if (dir) mkdirSync(folder, { recursive: true });
  const samples = new Map();
  for (const [i, pair] of maps.entries()) {
    for (const [j, group] of pair.entries()) {
      for (const [pass, { atlas }] of group.entries()) {
        assert.match(atlas, /^[0-9a-f]{64}$/);
        if (samples.has(atlas)) continue;
        const name = join(folder, 'hall-' + atlas.slice(0, 12) + '.png');
        if (dir) {
          const source = join(dir, 'ink', roles[j], String(pass + 1));
          copyFileSync(join(source, 'old-city-' + backends[i] + '-hall.png'), name);
        }
        assert.equal(file(name), atlas);
        samples.set(atlas, name);
      }
    }
  }
  let base;
  for (const [atlas, name] of samples) {
    const bytes = 2048 * 1536 * 4;
    const pixels = execFileSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-threads',
        '1',
        '-i',
        name,
        '-pix_fmt',
        'rgba',
        '-f',
        'rawvideo',
        '-',
      ],
      { maxBuffer: bytes + 1 },
    );
    assert.equal(pixels.length, bytes);
    base ??= pixels;
    let count = 0,
      peak = 0;
    for (let i = 0; i < bytes; i += 4) {
      if (base.readUInt32LE(i) === pixels.readUInt32LE(i)) continue;
      count++;
      for (let j = i; j < i + 4; j++) peak = Math.max(peak, Math.abs(base[j] - pixels[j]));
    }
    console.log('Hall texture', atlas.slice(0, 12), count, peak);
  }
}

export function mapTake(dir, api) {
  const name = 'old-city-' + api;
  const trace = read(dir, name + '.trace.json');
  const samples = read(dir, name + '.boarding.json').map(({ state, light }) => ({
    state,
    backend: light.backend,
    person: light.human?.changed ?? 0,
    png: file(dir, name + '-boarding-' + state.tick + '.png'),
  }));
  return { atlas: file(dir, name + '-hall.png'), trace, samples };
}

function compare(takes, source) {
  const seen = new Map();
  for (const { atlas, trace, samples } of takes) {
    assert.match(atlas, /^[0-9a-f]{64}$/);
    const original = source.find((r) => r.samples.every((s, i) => s.png === samples[i]?.png));
    assert(original, 'Unobserved pickup while reading the building map');
    assert.deepEqual(trace, original.trace);
    assert.equal(samples.length, 5);
    for (const [i, { changes, ...frame }] of original.samples.entries()) {
      assert(Array.isArray(changes));
      assert.deepEqual(samples[i], frame);
    }
    const pattern = original.samples.map((s) => s.changes);
    if (seen.has(atlas)) assert.deepEqual(seen.get(atlas), pattern);
    seen.set(atlas, pattern);
  }
  return seen;
}

// Compare changes from a common starting point. If the first exposure
// was the other recurring backdrop, offset is the measured 1.38.0 A→B
// transition. Compose it with B→current, checking the join at every pixel.
export function fromReference(pattern, offset) {
  if (!offset) return pattern;
  assert.equal(pattern.length, offset.length);
  return pattern.map((rows, i) => {
    const pixels = new Map(offset[i].map((row) => [row[0], row]));
    for (const current of rows) {
      const [p] = current;
      const prior = pixels.get(p);
      if (!prior) pixels.set(p, current);
      else {
        assert.deepEqual(prior.slice(4), current.slice(1, 4));
        const original = prior.slice(1, 4);
        const next = current.slice(4);
        if (isDeepStrictEqual(original, next)) pixels.delete(p);
        else pixels.set(p, [p, ...original, ...next]);
      }
    }
    return [...pixels.values()].sort((a, b) => a[0] - b[0]);
  });
}

export function hallAtlas(series, dir, offsets) {
  const build = series.all[0][0].trace.build;
  const retired = build.revision === '31f17fa300db2cb86ab7d351d50038f8f52573f5';
  const length = retired ? 12 : 24;
  if (dir)
    series.maps = backends.map((api) =>
      roles.map((role) =>
        Array.from({ length }, (_, i) => mapTake(join(dir, 'ink', role, String(i + 1)), api)),
      ),
    );
  assert.equal(series.maps.length, 2);
  assert.equal(offsets.length, 2);
  if (!retired) textures(series.maps, dir);
  for (const [i, api] of backends.entries()) {
    const pair = series.maps[i];
    assert.equal(pair.length, 2);
    for (const takes of pair) assert.equal(takes.length, length);
    const prior = compare(pair[0], series.prior[i]);
    const live = compare(pair[1], series.all[i]);
    // Choose the same reference texture for the two builds. An atlas
    // can have different pixels outside the driver's field of view.
    const common = [...prior.keys()].filter((k) => live.has(k));
    assert(common.length > 0);
    const groups = new Set();
    for (const id of common) {
      const previous = prior.get(id),
        current = fromReference(live.get(id), offsets[i]);
      assert(
        isDeepStrictEqual(previous, current),
        'Unexpected pickup colours with the same hall map',
      );
      groups.add(sha(JSON.stringify(previous)));
    }
    if (!retired || api === 'webgl2')
      assert(groups.size >= 2, 'Both original ' + api + ' backgrounds must recur');
    console.log(api, 'hall textures', common.length, 'shared,', groups.size, 'display patterns');
  }
}
