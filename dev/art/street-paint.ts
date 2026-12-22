import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';
import { streets, type Placement } from '../../src/shared/street-border';
import { sourceRevision } from '../headless/revision';

const old = process.argv.includes('--before');
const edges = streets(graph);
const borders = layout.street!.borders;
const zebra = borders.paint.filter((p) => p.color === 0xd7d7cb);
const stop = borders.paint.filter((p) => p.color === 0xe4e6db);
const shoulder = borders.paint.filter((p) => p.color === 0xb9c1bc);
const marks = layout.laneMarkers;
const countAt = (placements: Placement[], x: number, z: number) =>
  placements.filter((p) => Math.hypot(p.center[0] - x, p.center[2] - z) < 14.95).length;

function touches(x: number, z: number, width: number, length: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return Math.abs(c * x - s * z) <= width + 1e-5 && Math.abs(s * x + c * z) <= length + 1e-5;
}
function covers(list: Placement[], x: number, z: number) {
  return list.some((p) =>
    touches(x - p.center[0], z - p.center[2], p.size[0] / 2, p.size[2] / 2, p.yaw),
  );
}
function lane(x: number, z: number) {
  return marks.some((m) => touches(x - m.x, z - m.z, m.halfWidthX, m.halfLengthZ, m.yawRad));
}

// Survey the actual paint at both ends and across the gap. Classify the
// road independently, from directions to the two neighbouring nodes.
const nodes = graph.nodes.map((n) => {
  const roads = edges.filter((e) => e.fromNodeIndex === n.index || e.toNodeIndex === n.index);
  const angles = roads.map((e) => {
    const other = graph.nodes[e.fromNodeIndex === n.index ? e.toNodeIndex : e.fromNodeIndex]!;
    return Math.atan2(other.z - n.z, other.x - n.x);
  });
  const count = {
    id: n.id,
    x: n.x,
    z: n.z,
    zebra: countAt(zebra, n.x, n.z),
    stop: countAt(stop, n.x, n.z),
  };
  if (n.hasSignal || roads.length !== 2 || Math.cos(angles[0]! - angles[1]!) > -0.999999)
    return count;
  const e = roads[0]!;
  let samples = 0,
    outer = 0,
    center = 0;
  for (let step = -110; step <= 110; step++) {
    const x = n.x + 0.1 * step * e.dirX,
      z = n.z + 0.1 * step * e.dirZ;
    for (const side of [-1, 1]) {
      const u = side * (e.roadHalfWidthM - 0.32);
      if (!covers(shoulder, x + e.rightX * u, z + e.rightZ * u)) outer++;
      if (!e.oneWay && !lane(x + 0.11 * side * e.rightX, z + 0.11 * side * e.rightZ)) center++;
      samples++;
    }
  }
  return {
    ...count,
    survey: {
      edge: e.id,
      highway: e.district === 'highway',
      oneWay: e.oneWay,
      samples,
      outer,
      center,
    },
  };
});
const through = nodes.filter((n) => 'survey' in n);
const turns = nodes.filter((n) => !('survey' in n));
assert.equal(through.length, 135);
const stats = {
  straight: through.length,
  others: turns.length,
  duplicate: through.filter((n) => n.zebra || n.stop).length,
  crossings: through.reduce((a, b) => a + b.zebra, 0),
  stops: through.reduce((a, b) => a + b.stop, 0),
  outer: through.reduce((a, b) => a + b.survey.outer, 0),
  center: through.reduce((a, b) => a + b.survey.center, 0),
};
console.log(stats);
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/paint';
mkdirSync(dir, { recursive: true });
writeFileSync(
  join(dir, 'stripe-survey.json.gz'),
  gzipSync(
    JSON.stringify({
      revision: sourceRevision(),
      stats,
      nodes,
      totals: {
        zebra: zebra.length,
        stops: stop.length,
        shoulder: shoulder.length,
        lines: marks.length,
      },
      zebra,
      stop,
      shoulder,
      marks,
    }),
  ),
);
if (old) {
  assert(stats.duplicate > 0 && stats.outer > 0 && stats.center > 0);
} else {
  assert.equal(stats.outer, 0);
  assert.equal(stats.center, 0);
  assert.equal(stats.duplicate, 0);
}
