import assert from 'node:assert/strict';

export const models =
  'ff_compact ff_exec fr_coupe fr_grand awd_hatch awd_rally rr_targa rr_classic gt2 gt3 idr one evo'.split(
    ' ',
  );
export const seeds = [26001, 26002, 26003];
export const laps = { gp: 3, north: 1, south: 2 };
export const tracks = Object.keys(laps);
const perLap = { gp: 101, north: 406, south: 151 };

export function raceLog(r, id, count, seed, size) {
  assert.deepEqual([r.id, r.laps, r.seed, r.rank.length], [id, count, seed, size]);
  assert((size === 1 || r.clearance > 0) && r.maxStop < 1200);
  assert.match(r.input, /^[a-f0-9]{64}$/);
  assert.match(r.history, /^[a-f0-9]{64}$/);
  assert.equal(r.ticks, Math.ceil(Math.max(...r.finish)));
  assert.deepEqual(r.ranks.at(-1).slice(1), r.rank);
  const limit = perLap[id] * count + 1;
  assert.equal(r.gates.length, size * limit);
  let drift = 0;
  for (let j = 0; j < size; j++) {
    const events = r.gates.filter(([, slot]) => slot === j);
    assert.equal(events.length, limit);
    assert(events.every(([t, , gate], i) => gate === i + 1 && t > (events[i - 1]?.[0] ?? 0)));
    const lines = r.lines[j];
    assert.equal(lines.length, count + 1);
    for (const [i, line] of lines.entries())
      assert.equal(Math.ceil(line), events[i * perLap[id]][0]);
    const time = lines.at(-1);
    drift = Math.max(drift, Math.abs(time - r.finish[j]));
    assert.equal(r.rank[j], 1 + r.lines.filter((l) => l.at(-1) < time).length);
    const energy = r.energy[j];
    if (energy.length) {
      const capacity = ([, left, used, regen, heat]) => left + used - regen + heat;
      assert.deepEqual(
        energy.map(([t]) => t),
        lines,
      );
      for (const [i, row] of energy.entries()) {
        assert(row[1] >= 0 && row[1] <= capacity(energy[0]) + 1e-6);
        assert(Math.abs(capacity(row) - capacity(energy[0])) < 1e-6);
        if (i) for (const k of [2, 3, 4]) assert(row[k] >= energy[i - 1][k]);
      }
    }
  }
  assert(drift < 1e-5);
  const pairs = new Set();
  for (const [t, j, mask] of r.contacts)
    for (let k = 0; k < size; k++) {
      if (!(mask & (1 << k))) continue;
      assert.notEqual(j, k);
      assert(r.contacts.some(([at, other, m]) => at === t && other === k && m & (1 << j)));
      if (k > j) pairs.add([t, j, k].join('-'));
    }
  return { drift, hits: pairs.size };
}

export function oneMakeChecks(data) {
  let count = 0,
    ticks = 0,
    total = 0,
    contacts = 0,
    maxStop = 0,
    error = 0,
    room = Infinity;
  for (const id of tracks)
    for (const model of models)
      for (const seed of seeds) {
        const r = data['races/' + [model, id, seed].join('-')];
        assert.equal(r.model, model);
        const { drift, hits } = raceLog(r, id, laps[id], seed, 4);
        error = Math.max(error, drift);
        count++;
        total += 4 * r.laps;
        ticks += r.ticks;
        contacts += hits;
        maxStop = Math.max(maxStop, r.maxStop);
        room = Math.min(room, r.clearance);
      }
  console.log({ count, ticks, total, contacts, maxStop, error, room });
}
