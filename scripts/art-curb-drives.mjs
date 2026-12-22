import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

const suite = '27e5613eb8411d04ba2ce7d2f92eb2ea17fd1159';
const career = 'de5601ecd6fd0797b66cedb183f760a348d1975b';
const versions = {
  a: 'a8a79e5347234d9b21eb2a00dd694cf8814a05af',
  b: '68784b2c5ec90a6470fa77bea4ce6a5cb47d50ea',
  new: 'fdf9d8e81a42de52cfb287c72160d1b90b875992',
};
const faults = [
  'a-0',
  'a-3',
  'a-844',
  'a-1335',
  'b-3',
  'b-20',
  'b-844',
  'b-1335',
  'new-540',
  'new-1406',
];
const save = 'docs/metrics/1.33.0-curb-drives.json.gz';
const packed = (p) => JSON.parse(gunzipSync(readFileSync(p)));
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const previous = '1e29e514b338eee1713b599f49db6c1b07a1ff57';
function collect(folder, old) {
  const load = (k) => read(join(folder, k + '.json'));
  const sweep = (group, count, historical = false) =>
    Array.from({ length: count }, (_, i) => {
      const r = read(join(historical ? old : folder, group, i + '.json'));
      assert.equal(r.commit, historical ? previous : suite);
      assert.equal(i, r.id);
      assert(r.passed);
      const common = {
        id: i,
        seed: r.seed,
        sweepId: r.sweepId,
        reversals: r.reversals,
        deadlocks: r.deadlocks,
        resolved: r.resolved,
      };
      const journey = (t) => {
        assert(t.passed && !t.failure && t.unresolved === 0);
        return [
          t.pickupAnchorId,
          t.dropoffAnchorId,
          t.elapsedTicks,
          t.report.totalPayout,
          t.report.collisionsDuringRide,
          t.report.arrivedInTime,
          t.report.durationSec,
          t.report.etaSec,
        ];
      };
      if (r.rides)
        return {
          ...common,
          preset: r.presetId,
          rides: r.rides.map(journey),
          wallet: r.wallet,
          ticks: r.ticks,
          completed: r.completed,
          timeChanges: r.timeChanges,
        };
      return { ...common, assignment: r.assignment, ride: journey(r) };
    });
  const retries = Object.fromEntries(
    faults.map((k) => [k, packed(join(folder, 'retries', k + '.gz'))]),
  );
  const original = load('economy-error');
  const cutoff = original.failure.tick - original.elapsedTicks;
  const { inputs, ...meta } = original;
  return {
    suite,
    previous: {
      commit: previous,
      normal: sweep('pairs', 1892, true),
      mixed: sweep('mixed-pairs', 1892, true),
      long: sweep('long-journeys', 24, true),
    },
    normal: sweep('pairs', 1892),
    mixed: sweep('mixed-pairs', 1892),
    long: sweep('long-journeys', 24),
    retries,
    economy: {
      ...meta,
      fullTape: digest(inputs),
      inputs: inputs.slice(inputs.findLastIndex((r) => r[0] <= cutoff)),
      retry: load('economy-retry'),
      purchases: load('before-rr'),
      restored: load('progression'),
      journeys: load('journeys'),
    },
  };
}

function checkTape(r, start) {
  assert.match(r.fullTape, /^[0-9a-f]{64}$/);
  assert(r.inputs[0][0] <= start && r.inputs.at(-1)[0] < r.failure.tick);
  for (const [i, row] of r.inputs.entries()) {
    const [tick, gas, brake, steer] = row;
    assert(row.length === 4 && Number.isSafeInteger(tick));
    assert(!i || tick > r.inputs[i - 1][0]);
    assert(gas >= 0 && gas <= 1 && brake >= 0 && brake <= 1 && Math.abs(steer) <= 1);
  }
}

