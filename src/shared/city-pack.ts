import type { BuildingBlockDef, DistrictTag, RoadGraph, RoadGraphDef } from './road-graph';
import type { WorldLayout } from './world-layout';

export const DEFAULT_CHUNK_SIZE_M = 200;

export type LandmarkKind =
  | 'city_hall'
  | 'art_museum'
  | 'boathouse_row'
  | 'station_30th'
  | 'chinatown_gate'
  | 'independence_hall';

export interface LandmarkDef {
  readonly id: string;
  readonly kind: LandmarkKind;
  readonly name: string;
  readonly district: DistrictTag;
  readonly x: number;
  readonly z: number;
  readonly yawRad: number;
  readonly halfWidthX: number;
  readonly halfLengthZ: number;
  readonly heightM: number;
  readonly hasCollider: boolean;
  readonly primaryColorHex: number;
  readonly accentColorHex: number;
  readonly nightEmissiveHex?: number;
  readonly isExpressHotspot?: boolean;
}

export interface PotholeDef {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radiusM: number;
  readonly depthM: number;
  readonly district: DistrictTag;
}

export interface WaterZoneDef {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly halfWidthX: number;
  readonly halfLengthZ: number;
  readonly yawRad: number;
  readonly colorHex: number;
}

export interface ParkZoneDef {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly halfWidthX: number;
  readonly halfLengthZ: number;
  readonly yawRad: number;
  readonly colorHex: number;
}

/**
 * Spatial chunk index entry (200m x 200m cell).
 * Static collider arrays hold indices into `WorldLayout` lists so each collider is created
 * exactly once in Rapier and enabled/disabled based on the player's 3x3 chunk neighborhood.
 */
export interface CityChunkDef {
  readonly index: number;
  readonly cx: number;
  readonly cz: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly buildingIndices: readonly number[];
  readonly wallIndices: readonly number[];
  readonly curbIndices: readonly number[];
  readonly landmarkIndices: readonly number[];
  readonly edgeIndices: readonly number[];
  readonly potholeIndices: readonly number[];
  readonly surfacePadIndices: readonly number[];
}

export interface CityPackMetadata {
  readonly source: string;
  readonly license: string;
  readonly attributionDate: string;
  readonly bboxWgs84: readonly [number, number, number, number];
  readonly compressedSizeM: readonly [number, number];
  readonly note: string;
}

export interface CityPackJson {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly chunkSizeM: number;
  readonly metadata: CityPackMetadata;
  readonly roadGraphDef: RoadGraphDef;
  readonly landmarks: readonly LandmarkDef[];
  readonly potholes: readonly PotholeDef[];
  readonly waterZones: readonly WaterZoneDef[];
  readonly parkZones: readonly ParkZoneDef[];
  readonly districtBounds?: readonly {
    readonly district: DistrictTag;
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  }[];
  readonly chunks?: readonly CityChunkDef[];
}

export interface CityDataPack {
  readonly id: string;
  readonly name: string;
  readonly schemaVersion: 1;
  readonly halfExtentM: number;
  readonly chunkSizeM: number;
  readonly gridCount: number;
  readonly metadata: CityPackMetadata;
  readonly roadGraph: RoadGraph;
  readonly worldLayout: WorldLayout;
  readonly landmarks: readonly LandmarkDef[];
  readonly potholes: readonly PotholeDef[];
  readonly waterZones: readonly WaterZoneDef[];
  readonly parkZones: readonly ParkZoneDef[];
  readonly chunks: readonly CityChunkDef[];
}

export function chunkAxis(
  value: number,
  halfExtentM: number,
  chunkSizeM: number,
  gridCount: number,
): number {
  return Math.max(0, Math.min(gridCount - 1, Math.floor((value + halfExtentM) / chunkSizeM)));
}

export function worldToChunkCoord(
  x: number,
  z: number,
  halfExtentM: number,
  chunkSizeM: number,
  gridCount: number,
): { cx: number; cz: number } {
  const cx = chunkAxis(x, halfExtentM, chunkSizeM, gridCount);
  const cz = chunkAxis(z, halfExtentM, chunkSizeM, gridCount);
  return { cx, cz };
}

