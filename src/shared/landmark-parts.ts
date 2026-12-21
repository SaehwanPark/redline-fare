import type { LandmarkDef } from './city-pack';
import type { WallDef } from './world-layout';

// Local dimensions of individual solids. The gate opening and paths
// between boathouses must stay clear, including at their outer corners.
export function landmarkParts(lm: LandmarkDef) {
  if (lm.kind === 'chinatown_gate') {
    const gap = Math.max(6.2, lm.halfWidthX * 0.88);
    return [-gap, gap].map((x) => ({ x, z: 0, width: 1.89, length: 1.89, height: 1.96 }));
  }
  if (lm.kind !== 'boathouse_row') return [];
  const step = lm.halfLengthZ / 3;
  return Array.from({ length: 6 }, (_, i) => ({
    x: 0,
    z: -lm.halfLengthZ + (i + 0.5) * step,
    width: 1.61 * lm.halfWidthX,
    length: 0.83 * step,
    height: lm.heightM * (0.635 + 0.051 * (i % 2)),
  }));
}

export function landmarkWalls(lm: LandmarkDef): WallDef[] {
  if (lm.hasCollider) return [];
  const c = Math.cos(lm.yawRad),
    s = Math.sin(lm.yawRad);
  return landmarkParts(lm).map(({ x, z, width, length, height }, i) => ({
    fixture: 'masonry',
    id: lm.id + '_' + i,
    centerX: lm.x + x * c + z * s,
    centerZ: lm.z - x * s + z * c,
    halfWidthX: width / 2,
    halfLengthZ: length / 2,
    heightM: height,
    yawRad: lm.yawRad,
  }));
}
