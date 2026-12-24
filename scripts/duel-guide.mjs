import assert from 'node:assert/strict';
import { evidence } from './competition-evidence.mjs';

evidence('duel-guide', (data) => {
  const { seed, rows } = data['guide-laps'];
  assert.equal(seed, 731);
  assert.equal(rows.length, 96);
  const groups = new Map(),
    errors = [],
    lead = [];
  let ticks = 0;
  for (const row of rows) {
    const { result: r, id, marks } = row;
    assert.deepEqual(row.before, r);
    for (const hash of [r.inputs, r.path, r.lap, r.ghost]) assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(r.off + r.hits, 0);
    assert(r.time > 60 && r.time * 120 < r.ticks && r.maxSide < 1);
    assert.deepEqual(
      marks.map((m) => m.s),
      id === 'gp' ? [643, 3427, 4566] : [635, 3645, 5732],
    );
    ticks += r.ticks;
    for (const m of marks) {
      assert(m.kmh > m.target && m.target > 0 && m.braking > 0 && m.warning >= m.braking);
      errors.push(Math.abs(m.actual - m.target));
      lead.push(m.warning - m.braking);
    }
    const series = groups.get(r.key) ?? [];
    series.push(row);
    groups.set(r.key, series);
  }
  assert.equal(groups.size, 32);
  for (const group of groups.values()) {
    assert.deepEqual(
      group.map((r) => r.pace),
      ['safe', 'sport', 'limit'],
    );
    for (let i = 1; i < 3; i++) {
      const a = group[i - 1],
        b = group[i];
      assert(a.result.time > b.result.time);
      assert(a.marks.every((m, j) => m.target < b.marks[j].target));
      assert(a.marks[0].warning > b.marks[0].warning);
    }
  }
  for (const id of ['gp', 'south']) {
    assert.equal(new Set(rows.filter((r) => r.id === id).map((r) => r.model)).size, 13);
  }
  assert(Math.max(...errors) <= 2);
  for (const backend of ['webgpu', 'webgl2']) {
    const ui = data[backend + '-guide'];
    assert.equal(ui.backend, backend);
    assert.deepEqual(
      ui.rows.map((r) => r.language),
      ['ko', 'en'],
    );
    for (const row of ui.rows) {
      for (const menu of ['solo', 'drill', 'battle', 'race'])
        assert(row[menu].every((n) => n <= 1));
      assert.equal(row.restored, 'limit');
      assert.deepEqual(row.errors, []);
    }
  }
  console.log({
    laps: rows.length,
    ticks,
    corners: errors.length,
    worstKmh: +Math.max(...errors).toFixed(2),
    meanKmh: +(errors.reduce((a, b) => a + b) / errors.length).toFixed(2),
    leadMetres: [Math.min(...lead), Math.max(...lead)].map((n) => +n.toFixed(2)),
    maxSide: Math.max(...rows.map((r) => r.result.maxSide)),
  });
});
