// Hold the procedural texture constant through a complete pickup, then
// restore the original. Keep these interventions separate from untouched
// launches. The comparison uses the full five-frame sequence on both APIs.
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { mapTake } from './art-boarding-atlas.mjs';
import { backends, file, read } from './art-camera-views.mjs';

export const keys = ['6feea3db7415', 'ddd92a38bf6b'];
const order = ['21', '11', '11', '21', '21', '21', '11', '22'];
export const digests = [
  '014854caf1cebf0c9d5c0c8dadf6145f8f01c79e31c5e557c43c5d51b3c63c61',
  '756458dae3ccbadf01aa92ca5f7cd9bc479be76e4299338e807682d3b9fe5d55',
];
const image = (prefix) => file('docs/images/art/1.39.0/probes/hall-' + prefix + '.png');

export function orderedTakes(dir) {
  const folder = join(dir, 'mapped');
  const sessions = readdirSync(folder).filter((s) => /^run\d+$/.test(s));
  let origin;
  return sessions.map((_, i) => {
    const root = join(folder, 'run' + (i + 1));
    assert.equal(readdirSync(root).filter((k) => /^\d+$/.test(k)).length, order.length);
    return order.map((_, j) => {
      const take = join(root, String(j + 1));
      return backends.map((api) => {
        const name = join(take, 'old-city-' + api);
        const ms = (suffix) => Math.round(statSync(name + suffix).mtimeMs);
        origin ??= ms('.png');
        return {
          start: ms('.png') - origin,
          end: ms('-boarding-846.png') - origin,
          initial: file(name + '.png'),
          generated: file(name + '-native.png'),
          decoded: read(name + '-maps.json'),
          ...mapTake(take, api),
        };
      });
    });
  });
}

function equivalent(take, plain) {
  return (
    isDeepStrictEqual(take.samples, plain.samples) && isDeepStrictEqual(take.trace, plain.trace)
  );
}

export function verifyOrder(ordered, maps, target, native) {
  const sources = keys.map(image);
  assert(ordered.length >= 2);
  let last = 0;
  const counts = [0, 0, 0, 0];
  for (const [i, row] of native[0].entries()) {
    const pair = [row, native[1][i]].map((r, api) => {
      const matched = maps[api][1].find((sample) => equivalent(sample, r));
      return matched ? sources.indexOf(matched.atlas) : -1;
    });
    if (!pair.includes(-1)) counts[pair[0] + 2 * pair[1]]++;
  }
  // Each API combination, including B/B, must also occur naturally on
  // more than one independent launch, at all five poses in the same run.
  assert(counts.every((n) => n >= 2));
  for (const sequence of ordered) {
    assert.equal(sequence.length, order.length);
    for (const [i, pair] of sequence.entries()) {
      assert.equal(pair.length, 2);
      for (const [b, sample] of pair.entries()) {
        const { start, end, initial, generated, decoded, ...take } = sample;
        assert(
          Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= last && end > start,
        );
        last = end;
        assert.deepEqual(decoded, digests);
        assert.equal(take.atlas, sources[Number(order[i][b]) - 1]);
        const observed = maps[b][1];
        assert(observed.some((s) => s.atlas === generated && s.samples[0].png === initial));
        assert(observed.some((s) => isDeepStrictEqual(s, take)));
        assert(equivalent(take, target[b][i]), 'Unexpected boarding order or incomplete pickup');
      }
    }
  }
  assert.equal(ordered[0][0][0].start, 0);
  console.log(
    'Unmodified paired launches by background',
    counts,
    'ordered controls',
    ordered.length,
  );
}
