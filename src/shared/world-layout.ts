import type { SurfaceTag, Vec3 } from './types';

export interface SurfacePadDef {
  readonly id: string;
  readonly surface: SurfaceTag;
  readonly centerX: number;
  readonly centerZ: number;
  readonly halfWidthX: number;
  readonly halfLengthZ: number;
  readonly label: string;
}

export interface CurbDef {
  readonly id: string;
  readonly centerX: number;
  readonly centerZ: number;
  readonly halfWidthX: number;
  readonly heightM: number;
  readonly halfLengthZ: number;
  readonly yawRad: number;
}

export interface WallDef {
  readonly id: string;
  readonly centerX: number;
  readonly centerZ: number;
  readonly halfWidthX: number;
  readonly heightM: number;
  readonly halfLengthZ: number;
  readonly yawRad: number;
}

export interface ConeDef {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

export interface LaneMarkerDef {
  readonly x: number;
  readonly z: number;
  readonly halfWidthX: number;
  readonly halfLengthZ: number;
  readonly yawRad: number;
  readonly colorHex: number;
}

export interface WorldLayout {
  readonly name: string;
  readonly halfExtentM: number;
  readonly baseSurface: SurfaceTag;
  readonly spawnPos: Vec3;
  readonly spawnYawRad: number;
  readonly testBoxSpawnPos: Vec3;
  readonly surfacePads: readonly SurfacePadDef[];
  readonly curbs: readonly CurbDef[];
  readonly walls: readonly WallDef[];
  readonly cones: readonly ConeDef[];
  readonly laneMarkers: readonly LaneMarkerDef[];
}
