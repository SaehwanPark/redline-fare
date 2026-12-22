import type { RoadEdge } from './road-graph';

export interface Point {
  x: number;
  z: number;
}
export type Polygon = Point[];
type Plane = (p: Point) => number;
const epsilon = 1e-6;

export function pointOn(a: Point, b: Point, t: number): Point {
  return { x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) };
}

// Cut convex cells at the road footprint. Include the shared
// intersection in both halves so there is no water seam at a stop line.
function split(cell: Polygon, distance: Plane): [Polygon, Polygon] {
  const positive: Polygon = [],
    negative: Polygon = [];
  let a = cell.at(-1)!;
  let u = distance(a);
  for (const b of cell) {
    const v = distance(b);
    if (Math.min(u, v) < -epsilon && Math.max(u, v) > epsilon) {
      const p = pointOn(a, b, u / (u - v));
      positive.push(p);
      negative.push(p);
    }
    if (v >= -epsilon) positive.push(b);
    if (v <= epsilon) negative.push(b);
    a = b;
    u = v;
  }
  return [positive, negative];
}

export function subtractRoad(cells: Polygon[], road: RoadEdge, half = road.roadHalfWidthM) {
  const side = (p: Point) => (p.x - road.startX) * road.rightX + (p.z - road.startZ) * road.rightZ;
  const along = (p: Point) => (p.x - road.startX) * road.dirX + (p.z - road.startZ) * road.dirZ;
  const planes: Plane[] = [
    (p) => half - side(p),
    (p) => half + side(p),
    (p) => along(p) + road.setbackM,
    (p) => road.lengthM + road.setbackM - along(p),
  ];
  return cells.flatMap((cell) => {
    if (planes.some((f) => cell.every((p) => f(p) <= epsilon))) return [cell];
    const rest: Polygon[] = [];
    let deck = cell;
    for (const plane of planes) {
      const [inside, outside] = split(deck, plane);
      if (inside.length < 3) return [cell];
      if (outside.length >= 3) rest.push(outside);
      deck = inside;
    }
    return rest;
  });
}
