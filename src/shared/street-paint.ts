import type { RoadEdge, RoadGraph, RoadNode } from './road-graph';
import type { LaneMarkerDef } from './world-layout';

// A node used to subdivide a long block is still part of routing. Only
// the paint continues across it. The stop lines stay at real approaches.
function direction(e: RoadEdge, node: RoadNode) {
  return e.fromNodeIndex === node.index ? 1 : -1;
}

export function throughNodes(graph: RoadGraph, roads: readonly RoadEdge[]) {
  const ends = graph.nodes.map((): RoadEdge[] => []);
  for (const e of roads) {
    ends[e.fromNodeIndex]!.push(e);
    ends[e.toNodeIndex]!.push(e);
  }
  const through = new Set<number>();
  for (const node of graph.nodes) {
    const links = ends[node.index]!;
    if (node.hasSignal || links.length !== 2) continue;
    const a = links[0]!,
      b = links[1]!;
    if (
      a.oneWay !== b.oneWay ||
      a.streetName !== b.streetName ||
      a.surface !== b.surface ||
      a.laneCount !== b.laneCount ||
      a.roadHalfWidthM !== b.roadHalfWidthM ||
      a.laneWidthM !== b.laneWidthM
    )
      continue;
    const sign = direction(a, node) * direction(b, node);
    if (a.oneWay && sign === 1) continue;
    if (sign * (a.dirX * b.dirX + a.dirZ * b.dirZ) < -0.99999999) through.add(node.index);
  }
  return through;
}

// At a diagonal junction each approach owns the sector up to the
// bisector. A small unpainted gap separates two sets of markings
// without moving the traffic stop or the signal into the next block.
export function sectors(e: RoadEdge, roads: readonly RoadEdge[]) {
  function limits(atStart: boolean) {
    const node = atStart ? e.fromNodeIndex : e.toNodeIndex;
    let left = 0,
      right = 0;
    for (const r of roads) {
      if (e === r || (node !== r.fromNodeIndex && node !== r.toNodeIndex)) continue;
      const sign = node === r.fromNodeIndex ? 1 : -1;
      const forward = (atStart ? sign : -sign) * (r.dirX * e.dirX + r.dirZ * e.dirZ);
      const side = sign * (r.dirX * e.rightX + r.dirZ * e.rightZ);
      if (Math.abs(side) < 1e-7) continue;
      const slope = (1 + forward) / Math.abs(side);
      if (side < 0) left = Math.max(left, slope);
      else right = Math.max(right, slope);
    }
    return {
      cut: (offset: number, width: number) =>
        (Math.abs(offset) + width / 2 + 0.085) * (offset < 0 ? left : right) - e.setbackM,
      space: (sign: number, along: number) => {
        const slope = sign < 0 ? left : right;
        return slope > 0 ? (along + e.setbackM) / slope - 0.085 : Infinity;
      },
    };
  }
  return { start: limits(true), end: limits(false) };
}
export function roadSpan(
  e: RoadEdge,
  through: ReadonlySet<number>,
  stop: number,
  junction: ReturnType<typeof sectors>,
  offset: number,
  width: number,
) {
  const from = through.has(e.fromNodeIndex) ? -e.setbackM : stop;
  const to = e.lengthM + (through.has(e.toNodeIndex) ? e.setbackM : -stop);
  return {
    from: Math.max(from, junction.start.cut(offset, width)),
    to: Math.min(to, e.lengthM - junction.end.cut(offset, width)),
  };
}

export function lanePaint(roads: readonly RoadEdge[], through: ReadonlySet<number>) {
  const paint: LaneMarkerDef[] = [];
  for (const e of roads) {
    const junction = sectors(e, roads);
    const stop = e.district === 'highway' ? 0.25 : 1.33;
    const span = (offset: number, width: number) =>
      roadSpan(e, through, stop, junction, offset, width);
    const stripe = (
      offset: number,
      start: number,
      end: number,
      width: number,
      colorHex: number,
    ) => {
      const s = (start + end) * 0.5;
      paint.push({
        x: e.startX + e.dirX * s + e.rightX * offset,
        z: e.startZ + e.dirZ * s + e.rightZ * offset,
        halfWidthX: width * 0.5,
        halfLengthZ: (end - start) * 0.5,
        yawRad: e.yawRad,
        colorHex,
      });
    };
    // Two independently worn edges with unpainted pavement between.
    if (!e.oneWay) {
      // Wider expressway lines remain legible at the merge sight distance.
      const width = e.district === 'highway' ? 0.18 : 0.14;
      const center = 0.048 + width / 2;
      for (const offset of [-center, center]) {
        const { from, to } = span(offset, width);
        if (to > from) stripe(offset, from, to, width, 0xffcf36);
      }
    }
    // Centre dashes on the boundary between actual lanes. A shared
    // phase along the entire street survives reversed storage order.
    const origin = e.startX * e.dirX + e.startZ * e.dirZ;
    const period = 12;
    for (let i = 1; i < e.lanes.length; i++) {
      const midpoint = (e.lanes[i - 1]!.lateralOffsetM + e.lanes[i]!.lateralOffsetM) * 0.5;
      for (const offset of e.oneWay ? [midpoint] : [midpoint, -midpoint]) {
        const { from, to } = span(offset, 0.149);
        for (
          let d = period * Math.floor((origin + from) / period) - origin;
          d < to + 1.55;
          d += period
        ) {
          const lo = Math.max(d - 1.55, from);
          const hi = Math.min(d + 1.55, to);
          if (hi - lo <= 0.001) continue;
          stripe(offset, lo, hi, 0.149, 0xe2e8f0);
        }
      }
    }
  }
  return paint;
}
