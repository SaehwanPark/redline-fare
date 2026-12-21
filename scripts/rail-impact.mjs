import assert from 'node:assert/strict';

// At the v2 → v3 boundary only the response to a real rail contact may
// change. Keep every city case, near miss and pre-impact measurement exact.
export function railTransition(previous, current) {
  assert.equal(previous.length, 1056);
  assert.equal(current.length, previous.length);
  let modified = 0,
    impulses = 0,
    touches = 0;
  for (const [i, r] of current.entries()) {
    const p = previous[i];
    if (!p.hit || !['gp', 'north', 'south'].includes(p.kind)) {
      assert.deepEqual(r, p);
      continue;
    }
    touches++;
    const { hit, after, count, rise } = r;
    assert(hit && count >= 1 && after && hit.tick === p.hit.tick && after.tick === p.after.tick);
    assert.deepEqual(r, { ...p, hit, after, count, rise });
    assert(0 < hit.impulse && Number.isFinite(hit.impulse));
    assert(after.speed < r.speed * 3.6 && Math.abs(after.omega.y) < 4);
    if (JSON.stringify(p) !== JSON.stringify(r)) modified++;
    if (hit.impulse !== p.hit.impulse) impulses++;
  }
  assert.equal(touches, 288);
  assert(modified > 0 && impulses > 0);
  return { touches, modified, impulses };
}
