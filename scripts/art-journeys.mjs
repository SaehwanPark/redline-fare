import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sets = ['pairs', 'mixed-pairs', 'long-journeys'];
const seed = 20261219;
export function readJourneys(dir) {
  function get(name) {
    return JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
  }
  return Object.fromEntries(
    sets.map((key) => {
      const size = key === sets[2] ? 24 : 1892;
      return [
        key,
        {
          summary: get(key + '-summary'),
          rows: Array.from({ length: size }, (_, id) => get(key + '/' + id)),
        },
      ];
    }),
  );
}

export function checkJourneys(data, revision) {
  const routes = new Set(),
    setups = new Set(),
    sessions = new Set(),
    curbs = new Set();
  for (const key of sets) {
    const { summary, rows } = data[key];
    const long = key === sets[2],
      mixed = key === sets[1];
    assert.equal(summary.commit, revision);
    assert.equal(rows.length, long ? 24 : 1892);
    const distinct = new Set();
    for (const [id, r] of rows.entries()) {
      assert.equal(r.commit, revision);
      assert.equal(r.sweepId, summary.sweepId);
      assert.equal(r.id, id);
      assert(r.passed && r.deadlocks === r.resolved);
      if (long) {
        assert.equal(r.seed, [seed, 1337, 99999][Math.floor(id / 8)]);
        sessions.add(r.seed + '/' + r.presetId);
        assert(r.ticks >= 864000 && r.timeChanges >= 60);
        assert.equal(r.completed, r.rides.length);
        for (const ride of r.rides) assert(ride.passed && ride.report && !ride.unresolved);
        continue;
      }
      assert.equal(r.seed, mixed ? seed + 1 + id * 4093 : seed + (id % 44));
      assert(
        r.report &&
          r.report.callId === r.callId &&
          r.elapsedTicks > 0 &&
          !r.failure &&
          r.unresolved === 0,
      );
      assert.notEqual(r.pickupAnchorId, r.dropoffAnchorId);
      curbs.add(r.pickupAnchorId);
      curbs.add(r.dropoffAnchorId);
      const route = r.pickupAnchorId + '/' + r.dropoffAnchorId;
      distinct.add(route);
      if (mixed) {
        assert(routes.has(route));
        assert.equal(r.tier, r.assignment.tier);
        setups.add(JSON.stringify(r.assignment));
      } else routes.add(route);
    }
    assert.equal(distinct.size, long ? 0 : 1892);
    assert.equal(long ? summary.sessions : summary.passed, rows.length);
    const sum = (field) => rows.reduce((n, r) => n + r[field], 0);
    for (const field of [
      'chunks',
      'troubles',
      'deadlocks',
      'resolved',
      ...(long ? ['ticks', 'timeChanges', 'completed'] : ['elapsedTicks', 'unresolved']),
    ])
      assert.equal(sum(field), summary[field]);
    console.log(
      key,
      rows.length,
      summary.elapsedTicks ?? summary.ticks,
      'ticks',
      summary.resolved,
      'resolved',
    );
  }
  assert.deepEqual([routes.size, curbs.size, setups.size, sessions.size], [1892, 44, 864, 24]);
}
