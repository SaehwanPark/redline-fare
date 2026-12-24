import assert from 'node:assert/strict';
import { evidence, controls } from './competition-evidence.mjs';

evidence('duel-roster', (data) => {
  const { rows } = data.roster;
  assert.equal(rows.length, 40);
  const levels = ['Rookie', 'Club', 'Pro', 'Expert'];
  for (let i = 0; i < 5; i++) {
    const group = rows.slice(i * 8, i * 8 + 8);
    const first = group[0];
    assert.equal(first.opponent.kind, ['oneMake', 'class', 'open', 'open', 'random'][i]);
    for (const [j, r] of group.entries()) {
      assert.deepEqual(r.cars, first.cars);
      assert.deepEqual(r.opponent, first.opponent);
      assert.equal(r.seed, r.opponent.seed ?? 71);
      assert.equal(r.leader, j % 2);
      assert.equal(r.level, levels[Math.floor(j / 2)]);
      assert.equal(r.clearance, r.cars[0].half + r.cars[1].half);
      assert.equal(r.hits, 0);
      assert(r.start[r.leader] < r.start[1 - r.leader]);
      assert(r.finish.every((t, k) => t > r.start[k]));
      assert.match(r.history, /^[a-f0-9]{64}$/);
      assert.match(r.input, /^[a-f0-9]{64}$/);
      assert.equal(r.verdict, i === 4 && j % 2 ? 'pass' : 'swap');
      if (i === 0) assert.deepEqual(...r.cars);
      if (i === 1) assert(r.cars.every((c) => c.mode === 'Sport'));
      if (j > 1) assert(r.finish[1] < group[j - 2].finish[1]);
    }
  }
  assert.equal(data.moves.reports.length, 18);
  for (const r of data.moves.reports) {
    assert.equal(r.ticks, Math.ceil(Math.max(...r.finish)));
    assert(Math.min(...r.finish) > 0);
    assert.deepEqual(r.contacts, []);
  }
  const rivals = data['rivals-71'].attempts;
  assert.equal(rivals.length, 30);
  for (const r of rivals) {
    assert.equal(r.result.winner, r.win ? 0 : 1);
    assert(Math.min(...r.finish) > 0);
    assert.equal(r.cleared, r.rival + Number(r.win));
  }
  for (const b of ['webgpu', 'webgl2']) {
    const ui = data[b + '-battle'].rows;
    controls(ui);
    assert.equal(new Set(ui.map((r) => r.level)).size, 4);
    assert.equal(new Set(ui.map((r) => r.format)).size, 4);
    assert(ui.find((r) => r.format === 3).draw.length);
  }
  console.log({
    pairs: rows.length,
    exchanges: rows.filter((r) => r.verdict === 'swap').length,
    rivals: rivals.length,
    ticks: rows.reduce((sum, r) => sum + Math.ceil(Math.max(...r.finish)), 0),
  });
});
