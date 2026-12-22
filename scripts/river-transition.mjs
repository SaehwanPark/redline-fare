import assert from 'node:assert/strict';

// These are the complete expected counts at the four fixed capture ticks.
// The migration is one-way. All other snapshot fields still compare exactly.
const counts = {
  broad: [435, 435],
  merge: [572, 596],
  parkway: [726, 726],
  'old-city': [510, 510],
};
export function riverTransition(original, candidate) {
  assert(['1.28.0', '1.29.0', '1.30.0', '1.30.1'].includes(original.build.version));
  assert(
    [
      '1.31.0',
      '1.31.1',
      '1.32.0',
      '1.32.1',
      '1.33.0',
      '1.33.1',
      '1.34.0',
      '1.34.1',
      '1.35.0',
      '1.35.1',
      '1.36.0',
      '1.36.1',
      '1.36.2',
      '1.37.0',
      '1.38.0',
      '1.39.0',
    ].includes(candidate.build.version),
  );
  const a = original.state,
    b = candidate.state;
  if (!a.scenario.view) {
    assert(/^S[1-6]$/.test(a.scenario.id));
    return a;
  }
  const [from, to] = counts[a.scenario.view.id];
  assert.equal(a.vehicle.totalStaticColliders, 4897);
  assert.equal(b.vehicle.totalStaticColliders, 4949);
  assert.equal(a.vehicle.activeStaticColliders, from);
  assert.equal(b.vehicle.activeStaticColliders, to);
  return { ...a, vehicle: { ...a.vehicle, totalStaticColliders: 4949, activeStaticColliders: to } };
}

// A city reset previously exposed the last four tyres of the previous
// strike until the first fixed step. Prove that exact carry-over for all
// 665 retries. No other pre-impact or response measurement may change.
export function resetTransition(prior, current) {
  const groups = ['tree', 'lamp', 'signal', 'bench', 'rail', 'wall', 'curb'];
  const clean = Array.from({ length: 4 }, () => [false, 'asphalt', 0, 0, 0, 0.4]);
  assert.equal(prior.length, 1056);
  assert.equal(current.length, prior.length);
  for (const [i, old] of prior.entries()) {
    if (i >= 672) {
      assert(['gp', 'north', 'south'].includes(old.kind));
      assert.deepEqual(current[i], old);
      continue;
    }
    assert.equal(old.kind, groups[Math.floor(i / 96)]);
    assert.equal(old.start.tick, 0);
    assert.deepEqual(old.start.wheels, i % 96 ? prior[i - 1].after.wheels : clean);
    assert.deepEqual(current[i], { ...old, start: { ...old.start, wheels: clean } });
  }
  return '672 clean city starts, 384 identical circuit samples, every contact and aftermath identical';
}
