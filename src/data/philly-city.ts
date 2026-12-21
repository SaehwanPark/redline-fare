import { landmarkWalls } from '../shared/landmark-parts';
import { streetLayout } from '../shared/street-layout';
import rawPhillyPack from './generated/philly-pack.json';
import {
  buildSpatialChunks,
  isDistrictTag,
  type CityDataPack,
  type CityPackJson,
  type LandmarkDef,
  type ParkZoneDef,
  type PotholeDef,
  type WaterZoneDef,
} from '../shared/city-pack';
import { buildRoadGraph, type BuildingBlockDef, type RoadGraph } from '../shared/road-graph';
import { isSurfaceTag } from '../shared/surfaces';
import type {
  ConeDef,
  LaneMarkerDef,
  SurfacePadDef,
  WallDef,
  WorldLayout,
} from '../shared/world-layout';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isLandmarkKind(value: unknown): value is LandmarkDef['kind'] {
  return (
    value === 'city_hall' ||
    value === 'art_museum' ||
    value === 'boathouse_row' ||
    value === 'station_30th' ||
    value === 'chinatown_gate' ||
    value === 'independence_hall'
  );
}

function parseCityPackJson(raw: unknown): CityPackJson {
  if (!isRecord(raw) || raw.schemaVersion !== 1) {
    throw new Error('Invalid CityPackJson: schemaVersion must equal 1');
  }
  if (
    typeof raw.id !== 'string' ||
    typeof raw.name !== 'string' ||
    !isFiniteNum(raw.chunkSizeM) ||
    !isRecord(raw.metadata) ||
    !isRecord(raw.roadGraphDef) ||
    !Array.isArray(raw.landmarks) ||
    !Array.isArray(raw.potholes) ||
    !Array.isArray(raw.waterZones) ||
    !Array.isArray(raw.parkZones)
  ) {
    throw new Error('Invalid CityPackJson: missing required top-level fields');
  }

  const rg = raw.roadGraphDef;
  if (
    typeof rg.name !== 'string' ||
    !isFiniteNum(rg.halfExtentM) ||
    !isFiniteNum(rg.intersectionSetbackM) ||
    !Array.isArray(rg.nodes) ||
    !Array.isArray(rg.edges) ||
    !Array.isArray(rg.curbAnchors) ||
    !Array.isArray(rg.buildings) ||
    typeof rg.spawnNodeId !== 'string' ||
    typeof rg.spawnEdgeId !== 'string'
  ) {
    throw new Error('Invalid CityPackJson: malformed roadGraphDef');
  }

  for (const e of rg.edges) {
    if (!isRecord(e) || !isSurfaceTag(e.surface) || !isDistrictTag(e.district)) {
      throw new Error('Invalid CityPackJson: edge has unknown surface or district tag');
    }
  }

  const landmarks: LandmarkDef[] = [];
  for (const lm of raw.landmarks) {
    if (
      !isRecord(lm) ||
      !isLandmarkKind(lm.kind) ||
      !isDistrictTag(lm.district) ||
      typeof lm.id !== 'string' ||
      typeof lm.name !== 'string' ||
      !isFiniteNum(lm.x) ||
      !isFiniteNum(lm.z) ||
      !isFiniteNum(lm.yawRad) ||
      !isFiniteNum(lm.halfWidthX) ||
      !isFiniteNum(lm.halfLengthZ) ||
      !isFiniteNum(lm.heightM) ||
      typeof lm.hasCollider !== 'boolean' ||
      !isFiniteNum(lm.primaryColorHex) ||
      !isFiniteNum(lm.accentColorHex)
    ) {
      throw new Error('Invalid CityPackJson: malformed landmark entry');
    }
    const base: LandmarkDef = {
      id: lm.id,
      kind: lm.kind,
      name: lm.name,
      district: lm.district,
      x: lm.x,
      z: lm.z,
      yawRad: lm.yawRad,
      halfWidthX: lm.halfWidthX,
      halfLengthZ: lm.halfLengthZ,
      heightM: lm.heightM,
      hasCollider: lm.hasCollider,
      primaryColorHex: lm.primaryColorHex,
      accentColorHex: lm.accentColorHex,
      ...(isFiniteNum(lm.nightEmissiveHex) ? { nightEmissiveHex: lm.nightEmissiveHex } : {}),
      ...(lm.isExpressHotspot === true ? { isExpressHotspot: true } : {}),
    };
    landmarks.push(base);
  }

  const potholes: PotholeDef[] = [];
  for (const ph of raw.potholes) {
    if (
      !isRecord(ph) ||
      typeof ph.id !== 'string' ||
      !isFiniteNum(ph.x) ||
      !isFiniteNum(ph.z) ||
      !isFiniteNum(ph.radiusM) ||
      !isFiniteNum(ph.depthM) ||
      !isDistrictTag(ph.district)
    ) {
      throw new Error('Invalid CityPackJson: malformed pothole entry');
    }
    potholes.push({
      id: ph.id,
      x: ph.x,
      z: ph.z,
      radiusM: ph.radiusM,
      depthM: ph.depthM,
      district: ph.district,
    });
  }

  const waterZones: WaterZoneDef[] = [];
  for (const wz of raw.waterZones) {
    if (
      !isRecord(wz) ||
      typeof wz.id !== 'string' ||
      typeof wz.name !== 'string' ||
      !isFiniteNum(wz.x) ||
      !isFiniteNum(wz.z) ||
      !isFiniteNum(wz.halfWidthX) ||
      !isFiniteNum(wz.halfLengthZ) ||
      !isFiniteNum(wz.yawRad) ||
      !isFiniteNum(wz.colorHex)
    ) {
      throw new Error('Invalid CityPackJson: malformed waterZone entry');
    }
    waterZones.push({
      id: wz.id,
      name: wz.name,
      x: wz.x,
      z: wz.z,
      halfWidthX: wz.halfWidthX,
      halfLengthZ: wz.halfLengthZ,
      yawRad: wz.yawRad,
      colorHex: wz.colorHex,
    });
  }

  const parkZones: ParkZoneDef[] = [];
  for (const pk of raw.parkZones) {
    if (
      !isRecord(pk) ||
      typeof pk.id !== 'string' ||
      typeof pk.name !== 'string' ||
      !isFiniteNum(pk.x) ||
      !isFiniteNum(pk.z) ||
      !isFiniteNum(pk.halfWidthX) ||
      !isFiniteNum(pk.halfLengthZ) ||
      !isFiniteNum(pk.yawRad) ||
      !isFiniteNum(pk.colorHex)
    ) {
      throw new Error('Invalid CityPackJson: malformed parkZone entry');
    }
    parkZones.push({
      id: pk.id,
      name: pk.name,
      x: pk.x,
      z: pk.z,
      halfWidthX: pk.halfWidthX,
      halfLengthZ: pk.halfLengthZ,
      yawRad: pk.yawRad,
      colorHex: pk.colorHex,
    });
  }

  const m = raw.metadata;
  const bbox =
    Array.isArray(m.bboxWgs84) && m.bboxWgs84.length === 4
      ? ([
          Number(m.bboxWgs84[0]),
          Number(m.bboxWgs84[1]),
          Number(m.bboxWgs84[2]),
          Number(m.bboxWgs84[3]),
        ] as const)
      : ([39.941, -75.188, 39.969, -75.143] as const);
  const comp =
    Array.isArray(m.compressedSizeM) && m.compressedSizeM.length === 2
      ? ([Number(m.compressedSizeM[0]), Number(m.compressedSizeM[1])] as const)
      : ([2000, 2000] as const);

  return {
    schemaVersion: 1,
    id: raw.id,
    name: raw.name,
    chunkSizeM: raw.chunkSizeM,
    metadata: {
      source: typeof m.source === 'string' ? m.source : 'OpenStreetMap',
      license: typeof m.license === 'string' ? m.license : 'ODbL-1.0',
      attributionDate: typeof m.attributionDate === 'string' ? m.attributionDate : '2026-12-19',
      bboxWgs84: bbox,
      compressedSizeM: comp,
      note: typeof m.note === 'string' ? m.note : '',
    },
    roadGraphDef: rg as unknown as CityPackJson['roadGraphDef'],
    landmarks,
    potholes,
    waterZones,
    parkZones,
  };
}

