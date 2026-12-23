import assert from 'node:assert/strict';
import { evidence, budget, controls } from './competition-evidence.mjs';

evidence('battles', (data) => {
  let count = 0,
    contacts = 0,
    ticks = 0,
    maxStop = 0;
  const inspect = (r, leader) => {
    assert.equal(r.leader, leader);
    assert.equal(r.result, 'swap');
    assert.equal(r.times[1 - leader] - r.times[leader], 120);
    assert.equal(r.speeds[0], r.speeds[1]);
    assert.equal(r.ticks, Math.ceil(r.finish[leader]));
    assert(r.finish[leader] > r.times[leader]);
    assert(r.maxStop < 1200);
    for (const slot of [0, 1]) {
      const gates = r.gateLog.filter(([, i]) => slot === i);
      assert.equal(gates[0][0], Math.ceil(r.times[slot]));
      assert(gates.every(([t, , gate], j) => gate === j + 1 && t > (gates[j - 1]?.[0] ?? 0)));
    }
    assert.equal(r.gateLog.at(-1)[0], r.ticks);
  };
  for (const id of ['gp', 'north', 'south']) {
    for (const section of [0, 1, 2, 3])
      for (const leader of [0, 1])
        for (const seed of [26001, 26002, 26003]) {
          const x = data['battles/' + [id, section, leader, seed].join('-')];
          assert.deepEqual(
            [x.id, x.section, x.leader, x.seed, x.rounds.length],
            [id, section, leader, seed, 1],
          );
          assert.match(x.history, /^[a-f0-9]{64}$/);
          assert.match(x.input, /^[a-f0-9]{64}$/);
          const r = x.rounds[0];
          inspect(r, leader);
          ticks += r.ticks;
          maxStop = Math.max(maxStop, r.maxStop);
          contacts += r.contacts.length;
          count++;
        }
    const moves = data.moves.reports.filter((r) => r.id === id);
    assert.equal(moves.length, 4);
    const [ai, player, classic, breakaway] = moves;
    for (const r of [ai, player]) {
      assert.equal(r.winner, 1 - r.leader);
      assert.equal(r.decision, 'pass');
      assert.equal(r.clear, 120);
      assert.equal(r.contacts.length, 0);
    }
    assert.deepEqual([ai.winner, player.winner, classic.winner, breakaway.winner], [1, 0, -1, 1]);
    assert.equal(classic.decision, 'swap');
    assert.equal(breakaway.decision, 'breakaway');
    assert.equal(breakaway.ticks - classic.ticks, 360);
    assert.deepEqual(classic.finish, breakaway.finish);
  }
  const { swaps } = data;
  assert.equal(swaps.rounds.length, 100);
  const energy = swaps.rounds[0].energy;
  assert(energy[1] > energy[0] && energy[0] > 0);
  for (const [i, r] of swaps.rounds.entries()) {
    inspect(r, i % 2);
    assert.equal(r.round, i + 1);
    assert.deepEqual(r.energy, i % 2 ? [energy[1], energy[0]] : energy);
    assert.equal(r.contacts.length, 0);
  }
  assert.deepEqual([swaps.after, swaps.retire], [101, 1]);
  console.log({ count, ticks, contacts, maxStop, energy });
  for (const backend of ['webgpu', 'webgl2']) {
    controls(data[backend + '-battle'].rows);
    const perf = data['budget/' + backend];
    assert(perf.summary.battle);
    assert.deepEqual(perf.summary.opening, [0, 120]);
    budget(perf, backend);
  }
});
