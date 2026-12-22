import { pointOn, subtractRoad, type Point, type Polygon } from './road-cut';
import type { WaterZoneDef } from './city-pack';
import type { RoadEdge } from './road-graph';
import type { WallDef } from './world-layout';

const epsilon = 1e-6;

function cut(cells: Polygon[], road: RoadEdge) {
  // Clear the promenade, signal bases and the swept bumper after a mast
  // breaks. The usable shoulder belongs to the deck, never to the river.
  const half = road.roadHalfWidthM + (road.district === 'highway' ? 8 : 4);
  return subtractRoad(cells, road, half);
}

interface Span {
  a: Point;
  b: Point;
}

// Two adjacent cells can share only part of an edge, for example next
// to a diagonal ramp. Remove just that interval, retaining the shoreline.
function outline(cells: Polygon[]) {
  const all = cells.flatMap((cell) => cell.map((a, i) => ({ a, b: cell[(i + 1) % cell.length]! })));
  const exposed: Span[] = [];
  for (const { a, b } of all) {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < epsilon) continue;
    const onLine = (p: Point) => Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) < epsilon * length;
    const t = (p: Point) => ((p.x - a.x) * dx + (p.z - a.z) * dz) / (length * length);
    const overlap = [{ start: 1, end: 1 }];
    for (const other of all) {
      if (!onLine(other.a) || !onLine(other.b)) continue;
      const start = Math.max(0, t(other.b)),
        end = Math.min(1, t(other.a));
      if (end > start) overlap.push({ start, end });
    }
    let from = 0;
    for (const { start, end } of overlap.sort((a, b) => a.start - b.start)) {
      if ((start - from) * length > epsilon)
        exposed.push({ a: pointOn(a, b, from), b: pointOn(a, b, start) });
      from = Math.max(from, end);
    }
  }
  return exposed;
}

export function waterfront(zone: WaterZoneDef, edges: readonly RoadEdge[]) {
  const c = Math.cos(zone.yawRad),
    s = Math.sin(zone.yawRad);
  function corner(u: number, v: number) {
    const x = u * zone.halfWidthX,
      z = v * zone.halfLengthZ;
    return { x: zone.x + c * x + s * z, z: zone.z - s * x + c * z };
  }
  let cells = [[corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]];
  for (const edge of edges) cells = cut(cells, edge);
  const walls: WallDef[] = outline(cells).map(({ a, b }, i) => ({
    id: zone.id + '_bank_' + i,
    fixture: 'quay',
    centerX: (a.x + b.x) / 2,
    centerZ: (a.z + b.z) / 2,
    halfWidthX: 0.225,
    halfLengthZ: Math.hypot(b.x - a.x, b.z - a.z) / 2,
    heightM: 1.19,
    yawRad: Math.atan2(b.x - a.x, b.z - a.z),
  }));
  return { cells, walls };
}
