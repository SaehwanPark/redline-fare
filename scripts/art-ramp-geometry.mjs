import assert from 'node:assert/strict';

// Convex projections on the ground plane and on the cross-section
// perpendicular to the traffic car. Orthogonal projection cannot increase
// distance, so the greater of the two gaps is still a lower bound.
function side([x, z], [u, v], [a, b]) {
  return (u - x) * (b - z) - (v - z) * (a - x);
}
function polygon(points) {
  assert(points.length >= 3);
  for (const [i, a] of points.entries()) {
    assert(a.length === 2 && a.every(Number.isFinite));
    const b = points[(i + 1) % points.length];
    assert(a[0] !== b[0] || a[1] !== b[1]);
    for (const pt of points) assert(side(a, b, pt) > -1e-7);
  }
}

function edgeDistances(a, b) {
  let min = Infinity,
    separated = false;
  for (const [i, p] of a.entries()) {
    const q = a[(i + 1) % a.length];
    if (b.every((v) => side(p, q, v) < 0)) separated = true;
    const dx = q[0] - p[0],
      dz = q[1] - p[1];
    for (const [x, z] of b) {
      const u = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz)));
      min = Math.min(min, Math.hypot(p[0] + u * dx - x, p[1] + u * dz - z));
    }
  }
  return { min, separated };
}

export function gap(a, b) {
  const first = edgeDistances(a, b),
    second = edgeDistances(b, a);
  if (!first.separated && !second.separated) return 0;
  return Math.min(first.min, second.min);
}

function footprint(x, z, w, l, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [
    [-w, -l],
    [w, -l],
    [w, l],
    [-w, l],
  ].map(([u, v]) => [x + u * c + v * s, z + v * c - u * s]);
}
const box = (car) => footprint(car.x, car.z, car.width / 2, car.length / 2, car.yaw);
export function clearances({ geometry: g, player, other }) {
  for (const [i, key] of ['player', 'other'].entries()) {
    polygon(g[key]);
    polygon(g.upright[i]);
    assert(g.vertices[i] > 1000);
    const car = key === 'player' ? player : other;
    for (const [x, z] of g[key]) assert(Math.hypot(x - car.x, z - car.z) < 4);
  }
  const rails = g.walls
    .filter((w) => w.id.startsWith('rail_'))
    .map((w) => footprint(w.centerX, w.centerZ, w.halfWidthX, w.halfLengthZ, w.yawRad));
  assert(rails.length);
  const closest = (p) => Math.min(...rails.map((w) => gap(w, p)));
  const plan = gap(g.player, g.other);
  const cross = gap(...g.upright);
  return {
    nominal: gap(box(player), box(other)),
    plan,
    cross,
    minimum: Math.max(plan, cross),
    playerRail: closest(g.player),
    otherRail: closest(g.other),
  };
}
