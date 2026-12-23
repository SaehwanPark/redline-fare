import assert from 'node:assert/strict';
import { evidence, budget, controls } from './competition-evidence.mjs';

evidence('live', (data) => {
  const cars =
    'ff_compact ff_exec fr_coupe fr_grand awd_hatch awd_rally rr_targa rr_classic gt2 gt3 idr one evo'.split(
      ' ',
    );
  let maxStop = 0,
    n = 0,
    ticks = 0;
  for (const id of ['gp', 'north', 'south']) {
    for (const car of cars)
      for (const seed of [26001, 26002, 26003]) {
        const r = data['pairs/' + [car, id, seed].join('-')];
        assert.deepEqual([r.car, r.id, r.seed], [car, id, seed]);
        assert.match(r.input, /^[0-9a-f]{64}$/);
        assert.match(r.history, /^[0-9a-f]{64}$/);
        assert.equal(r.contacts.length, 0);
        assert(r.maxStop < 1200);
        maxStop = Math.max(maxStop, r.maxStop);
        for (const slot of [0, 1]) {
          const gates = r.log.filter(([, i, g]) => i === slot && g >= 0);
          assert.equal(gates.length, r.gates[slot]);
          assert(
            gates.length > 0 &&
              gates.every(([t, , g], i) => g === i && t > (gates[i - 1]?.[0] ?? 0)),
          );
          assert(r.finish[slot] >= gates.at(-1)[0]);
        }
        n++;
        ticks += Math.max(...r.finish);
      }
    for (const name of ['left', 'right', 'follow', 'brake', 'rear', 'spin', 'tiles']) {
      const r = data.incidents.reports.find((r) => r.id === id && r.name === name);
      const expected = name === 'rear' ? 1 : 0;
      assert.deepEqual([r.impact, r.pairs, ...r.collisions], Array(4).fill(expected));
      assert(r.maxAir <= 1 && r.overlap < 0.025);
      if (name === 'left' || name === 'right') assert.equal(r.pass, name === 'left' ? -1 : 1);
      if (name === 'follow') assert.deepEqual(r.lanes, ['follow']);
      if (name === 'spin') assert(r.reentry > 0 && r.reentry < 600);
      if (name === 'brake') assert.equal(r.braking, r.n);
      if (name === 'tiles') assert(Math.min(...r.cells) >= 7);
    }
  }
  assert.equal(data.incidents.reports.length, 21);
  console.log({ n, maxStop, ticks });
  for (const backend of ['webgpu', 'webgl2']) {
    const rows = data[backend + '-live'].rows;
    controls(rows);
    for (const r of rows) assert(r.quota && r.requests === 0 && r.speed > 4);
    const perf = data['budget/' + backend];
    budget(perf, backend);
    assert(perf.summary.panMin < -0.5 && perf.summary.panMax > 0.5);
  }
});
