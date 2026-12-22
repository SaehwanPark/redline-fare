// Swap only the map on the same mesh without advancing the input clock.
// The read-frequent canvas is a rejected control. It must never be used
// to predict the accepted HUD, even where it happens to agree.
import assert from 'node:assert/strict';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { file, read, backends } from './art-camera-views.mjs';
import { mapTake } from './art-boarding-atlas.mjs';
import { digests, keys } from './art-boarding-maps.mjs';
import { differences, verifyOutside } from './art-pixel-changes.mjs';

const methods = ['map-swap', 'map-canvas', 'map-confirm'];
const readback = [
  '751c70e68f307b8a5e78471f6a9130f7648bc1fc6ea5cbe6791c46cf960abdb1',
  '354c82ac42d1fbf842463ff76e9d4261794d74ed1644b427647884f85d960947',
];
const roles = ['prior', 'live'];
const priorImage = (hash) =>
  'docs/images/art/1.39.0/probes/old-street-' + hash.slice(0, 16) + '.png';

export function changesAtRest(dir, maps) {
  return methods.map((method) =>
    backends.map((api, b) =>
      roles.map((role, i) => {
        const root = join(dir, method, role);
        const base = join(root, 'old-city-' + api + '-boarding-');
        const take = mapTake(root, api);
        const views = take.samples.map(({ state }, t) =>
          ['0', '1', '2', '3', 'reset'].map((pass, j) => {
            const name = base + state.tick + '-map-' + pass + '.png';
            const hash = file(name);
            const id = j === 4 ? take.atlas : keys[j % 2];
            const reference = maps[b][i].findIndex((s) => s.atlas.startsWith(id));
            assert(reference >= 0);
            const original = maps[b][i][reference].samples[t].png;
            if (hash === original) return { hash };
            const source = join(
              dir,
              'ink',
              role,
              String(reference + 1),
              'old-city-' + api + '-boarding-' + state.tick + '.png',
            );
            assert.equal(file(source), original);
            if (method !== 'map-swap') {
              assert.equal(
                role,
                'prior',
                'A live hall swap must reproduce all five complete frames',
              );
              copyFileSync(source, priorImage(original));
              copyFileSync(name, priorImage(hash));
            }
            return { hash, delta: differences(source, name) };
          }),
        );
        return { take, views, decoded: read(base + '410-maps.json') };
      }),
    ),
  );
}

export function verifySwaps(swaps, maps, isolation) {
  assert.equal(swaps.length, methods.length);
  const errors = [0, 0, 0];
  let max = 0;
  for (const [m, trial] of swaps.entries()) {
    assert.equal(trial.length, 2);
    for (const [b, pair] of trial.entries()) {
      assert.equal(pair.length, 2);
      for (const [i, sample] of pair.entries()) {
        const { take, views, decoded } = sample;
        const history = maps[b][i];
        assert.deepEqual(decoded, m ? digests : readback);
        assert.deepEqual(
          take,
          history.find((v) => v.atlas === take.atlas),
        );
        assert.equal(views.length, 5);
        for (const [t, row] of views.entries()) {
          assert.equal(row.length, 5);
          for (const [p, result] of row.entries()) {
            const id = p === 4 ? take.atlas : keys[p % 2];
            const expected = history.find((v) => v.atlas.startsWith(id)).samples[t].png;
            if (result.hash === expected) {
              assert.deepEqual(result, { hash: expected });
              continue;
            }
            assert.match(result.hash, /^[a-f0-9]{64}$/);
            errors[m]++;
            if (!m) {
              assert(result.delta.length > 0);
              verifyOutside(result.delta);
              max = Math.max(max, result.delta.length);
              continue;
            }
            // Two observations in the older release match the same
            // pair of paving samples when the street layer is absent.
            assert.deepEqual([b, i, t], [0, 0, 0], 'Unexpected hall control difference');
            assert.equal(file(priorImage(expected)), expected);
            assert.equal(file(priorImage(result.hash)), result.hash);
            const change = differences(priorImage(expected), priorImage(result.hash));
            assert.deepEqual(change, result.delta);
            const test = isolation[b][0][i];
            assert.deepEqual(
              change,
              test.points
                .slice(0, 2)
                .map(([x, y], n) => [
                  y * 1280 + x,
                  ...test.before[0][n].slice(0, 3),
                  ...test.street[0][n].slice(0, 3),
                ]),
            );
            for (const pixels of test.layers[1])
              assert.deepEqual(pixels.slice(0, 2), test.street[0].slice(0, 2));
          }
        }
      }
    }
  }
  console.log('Hall control differences out of 100 per session', errors, 'CPU peak count', max);
  assert(errors[0] > 0);
}