function audit(data) {
  assert.equal(data.suite, suite);
  for (const group of [data.normal, data.mixed, data.long]) {
    assert.equal(new Set(group.map((r) => r.sweepId)).size, 1);
    for (const [i, row] of group.entries()) {
      assert.equal(row.id, i);
      assert.equal(row.deadlocks, row.resolved);
    }
  }
  for (const list of [data.normal, data.mixed]) {
    assert.equal(list.length, 1892);
    assert.equal(new Set(list.map((r) => r.ride.slice(0, 2).join())).size, 1892);
    assert.equal(new Set(list.map((r) => r.ride[0])).size, 44);
    assert.equal(new Set(list.map((r) => r.ride[1])).size, 44);
    assert.equal(
      new Set(list.map((r) => JSON.stringify(r.assignment))).size,
      list === data.normal ? 1 : 864,
    );
    for (const r of list) {
      assert.equal(r.seed, list === data.normal ? 20261219 + (r.id % 44) : 20261220 + 4093 * r.id);
      assert.deepEqual(r.ride.slice(0, 2), data.normal[r.id].ride.slice(0, 2));
      assert(r.ride[0] !== r.ride[1] && r.ride[2] > 0);
    }
  }
  assert.equal(data.long.length, 24);
  assert.equal(new Set(data.long.map((r) => r.preset + ':' + r.seed)).size, 24);
  for (const r of data.long) {
    assert(r.ticks >= 864000 && r.timeChanges >= 60);
    assert.equal(r.completed, r.rides.length);
    assert.equal(
      r.wallet,
      r.rides.reduce((n, t) => n + t[3], 0),
    );
  }
  assert.deepEqual(Object.keys(data.retries), faults);
  for (const key of faults) {
    const r = data.retries[key];
    const [version, id] = key.split('-');
    assert.equal(r.commit, versions[version]);
    assert.equal(r.id, +id);
    assert.equal(r.failure.reason, r.id === 1335 ? 'timeout' : 'stuck');
    assert(!r.before.passed && r.after.passed);
    assert(r.after.ticks <= r.budget);
    assert.deepEqual(r.before.handover, r.after.handover);
    assert.equal(r.after.contacts, 0);
    assert.deepEqual(r.after.reversals, []);
    checkTape(r, r.before.handover.tick);
  }
  const e = data.economy;
  assert.equal(e.commit, suite);
  assert.equal(e.journeys.commit, career);
  assert.deepEqual(e.failure, { tick: 302486, reason: 'timeout' });
  assert.equal(e.retry.handover, e.failure.tick - e.elapsedTicks);
  checkTape(e, e.retry.handover);
  const r = e.retry.result;
  assert.equal(r.callId, 13);
  assert(r.passed && !r.failure && r.elapsedTicks < e.elapsedTicks);
  assert.equal(r.report.collisionsDuringRide, 0);
  assert.deepEqual([r.pickupAnchorId, r.dropoffAnchorId], [e.pickupAnchorId, e.dropoffAnchorId]);
  const runs = e.journeys.log;
  assert.equal(runs.length, 41);
  assert(runs.every((r) => r.passed && !r.failure));
  assert.equal(e.purchases.completedCalls, 13);
  assert.equal(e.purchases.upgradesByVehicle.ff_compact.turbo, 1);
  assert.equal(e.restored.activeVehicleId, 'rr_classic');
  assert.equal(e.restored.wallet, 7);
  assert.equal(e.restored.totalEarnings, 1997);
  assert.equal(runs.at(-1).label, 'resumed');
  console.log(
    '13th trip, before / same first 12 / full rerun',
    e.elapsedTicks,
    r.elapsedTicks,
    runs.at(-2).elapsedTicks,
  );
  for (const [name, list] of Object.entries({
    normal: data.normal,
    mixed: data.mixed,
    long: data.long,
  })) {
    const trips = list.flatMap((r) => r.rides ?? [r.ride]);
    const earlier = data.previous[name];
    assert.equal(data.previous.commit, previous);
    assert.equal(earlier.length, list.length);
    assert.equal(new Set(earlier.map((r) => r.sweepId)).size, 1);
    for (const [i, r] of earlier.entries()) {
      const current = list[i];
      for (const k of ['seed', 'assignment', 'preset']) assert.deepEqual(r[k], current[k]);
      assert.equal(r.deadlocks, r.resolved);
      if (r.ride) {
        assert.deepEqual(r.ride.slice(0, 2), current.ride.slice(0, 2));
        assert.equal(r.ride[7], current.ride[7]);
      }
    }
    const prior = earlier.flatMap((r) => r.rides ?? [r.ride]);
    for (const t of [...prior, ...trips]) assert.equal(t[5], t[6] <= t[7]);
    console.log(
      '1.32.0',
      name,
      prior.length,
      'on time',
      prior.filter((t) => t[5]).length,
      'contacts',
      prior.reduce((n, t) => n + t[4], 0),
    );

    console.log(
      name,
      list.length,
      'rides',
      trips.length,
      'on time',
      trips.filter((t) => t[5]).length,
      'contacts during rides',
      trips.reduce((n, t) => n + t[4], 0),
      'resolved',
      list.reduce((n, r) => n + r.resolved, 0),
    );
  }
}
const folder = process.argv[2];
if (folder) {
  const data = collect(folder, process.argv[3]);
  audit(data);
  writeFileSync(save, gzipSync(JSON.stringify(data)));
} else audit(packed(save));
