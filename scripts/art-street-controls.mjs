// Cross-version street controls. Inspect what the foreground used to
// occlude on the original ZIP as well as on the new ZIP.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { packed } from './art-water-strikes.mjs';

export function isolate(dir, capture) {
  return {
    before: capture(join(dir, 'streets-before')),
    after: capture(dir),
  };
}

export function matchControl(pair, current, name) {
  const { before, after } = pair;
  const previous = packed('docs/metrics/1.38.0-' + name + '.json.gz').current;
  assert.equal(
    previous.manifest.zip,
    '504f56cb89b0e963b4e163a3b899eddf6709db04085a69abc776fbb7014a19ce',
  );
  assert.deepEqual(before.manifest, previous.manifest);
  assert.deepEqual(after.manifest, current.manifest);
  const sky = name === 'skyline';
  const list = sky ? 'frames' : 'rows';
  const fixed = sky ? ['state', 'displayed', 'frame'] : ['tick', 'pos', 'speed', 'view'];
  for (const [batch, reference] of [
    [before, previous],
    [after, current],
  ]) {
    assert.equal(batch.views.length, reference.views.length);
    for (const [index, view] of batch.views.entries()) {
      const ref = reference.views[index];
      const fields = sky
        ? ['key', 'chrome', 'seed', 'settings', 'approach', 'warnings']
        : ['id', 'chrome', 'build', 'walls', 'input'];
      for (const key of fields) assert.deepEqual(view[key], ref[key]);
      assert.deepEqual(view.responses.files, ref.responses.files);
      assert.equal(view[list].length, ref[list].length);
      for (const [i, row] of view[list].entries()) {
        const refRow = ref[list][i];
        for (const field of [...fixed, 'scale', 'backend', 'calls'])
          assert.deepEqual(row[field], refRow[field]);
        assert.equal(refRow.street, undefined);
        assert.equal(row.street.length, 17);
        assert(row.street.every((flag) => typeof flag === 'boolean'));
        assert.deepEqual(row.street, before.views[index][list][i].street);
        if (sky) {
          for (const field of ['gl', 'split', 'count']) assert.deepEqual(row[field], refRow[field]);
          const old = before.views[index].frames[i];
          // Exact restoration includes the texture boundaries and water.
          for (const label of ['full', 'hidden', 'noCity', 'noSteel', 'again'])
            assert.equal(row.images[label], old.images[label]);
          assert.deepEqual(row.deltas, old.deltas);
        } else {
          assert(row.street.every(Boolean));
          assert(row.delta.length === 4 && row.delta.every((n) => n >= 0 && n <= 128));
          for (const key of ['full', 'wallsOnly', 'again'])
            assert.equal(row.images[key], row.images.upper);
        }
      }
    }
  }
}
