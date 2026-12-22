import * as THREE from 'three';
import { pointOn, subtractRoad, type Point, type Polygon } from '../shared/road-cut';
import type { RoadEdge, RoadGraph } from '../shared/road-graph';
import { streets } from '../shared/street-border';

function bounds(e: RoadEdge) {
  const margin = e.roadHalfWidthM + e.setbackM;
  const x0 = Math.min(e.startX, e.endX) - margin;
  const z0 = Math.min(e.startZ, e.endZ) - margin;
  const x1 = Math.max(e.startX, e.endX) + margin;
  const z1 = Math.max(e.startZ, e.endZ) + margin;
  return { e, x0, z0, x1, z1 };
}
type Bounds = ReturnType<typeof bounds>;

function removeOverlaps(polygons: Polygon[], roads: Bounds[], limits: Omit<Bounds, 'e'>) {
  let cells = polygons;
  for (const r of roads) {
    if (r.x0 > limits.x1 || r.z0 > limits.z1 || r.x1 < limits.x0 || r.z1 < limits.z0) continue;
    cells = subtractRoad(cells, r.e);
    if (!cells.length) break;
  }
  return cells;
}

function legs(graph: RoadGraph, edges: RoadEdge[]) {
  const arms = graph.nodes.map((): { e: RoadEdge; x: number; z: number; angle: number }[] => []);
  for (const e of edges) {
    for (const sign of [-1, 1]) {
      const x = sign * e.dirX,
        z = sign * e.dirZ;
      arms[sign > 0 ? e.fromNodeIndex : e.toNodeIndex]!.push({ e, x, z, angle: Math.atan2(z, x) });
    }
  }
  return arms.map((r) => r.sort((a, b) => a.angle - b.angle));
}
type Leg = ReturnType<typeof legs>[number][number];

// At an inside corner, join the two shoulder tangents before reaching
// either sidewalk. Outside a bend the two end faces need a radial cap.
function corner(n: Point, a: Leg, b: Leg) {
  const gap = b.angle - a.angle + (b.angle < a.angle ? Math.PI * 2 : 0);
  const ha = a.e.roadHalfWidthM,
    hb = b.e.roadHalfWidthM;
  const count = 8;
  const fan: Polygon[] = [];
  function fill(center: Point, at: (t: number) => Point) {
    let prev = at(0);
    for (let k = 1; k <= count; k++) {
      const next = at(k / count);
      fan.push([center, prev, next]);
      prev = next;
    }
  }
  if (gap > Math.PI + 0.001) {
    fill(n, (t) => {
      const phi = a.angle + Math.PI / 2 + t * (gap - Math.PI);
      const width = ha + (hb - ha) * t;
      return { x: n.x + width * Math.cos(phi), z: n.z + width * Math.sin(phi) };
    });
  } else if (gap > 0.01 && gap < Math.PI - 0.001) {
    const u = (hb + ha * Math.cos(gap)) / Math.sin(gap);
    const v = (ha + hb * Math.cos(gap)) / Math.sin(gap);
    const length = Math.min(4.2, a.e.setbackM - u - 0.35, b.e.setbackM - v - 0.35);
    if (length <= 0.2 || Math.min(u, v) < 0) return fan;
    const q = { x: n.x - a.z * ha + u * a.x, z: n.z + a.x * ha + u * a.z };
    const start = { x: q.x + a.x * length, z: q.z + a.z * length };
    const end = { x: q.x + b.x * length, z: q.z + b.z * length };
    fill(q, (t) => pointOn(pointOn(start, q, t), pointOn(q, end, t), t));
  }
  return fan;
}

export function roadFaces(graph: RoadGraph, urban: boolean) {
  const edges = streets(graph);
  const claimed: Bounds[] = [];
  const faces: { edge: RoadEdge; polygon: Polygon; corner: boolean }[] = [];
  // The primary road carries its wear and crossfall through a merge.
  if (urban) edges.sort((a, b) => b.roadHalfWidthM - a.roadHalfWidthM);
  for (const edge of edges) {
    const half = edge.roadHalfWidthM;
    const lo = -edge.setbackM - (urban ? 0 : half * 0.7);
    const hi = edge.lengthM - lo;
    const pt = (d: number, w: number) => ({
      x: edge.startX + edge.dirX * d + edge.rightX * w,
      z: edge.startZ + edge.dirZ * d + edge.rightZ * w,
    });
    const rect = [pt(lo, -half), pt(lo, half), pt(hi, half), pt(hi, -half)];
    const extent = bounds(edge);
    for (const polygon of removeOverlaps([rect], claimed, extent))
      faces.push({ edge, polygon, corner: false });
    if (urban) claimed.push(extent);
  }
  if (!urban) return faces;
  const arms = legs(graph, edges);
  for (const n of graph.nodes) {
    const links = arms[n.index]!;
    if (links.length < 2) continue;
    const radius = 2 * Math.max(...links.map((l) => l.e.setbackM + l.e.roadHalfWidthM));
    const region = { x0: n.x - radius, x1: n.x + radius, z0: n.z - radius, z1: n.z + radius };
    for (const [i, a] of links.entries()) {
      const b = links[(i + 1) % links.length]!;
      const cells = corner(n, a, b);
      if (!cells.length) continue;
      for (const polygon of removeOverlaps(cells, claimed, region))
        faces.push({ edge: a.e, polygon, corner: true });
    }
  }
  return faces;
}

export function roadGeometry(
  graph: RoadGraph,
  urban: boolean,
  through: ReadonlySet<number> = new Set(),
) {
  const vertices: number[] = [],
    uvs: number[] = [],
    colors: number[] = [],
    origins: number[] = [],
    lanes: number[] = [],
    indices: number[] = [];
  const tint = new THREE.Color();
  for (const { edge, polygon, corner } of roadFaces(graph, urban)) {
    tint.setHex(edge.district === 'highway' ? 0xabb5c4 : 0xffffff);
    const base = vertices.length / 3;
    // Continue tyre wear across graph subdivisions, with enough
    // padding on each side to keep the full 6 m fade outside the seam.
    const start = through.has(edge.fromNodeIndex) ? -edge.setbackM - 6 : 0;
    const end = edge.lengthM + (through.has(edge.toNodeIndex) ? edge.setbackM + 6 : 0);
    for (const { x, z } of polygon) {
      const dx = x - edge.startX,
        dz = z - edge.startZ;
      const d = dx * edge.dirX + dz * edge.dirZ;
      const w = dx * edge.rightX + dz * edge.rightZ;
      vertices.push(x, urban ? 0 : 0.01, z);
      uvs.push(x / 10, z / 10);
      origins.push(
        edge.lanes[0]!.lateralOffsetM,
        edge.oneWay ? -edge.laneCount : edge.laneCount,
        corner ? 0 : edge.roadHalfWidthM,
      );
      lanes.push(d - (end + start) / 2, (end - start) / 2, w, edge.laneWidthM);
      colors.push(tint.r, tint.g, tint.b);
    }
    const p = polygon[0]!;
    for (let i = 2; i < polygon.length; i++) {
      const a = polygon[i - 1]!,
        b = polygon[i]!;
      const area = (a.z - p.z) * (b.x - p.x) - (a.x - p.x) * (b.z - p.z);
      if (Math.abs(area) < 1e-9) continue;
      if (area > 0) indices.push(base, base + i - 1, base + i);
      else indices.push(base, base + i, base + i - 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('outerLane', new THREE.Float32BufferAttribute(origins, 3));
  geo.setAttribute('deck', new THREE.Float32BufferAttribute(lanes, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
