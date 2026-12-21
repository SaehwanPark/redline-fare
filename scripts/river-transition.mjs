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
  assert(['1.31.0', '1.31.1'].includes(candidate.build.version));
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
