import assert from 'node:assert/strict';
import { evidence, controls } from './competition-evidence.mjs';

evidence('duel-finish', ({ moves, swaps, 'webgpu-battle': webgpu, 'webgl2-battle': webgl2 }) => {
  const { reports } = moves;
  assert.equal(reports.length, 18);
  let ticks = 0;
  for (const id of ['gp', 'north', 'south']) {
    const course = reports.filter((r) => r.id === id);
    for (const [leader, slow] of [
      [0, true],
      [1, false],
      [1, true],
    ]) {
      const pair = course.filter((r) => r.leader === leader && r.slow === slow);
      assert.deepEqual(
        pair.map((r) => r.rule),
        ['classic', 'breakaway'],
      );
      assert.deepEqual(pair[0].finish, pair[1].finish);
      assert.equal(pair[0].hash, pair[1].hash);
      for (const r of pair) {
        assert.equal(r.seed, 71);
        assert.deepEqual(r.contacts, []);
        assert.equal(r.finish.length, 2);
        assert(Math.min(...r.finish) > 0);
        assert.equal(r.ticks, Math.ceil(Math.max(...r.finish)));
        assert.equal(r.log.at(-1)[0], r.ticks);
        if (slow && leader) {
          assert.equal(r.firstPass, -1);
          assert(r.finish[0] - r.finish[1] >= 360);
          assert.equal(r.decision, r.rule === 'classic' ? 'swap' : 'breakaway');
          assert.equal(r.winner, r.rule === 'classic' ? -1 : 1);
        } else {
          assert(r.firstPass > 0 && r.firstPass < Math.min(...r.finish));
          assert(r.finish[1 - leader] < r.finish[leader]);
          assert.equal(r.decision, 'pass');
          assert.equal(r.winner, 1 - leader);
        }
        ticks += r.ticks;
      }
    }
  }
  const { rounds } = swaps;
  assert.equal(rounds.length, 100);
  const energy = rounds[0].energy;
  assert(energy[1] > energy[0] && energy[0] > 0);
  for (const [i, r] of rounds.entries()) {
    assert.equal(r.leader, i % 2);
    assert.deepEqual(r.energy, i % 2 ? [energy[1], energy[0]] : energy);
    assert(Math.min(...r.finish) > 0);
    assert.equal(r.ticks, Math.ceil(Math.max(...r.finish)));
    assert.equal(r.result, 'swap');
    assert.deepEqual(r.contacts, []);
  }
  assert.equal(swaps.after, 101);
  for (const ui of [webgpu, webgl2]) controls(ui.rows);
  assert.deepEqual([webgpu.backend, webgl2.backend], ['webgpu', 'webgl2']);
  console.log({
    ticks,
    swaps: rounds.length,
    swapTicks: rounds.reduce((n, r) => n + r.ticks, 0),
    energy,
    chrome: webgpu.chrome,
  });
});