function buildCityPackFromJson(json: CityPackJson): CityDataPack {
  const graph: RoadGraph = buildRoadGraph(json.roadGraphDef);
  const halfExtentM = json.roadGraphDef.halfExtentM;
  const chunkSizeM = json.chunkSizeM;
  const surfacePads: SurfacePadDef[] = [];
  const laneMarkers: LaneMarkerDef[] = [];
  const seenPairs = new Set<string>();

  for (const edge of graph.edges) {
    const a = edge.fromNodeIndex;
    const b = edge.toNodeIndex;
    const pairKey = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const nA = graph.nodes[a]!;
    const nB = graph.nodes[b]!;
    const fullLen = Math.hypot(nB.x - nA.x, nB.z - nA.z);
    const cx = (nA.x + nB.x) * 0.5;
    const cz = (nA.z + nB.z) * 0.5;
    const isAlignedNS = Math.abs(edge.dirX) < 0.05;
    const isAlignedEW = Math.abs(edge.dirZ) < 0.05;

    if (edge.surface !== 'asphalt') {
      surfacePads.push({
        id: `pad_${edge.id}`,
        surface: edge.surface,
        centerX: cx,
        centerZ: cz,
        halfWidthX: isAlignedNS
          ? edge.roadHalfWidthM
          : isAlignedEW
            ? fullLen * 0.5
            : edge.roadHalfWidthM,
        halfLengthZ: isAlignedEW
          ? edge.roadHalfWidthM
          : isAlignedNS
            ? fullLen * 0.5
            : fullLen * 0.5,
        ...(!isAlignedNS && !isAlignedEW ? { yawRad: edge.yawRad } : {}),
        label: edge.surface === 'cobblestone' ? 'COBBLE' : 'TROLLEY',
      });
    }

    // Road center yellow stripe on two-way roads (kept concise to save instance count)
    if (!edge.oneWay && fullLen >= 24) {
      laneMarkers.push({
        x: cx,
        z: cz,
        halfWidthX: isAlignedEW ? edge.lengthM * 0.48 : 0.14,
        halfLengthZ: isAlignedEW ? 0.14 : edge.lengthM * 0.48,
        yawRad: isAlignedNS || isAlignedEW ? 0 : edge.yawRad,
        colorHex: 0xfacc15,
      });
    }

    // Subtle white dashed divider on multi-lane corridors
    if (edge.laneCount >= 2 && edge.lengthM >= 36) {
      const dashCount = Math.min(5, Math.max(2, Math.floor(edge.lengthM / 20)));
      const dividerOffset = Math.max(3.2, edge.roadHalfWidthM - edge.laneWidthM);
      const offsets = edge.oneWay ? [0] : [-dividerOffset, dividerOffset];
      for (let d = 0; d < dashCount; d += 1) {
        const t = (d + 0.5) / dashCount - 0.5;
        const along = t * (edge.lengthM * 0.88);
        for (const lat of offsets) {
          laneMarkers.push({
            x: cx + edge.dirX * along + edge.rightX * lat,
            z: cz + edge.dirZ * along + edge.rightZ * lat,
            halfWidthX: isAlignedEW ? 1.8 : 0.11,
            halfLengthZ: isAlignedEW ? 0.11 : 1.8,
            yawRad: isAlignedNS || isAlignedEW ? 0 : edge.yawRad,
            colorHex: 0xe2e8f0,
          });
        }
      }
    }
  }

  // Segment perimeter walls into 200m chunks so 3x3 chunk activation keeps walls active locally
  const walls: WallDef[] = [];
  const segCount = Math.ceil((halfExtentM * 2) / chunkSizeM);
  const thick = 2.0;
  const wallH = 3.2;
  for (let i = 0; i < segCount; i += 1) {
    const start = -halfExtentM + i * chunkSizeM;
    const mid = start + chunkSizeM * 0.5;
    const hw = chunkSizeM * 0.5;
    walls.push(
      {
        id: `pw_n_${i}`,
        centerX: mid,
        centerZ: -halfExtentM + 1,
        halfWidthX: hw,
        heightM: wallH,
        halfLengthZ: thick * 0.5,
        yawRad: 0,
      },
      {
        id: `pw_s_${i}`,
        centerX: mid,
        centerZ: halfExtentM - 1,
        halfWidthX: hw,
        heightM: wallH,
        halfLengthZ: thick * 0.5,
        yawRad: 0,
      },
      {
        id: `pw_w_${i}`,
        centerX: -halfExtentM + 1,
        centerZ: mid,
        halfWidthX: thick * 0.5,
        heightM: wallH,
        halfLengthZ: hw,
        yawRad: 0,
      },
      {
        id: `pw_e_${i}`,
        centerX: halfExtentM - 1,
        centerZ: mid,
        halfWidthX: thick * 0.5,
        heightM: wallH,
        halfLengthZ: hw,
        yawRad: 0,
      },
    );
  }

  // Small destructible cones on Broad St / South St / Parkway edges
  const cones: ConeDef[] = [
    { id: 'philly_cone_0', x: 9.5, z: 260 },
    { id: 'philly_cone_1', x: 9.5, z: 256 },
    { id: 'philly_cone_2', x: -9.5, z: -130 },
    { id: 'philly_cone_3', x: -9.5, z: -134 },
    { id: 'philly_cone_4', x: 10.0, z: -410 },
    { id: 'philly_cone_5', x: 14.0, z: -410 },
    { id: 'philly_cone_6', x: -628, z: -610 },
    { id: 'philly_cone_7', x: -632, z: -614 },
  ];

  const buildings: readonly BuildingBlockDef[] = graph.buildings;
  const street = streetLayout(graph, json);
  walls.push(...street.obstacles, ...street.borders.rails);
  for (const river of street.rivers) walls.push(...river.walls);
  for (const landmark of json.landmarks) walls.push(...landmarkWalls(landmark));
  const curbs = street.borders.curbs;
  const { gridCount, chunks } = buildSpatialChunks(
    halfExtentM,
    chunkSizeM,
    graph,
    buildings,
    walls,
    curbs,
    json.landmarks,
    json.potholes,
    surfacePads,
  );

  const worldLayout: WorldLayout = {
    name: json.name,
    halfExtentM,
    baseSurface: 'asphalt',
    spawnPos: { ...graph.spawnPos },
    spawnYawRad: graph.spawnYawRad,
    testBoxSpawnPos: { x: 20, y: 5.5, z: 280 },
    surfacePads,
    street,
    curbs,
    walls,
    cones,
    laneMarkers,
    buildings,
    landmarks: json.landmarks,
    potholes: json.potholes,
    waterZones: json.waterZones,
    parkZones: json.parkZones,
    chunkSizeM,
    gridCount,
    chunks,
  };

  return {
    id: json.id,
    name: json.name,
    schemaVersion: 1,
    halfExtentM,
    chunkSizeM,
    gridCount,
    metadata: json.metadata,
    roadGraph: graph,
    worldLayout,
    landmarks: json.landmarks,
    potholes: json.potholes,
    waterZones: json.waterZones,
    parkZones: json.parkZones,
    chunks,
  };
}

export const PHILLY_CITY_PACK: CityDataPack = buildCityPackFromJson(
  parseCityPackJson(rawPhillyPack),
);
export const PHILLY_GRAPH: RoadGraph = PHILLY_CITY_PACK.roadGraph;
export const PHILLY_WORLD_LAYOUT: WorldLayout = PHILLY_CITY_PACK.worldLayout;