export function chunkIndexFromCoord(cx: number, cz: number, gridCount: number): number {
  return cz * gridCount + cx;
}

/**
 * Populates `out` with up to 9 chunk indices forming the 3x3 neighborhood around (x, z).
 * Zero allocations when caller passes a reusable Uint16Array / number[].
 */
export function fillActiveChunkIndices3x3(
  x: number,
  z: number,
  halfExtentM: number,
  chunkSizeM: number,
  gridCount: number,
  out: number[],
): number {
  out.length = 0;
  const cx = chunkAxis(x, halfExtentM, chunkSizeM, gridCount);
  const cz = chunkAxis(z, halfExtentM, chunkSizeM, gridCount);

  for (let dz = -1; dz <= 1; dz += 1) {
    const nz = cz + dz;
    if (nz < 0 || nz >= gridCount) continue;
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = cx + dx;
      if (nx < 0 || nx >= gridCount) continue;
      out.push(chunkIndexFromCoord(nx, nz, gridCount));
    }
  }
  return out.length;
}

function aabbOverlapsChunk(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  chunkMinX: number,
  chunkMaxX: number,
  chunkMinZ: number,
  chunkMaxZ: number,
): boolean {
  return maxX >= chunkMinX && minX <= chunkMaxX && maxZ >= chunkMinZ && minZ <= chunkMaxZ;
}

function rotatedHalfExtents(hw: number, hl: number, yawRad: number): { rx: number; rz: number } {
  if (Math.abs(yawRad) < 1e-4) return { rx: hw, rz: hl };
  const c = Math.abs(Math.cos(yawRad));
  const s = Math.abs(Math.sin(yawRad));
  return { rx: hw * c + hl * s, rz: hw * s + hl * c };
}

/**
 * Deterministically builds 200m x 200m spatial chunks covering [-halfExtentM, +halfExtentM]^2.
 * Each overlapping static object registers its index in every chunk whose bounds it touches so
 * the active 3x3 window never drops a boundary collider or duplicates a Rapier body.
 */
