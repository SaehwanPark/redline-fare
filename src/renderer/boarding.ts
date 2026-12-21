import { inRoad, sidewalk, streets } from '../shared/street-border';
import type { RoadGraph, CurbAnchor } from '../shared/road-graph';
import type { WorldLayout } from '../shared/world-layout';

export interface WaitingPlace {
  readonly anchor: CurbAnchor;
  readonly x: number;
  readonly z: number;
  readonly style: number;
}

// Use the same slabs as the render batch. Require a whole clear disc for
// both feet, the bag and the raised arm, even on a diagonal approach.
export function waitingPlaces(graph: RoadGraph, layout: WorldLayout) {
  const places: WaitingPlace[] = [];
  if (!layout.street) return places;
  const paving = layout.street.borders.props.filter((p) => p.size[1] === sidewalk.height);
  const roads = streets(graph);
  const radius = 0.792;
  function clear(x: number, z: number) {
    if (inRoad(roads, x, z, radius)) return false;
    let onSlab = false;
    for (const p of paving) {
      const dx = x - p.center[0],
        dz = z - p.center[2];
      if (dx * dx + dz * dz > 10) continue;
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw);
      if (
        Math.abs(dx * c - dz * s) + radius <= p.size[0] * 0.5 &&
        Math.abs(dx * s + dz * c) + radius <= p.size[2] * 0.5
      ) {
        onSlab = true;
        break;
      }
    }
    if (!onSlab) return false;
    for (const p of layout.walls) {
      const dx = x - p.centerX,
        dz = z - p.centerZ;
      const c = Math.cos(p.yawRad),
        s = Math.sin(p.yawRad);
      if (
        Math.abs(dx * c - dz * s) < p.halfWidthX + radius &&
        Math.abs(dx * s + dz * c) < p.halfLengthZ + radius
      )
        return false;
    }
    for (const b of layout.buildings ?? [])
      if (
        Math.abs(x - b.centerX) < b.halfWidthX + radius &&
        Math.abs(z - b.centerZ) < b.halfLengthZ + radius
      )
        return false;
    return true;
  }
  for (const [index, anchor] of graph.curbAnchors.entries()) {
    if (anchor.district === 'highway') continue;
    const edge = graph.edges[anchor.edgeIndex]!;
    const pos = anchor.pos;
    const curb =
      edge.roadHalfWidthM -
      ((pos.x - edge.startX) * anchor.rightX + (pos.z - edge.startZ) * anchor.rightZ);
    find: for (const back of [1.45, 1, 1.96, 0.48, 2.55, 0, -0.86, -1.46, -2.3, 3.15, -3.15]) {
      for (const inset of [1.88, 2.42, 1.33]) {
        const x = pos.x + (curb + inset) * anchor.rightX - back * anchor.dirX;
        const z = pos.z + (curb + inset) * anchor.rightZ - back * anchor.dirZ;
        if (clear(x, z)) {
          places.push({ anchor, x, z, style: index % 3 });
          break find;
        }
      }
    }
  }
  return places;
}
