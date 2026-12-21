import assert from 'node:assert/strict';
import type { Point, Polygon } from '../../src/shared/road-cut';
import type { RoadGraph } from '../../src/shared/road-graph';
import { streets } from '../../src/shared/street-border';
import { roadFaces } from '../../src/renderer/road-deck';

// Compute intersection area on the finished cells using the half spaces
// of the output polygons. The road generator uses input widths instead.
function twice(a: Point, b: Point, p: Point) {
  return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
}
export function signed(p: Polygon) {
  let result = 0;
  for (let i = 2; i < p.length; i++) result += twice(p[0]!, p[i - 1]!, p[i]!);
  return result * 0.5;
}
export function intersection(a: Polygon, b: Polygon) {
  const sign = Math.sign(signed(b));
  let p = a;
  for (let i = 0; i < b.length; i++) {
    const x = b[i]!,
      y = b[(i + 1) % b.length]!;
    const result: Polygon = [];
    let u = p.at(-1)!;
    let prev = sign * twice(x, y, u);
    for (const v of p) {
      const d = sign * twice(x, y, v);
      if (d * prev < 0) {
        const t = prev / (prev - d);
        result.push({ x: u.x + t * (v.x - u.x), z: u.z + t * (v.z - u.z) });
      }
      if (d >= 0) result.push(v);
      prev = d;
      u = v;
    }
    if (result.length < 3) return 0;
    p = result;
  }
  return Math.abs(signed(p));
}
export function extent(p: Polygon) {
  const x = p.map((v) => v.x),
    z = p.map((v) => v.z);
  return { x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z), p };
}
type Box = ReturnType<typeof extent>;
export function near(a: Box, b: Box) {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
}

export function surveyAsphalt(graph: RoadGraph, urban: boolean) {
  const faces = roadFaces(graph, urban);
  const bounds = faces.map((f) => extent(f.polygon));
  const overlap = intersections(bounds);
  const roads = streets(graph).map((e) => {
    const a = graph.nodes[e.fromNodeIndex]!,
      b = graph.nodes[e.toNodeIndex]!;
    const x = e.rightX * e.roadHalfWidthM,
      z = e.rightZ * e.roadHalfWidthM;
    const pad = extent([
      { x: a.x - x, z: a.z - z },
      { x: a.x + x, z: a.z + z },
      { x: b.x + x, z: b.z + z },
      { x: b.x - x, z: b.z - z },
    ]);
    const expected = Math.abs(signed(pad.p));
    const actual = bounds.reduce((s, p) => s + (near(pad, p) ? intersection(pad.p, p.p) : 0), 0);
    return { id: e.id, expected, actual };
  });
  const maxAreaError = Math.max(...roads.map((r) => Math.abs(r.expected - r.actual)));
  const area = overlap.reduce((sum, o) => sum + o.area, 0);
  console.log(
    'Asphalt',
    urban,
    faces.length,
    'overlaps',
    overlap.length,
    'pair area',
    area,
    'max deck difference',
    maxAreaError,
  );
  if (urban) {
    assert.equal(overlap.length, 0);
    assert(maxAreaError < 1e-6);
  } else assert(overlap.length > 0);
  return {
    faces: faces.map((f) => ({ edge: f.edge.index, polygon: f.polygon, corner: f.corner })),
    overlap,
    roads,
    maxAreaError,
    area,
  };
}

export function intersections(bounds: Box[]) {
  const overlap = [];
  const byX = Array.from(bounds.keys()).sort((a, b) => bounds[a]!.x0 - bounds[b]!.x0);
  for (const [i, k] of byX.entries()) {
    const a = bounds[k]!;
    for (let j = i + 1; j < byX.length; j++) {
      const l = byX[j]!;
      const b = bounds[l]!;
      if (b.x0 >= a.x1) break;
      if (!near(a, b)) continue;
      const area = intersection(a.p, b.p);
      if (area > 1e-7) overlap.push({ a: k, b: l, area });
    }
  }
  return overlap;
}
