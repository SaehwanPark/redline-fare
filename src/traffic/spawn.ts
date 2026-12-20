import type { BuildingBlockDef } from '../shared/road-graph';

// An 18 m inset covers both ends of the sightline (chase camera offset
// and the vehicle including its light pools). Only consider solid, upright
// facades we can bound conservatively on the flat road graph.
const INSET_M = 18;
export const SCREEN_DISTANCE_M = 85;

export function screenedByBuilding(
  buildings: readonly BuildingBlockDef[],
  x: number,
  z: number,
  dx: number,
  dz: number,
): boolean {
  const distanceSq = dx * dx + dz * dz;
  if (distanceSq <= SCREEN_DISTANCE_M ** 2) return false;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i]!;
    if (b.heightM < 10 || b.yawRad) continue;
    const bx = b.centerX - x;
    const bz = b.centerZ - z;
    const along = (bx * dx + bz * dz) / distanceSq;
    if (along <= 0 || along >= 1) continue;
    if (
      Math.abs(bx - dx * along) < b.halfWidthX - INSET_M &&
      Math.abs(bz - dz * along) < b.halfLengthZ - INSET_M
    )
      return true;
  }
  return false;
}

interface Footprint {
  readonly lengthM: number;
  readonly widthM: number;
}

interface Occupant extends Footprint {
  readonly active: boolean;
  readonly edgeIndex: number;
  readonly laneIndex: number;
  readonly s: number;
  readonly worldX: number;
  readonly worldZ: number;
}

// Lane buckets describe the preceding update. Read live slots so cars
// placed in the same batch, crossing traffic and wrecks all count.
export function spawnClear(
  pool: readonly Occupant[],
  edge: number,
  lane: number,
  s: number,
  x: number,
  z: number,
  car: Footprint,
): boolean {
  const radius = Math.hypot(car.lengthM, car.widthM) * 0.5;
  for (let i = 0; i < pool.length; i++) {
    const n = pool[i]!;
    if (!n.active) continue;
    if (
      n.edgeIndex === edge &&
      n.laneIndex === lane &&
      Math.abs(n.s - s) < (n.lengthM + car.lengthM) * 0.5 + 4.5
    )
      return false;
    const dx = n.worldX - x;
    const dz = n.worldZ - z;
    const clearance = radius + Math.hypot(n.lengthM, n.widthM) * 0.5;
    if (dx * dx + dz * dz <= clearance * clearance) return false;
  }
  return true;
}