export function buildSpatialChunks(
  halfExtentM: number,
  chunkSizeM: number,
  roadGraph: Readonly<RoadGraph>,
  buildings: readonly BuildingBlockDef[],
  walls: readonly {
    centerX: number;
    centerZ: number;
    halfWidthX: number;
    halfLengthZ: number;
    yawRad: number;
  }[],
  curbs: readonly {
    centerX: number;
    centerZ: number;
    halfWidthX: number;
    halfLengthZ: number;
    yawRad: number;
  }[],
  landmarks: readonly LandmarkDef[],
  potholes: readonly PotholeDef[],
  surfacePads: readonly {
    centerX: number;
    centerZ: number;
    halfWidthX: number;
    halfLengthZ: number;
  }[],
): { gridCount: number; chunks: CityChunkDef[] } {
  const gridCount = Math.max(1, Math.ceil((halfExtentM * 2) / chunkSizeM));
  const total = gridCount * gridCount;
  const buildingLists: number[][] = Array.from({ length: total }, () => []);
  const wallLists: number[][] = Array.from({ length: total }, () => []);
  const curbLists: number[][] = Array.from({ length: total }, () => []);
  const landmarkLists: number[][] = Array.from({ length: total }, () => []);
  const edgeLists: number[][] = Array.from({ length: total }, () => []);
  const potholeLists: number[][] = Array.from({ length: total }, () => []);
  const padLists: number[][] = Array.from({ length: total }, () => []);

  const addBox = (
    lists: number[][],
    itemIdx: number,
    cx: number,
    cz: number,
    hw: number,
    hl: number,
    yawRad = 0,
  ): void => {
    const { rx, rz } = rotatedHalfExtents(hw, hl, yawRad);
    const x0 = cx - rx;
    const x1 = cx + rx;
    const z0 = cz - rz;
    const z1 = cz + rz;
    const cMin = worldToChunkCoord(x0, z0, halfExtentM, chunkSizeM, gridCount);
    const cMax = worldToChunkCoord(x1, z1, halfExtentM, chunkSizeM, gridCount);
    for (let gz = cMin.cz; gz <= cMax.cz; gz += 1) {
      for (let gx = cMin.cx; gx <= cMax.cx; gx += 1) {
        const chMinX = -halfExtentM + gx * chunkSizeM;
        const chMinZ = -halfExtentM + gz * chunkSizeM;
        if (
          aabbOverlapsChunk(
            x0,
            x1,
            z0,
            z1,
            chMinX,
            chMinX + chunkSizeM,
            chMinZ,
            chMinZ + chunkSizeM,
          )
        ) {
          lists[chunkIndexFromCoord(gx, gz, gridCount)]?.push(itemIdx);
        }
      }
    }
  };

  for (let i = 0; i < buildings.length; i += 1) {
    const b = buildings[i]!;
    addBox(buildingLists, i, b.centerX, b.centerZ, b.halfWidthX, b.halfLengthZ, b.yawRad ?? 0);
  }
  for (let i = 0; i < walls.length; i += 1) {
    const w = walls[i]!;
    addBox(wallLists, i, w.centerX, w.centerZ, w.halfWidthX, w.halfLengthZ, w.yawRad);
  }
  for (let i = 0; i < curbs.length; i += 1) {
    const c = curbs[i]!;
    addBox(curbLists, i, c.centerX, c.centerZ, c.halfWidthX, c.halfLengthZ, c.yawRad);
  }
  for (let i = 0; i < landmarks.length; i += 1) {
    const l = landmarks[i]!;
    addBox(landmarkLists, i, l.x, l.z, l.halfWidthX, l.halfLengthZ, l.yawRad);
  }
  for (let i = 0; i < roadGraph.edges.length; i += 1) {
    const e = roadGraph.edges[i]!;
    const minX = Math.min(e.startX, e.endX) - e.roadHalfWidthM;
    const maxX = Math.max(e.startX, e.endX) + e.roadHalfWidthM;
    const minZ = Math.min(e.startZ, e.endZ) - e.roadHalfWidthM;
    const maxZ = Math.max(e.startZ, e.endZ) + e.roadHalfWidthM;
    addBox(
      edgeLists,
      i,
      (minX + maxX) * 0.5,
      (minZ + maxZ) * 0.5,
      (maxX - minX) * 0.5,
      (maxZ - minZ) * 0.5,
    );
  }
  for (let i = 0; i < potholes.length; i += 1) {
    const p = potholes[i]!;
    addBox(potholeLists, i, p.x, p.z, p.radiusM, p.radiusM);
  }
  for (let i = 0; i < surfacePads.length; i += 1) {
    const s = surfacePads[i]!;
    addBox(padLists, i, s.centerX, s.centerZ, s.halfWidthX, s.halfLengthZ);
  }

  const chunks: CityChunkDef[] = [];
  for (let cz = 0; cz < gridCount; cz += 1) {
    for (let cx = 0; cx < gridCount; cx += 1) {
      const idx = chunkIndexFromCoord(cx, cz, gridCount);
      const minX = -halfExtentM + cx * chunkSizeM;
      const minZ = -halfExtentM + cz * chunkSizeM;
      chunks.push({
        index: idx,
        cx,
        cz,
        minX,
        maxX: minX + chunkSizeM,
        minZ,
        maxZ: minZ + chunkSizeM,
        buildingIndices: buildingLists[idx] ?? [],
        wallIndices: wallLists[idx] ?? [],
        curbIndices: curbLists[idx] ?? [],
        landmarkIndices: landmarkLists[idx] ?? [],
        edgeIndices: edgeLists[idx] ?? [],
        potholeIndices: potholeLists[idx] ?? [],
        surfacePadIndices: padLists[idx] ?? [],
      });
    }
  }
  return { gridCount, chunks };
}

export function isDistrictTag(value: unknown): value is DistrictTag {
  return (
    value === 'center_city' || value === 'parkway' || value === 'old_city' || value === 'highway'
  );
}
