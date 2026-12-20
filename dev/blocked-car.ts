import { PHILLY_GRAPH } from '../src/data/philly-city';

// Independent of the placement heuristic. Intersect sightlines with the
// actual facade slabs. One block must cover all four corners of a 24×24 m
// footprint (vehicle, shadows and lights) and all heights up to the eye.
// A zero half-span explicitly measures just the centre in the density sweep.
export function behindBuilding(
  eye: { x: number; y: number; z: number },
  x: number,
  z: number,
  halfSpan = 12,
) {
  const corners = halfSpan ? [-halfSpan, halfSpan] : [0];
  outer: for (const b of PHILLY_GRAPH.buildings) {
    if (b.yawRad || b.heightM < Math.max(5, eye.y)) continue;
    const bx = b.centerX - eye.x;
    const bz = b.centerZ - eye.z;
    if (Math.abs(bx) <= b.halfWidthX && Math.abs(bz) <= b.halfLengthZ) continue;
    for (const side of corners) {
      const dx = x + side - eye.x;
      if (dx === 0 && Math.abs(bx) >= b.halfWidthX) continue outer;
      const midX = dx === 0 ? 0 : bx / dx;
      const halfX = b.halfWidthX / Math.abs(dx);
      for (const end of corners) {
        const dz = z + end - eye.z;
        if (dz === 0 && Math.abs(bz) >= b.halfLengthZ) continue outer;
        const midZ = dz === 0 ? 0 : bz / dz;
        const halfZ = b.halfLengthZ / Math.abs(dz);
        if (Math.max(0, midX - halfX, midZ - halfZ) >= Math.min(1, midX + halfX, midZ + halfZ))
          continue outer;
      }
    }
    return true;
  }
  return false;
}
