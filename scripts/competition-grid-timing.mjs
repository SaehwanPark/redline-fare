import assert from 'node:assert/strict';
import { evidence, budget } from './competition-evidence.mjs';

const root = process.argv[2];
const sizes = process.argv.length > 3 ? process.argv.slice(3).map(Number) : [2, 4, 6, 8];
for (const size of sizes) {
  assert([2, 4, 6, 8].includes(size));
  const folder = ['two', 'four', 'six', 'eight'][size / 2 - 1];
  evidence(
    'grid-' + size,
    (data) => {
      for (const night of [false, true])
        for (const backend of ['webgpu', 'webgl2']) {
          const p = data[(night ? 'night/' : '') + 'budget/' + backend];
          const s = p.summary;
          assert.equal(s.grid, size);
          assert.equal(s.night, night);
          assert.equal(s.battle, false);
          assert.deepEqual(s.opening, Array(size).fill(0));
          assert.deepEqual(s.cars, Array(size).fill(s.ticks));
          assert(s.panMin < -0.5 && s.panMax > 0.5);
          assert(s.metres > 4000);
          budget(p, backend);
        }
    },
    root && root + '/' + folder,
  );
}
