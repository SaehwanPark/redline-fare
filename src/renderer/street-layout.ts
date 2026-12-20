import type { RoadGraph } from '../shared/road-graph';
import type { WorldLayout } from '../shared/world-layout';
import { inRoad, streets } from './roadway';
import type { Placement } from './nearby-instances';

const foliage = [
  0x547946, 0x6c8b3c, 0x406844, 0x317156, 0xaeb24a, 0x72984b, 0x487251, 0x96ad44, 0xa86731,
];
const banners = [0xa43732, 0x1d6779, 0xd29229, 0x345491];

/** Derive detail from the same road and park footprints used to build the
 * city. Nothing in this layout changes a collider or the route graph. */
export function streetLayout(graph: RoadGraph, layout: WorldLayout) {
  const trees: Placement[] = [],
    benches: Placement[] = [],
    flags: Placement[] = [],
    lamps: Placement[] = [];
  const edges = streets(graph);
  const occupied: [number, number][] = [];
  function clear(x: number, z: number, margin: number) {
    if (inRoad(edges, x, z, margin)) return false;
    for (const water of layout.waterZones ?? []) {
      const x0 = x - water.x,
        z0 = z - water.z;
      const c = Math.cos(water.yawRad),
        s = Math.sin(water.yawRad);
      if (
        Math.abs(x0 * c - z0 * s) < water.halfWidthX + margin &&
        Math.abs(x0 * s + z0 * c) < water.halfLengthZ + margin
      )
        return false;
    }
    for (const curb of graph.curbAnchors) {
      const dx = x - curb.pos.x,
        dz = z - curb.pos.z;
      if (
        Math.abs(dx * curb.dirX + dz * curb.dirZ) < curb.lengthM / 2 + 5 &&
        Math.abs(dx * curb.rightX + dz * curb.rightZ) < curb.widthM / 2 + margin + 2
      )
        return false;
    }
    for (const b of graph.buildings) {
      if (
        Math.abs(x - b.centerX) < b.halfWidthX + margin + 1.5 &&
        Math.abs(z - b.centerZ) < b.halfLengthZ + margin + 1.5
      )
        return false;
    }
    for (const l of layout.landmarks ?? []) {
      if (
        Math.abs(x - l.x) < l.halfWidthX + margin + 2 &&
        Math.abs(z - l.z) < l.halfLengthZ + margin + 2
      )
        return false;
    }
    for (let i = 0; i < occupied.length; i++) {
      const point = occupied[i]!;
      if ((point[0] - x) ** 2 + (point[1] - z) ** 2 < 16) return false;
    }
    occupied.push([x, z]);
    return true;
  }
  function placeTree(x: number, z: number, seed: number, large: boolean) {
    const size = (large ? 1.17 : 0.83) + (0.26 * ((seed * 37) % 11)) / 11;
    trees.push({
      center: [x, 0, z],
      size: [size, size, size],
      yaw: seed * 1.137,
      color: foliage[seed % foliage.length]!,
    });
  }

  for (const [i, e] of edges.entries()) {
    const highway = e.district === 'highway';
    const park = e.district === 'parkway';
    const spacing = highway ? 49 : park ? 31 : 26;
    const sections = Math.max(1, Math.floor((e.lengthM - 2) / spacing));
    const step = e.lengthM / sections;
    if (step < 16) continue;
    for (const side of [-1, 1]) {
      const yaw = e.yawRad + (side > 0 ? 0 : Math.PI);
      for (let j = 0; j < sections; j++) {
        const seed = i * 71 + j * 13 + (side + 1) * 4;
        const d = (j + 0.54) * step;
        const lateral = side * (e.roadHalfWidthM + 1.16);
        const lx = e.startX + e.dirX * d + e.rightX * lateral;
        const lz = e.startZ + e.dirZ * d + e.rightZ * lateral;
        if (clear(lx, lz, 0.65)) {
          lamps.push({ center: [lx, 0, lz], size: [1, 1, 1], yaw, color: 0xffffff });
          if (park || (!highway && e.isMajor && seed % 2 === 0)) {
            flags.push({
              center: [lx, 0, lz],
              size: [1, 1, 1],
              yaw,
              color: banners[seed % banners.length]!,
            });
          }
        }
        if (highway) continue;
        const treesPerSpan = park ? 2 : 1;
        for (let k = 0; k < treesPerSpan; k++) {
          const along = (j + (k + 0.34) / treesPerSpan) * step;
          const across = side * (e.roadHalfWidthM + (park ? 3.94 : 2.45));
          const x = e.startX + e.dirX * along + e.rightX * across;
          const z = e.startZ + e.dirZ * along + e.rightZ * across;
          if (clear(x, z, 2.18)) placeTree(x, z, seed + k, park);
        }
        if (seed % 3 === 0 || park) {
          const along = (j + 0.791) * step;
          const x = e.startX + e.dirX * along + e.rightX * side * (e.roadHalfWidthM + 2.634);
          const z = e.startZ + e.dirZ * along + e.rightZ * side * (e.roadHalfWidthM + 2.634);
          if (clear(x, z, 1.687))
            benches.push({ center: [x, 0.127, z], size: [1, 1, 1], yaw, color: 0xffffff });
        }
      }
    }
  }
  for (const [n, park] of (layout.parkZones ?? []).entries()) {
    for (let i = 0; i < 86; i++) {
      const x = park.x + park.halfWidthX * Math.sin(7.218 * i);
      const z = park.z + park.halfLengthZ * Math.cos(i * 1.817);
      if (clear(x, z, 3.35)) placeTree(x, z, i + 115 * n, true);
    }
  }
  return { trees, benches, flags, lamps };
}
