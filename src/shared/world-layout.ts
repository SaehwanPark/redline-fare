import type { Track } from './circuit/track';
import type { streetLayout } from './street-layout';
import type { CityChunkDef, LandmarkDef, ParkZoneDef, PotholeDef, WaterZoneDef } from './city-pack';
import type { RoadEdge, BuildingBlockDef } from './road-graph';
import type { SurfaceTag, Vec3 } from './types';

export interface SurfacePadDef {
  readonly id: string;
  readonly surface: SurfaceTag;
  readonly centerX: number;
  readonly centerZ: number;
  readonly halfWidthX: number;
  readonly halfLengthZ: number;
  readonly yawRad?: number;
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
  readonly fixture?: 'tree' | 'lamp' | 'bench' | 'signal' | 'rail' | 'quay' | 'masonry';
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
  readonly circuit?: Track;
  readonly drivingRoads?: readonly RoadEdge[];
  readonly street?: ReturnType<typeof streetLayout>;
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
  readonly buildings?: readonly BuildingBlockDef[];
  readonly landmarks?: readonly LandmarkDef[];
  readonly potholes?: readonly PotholeDef[];
  readonly waterZones?: readonly WaterZoneDef[];
  readonly parkZones?: readonly ParkZoneDef[];
  readonly chunkSizeM?: number;
  readonly gridCount?: number;
  readonly chunks?: readonly CityChunkDef[];
}
