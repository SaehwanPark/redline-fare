import type { SurfaceTag, Vec3 } from './types';

export type DistrictTag = 'center_city' | 'parkway' | 'old_city' | 'highway';

export interface RoadNodeDef {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly hasSignal: boolean;
  readonly signalCycleSec: number;
  readonly signalOffsetSec: number;
  readonly label: string;
}

export interface RoadNode extends RoadNodeDef {
  readonly index: number;
  readonly incomingEdgeIndices: readonly number[];
  readonly outgoingEdgeIndices: readonly number[];
}

export interface RoadEdgeDef {
  readonly id: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly streetName: string;
  readonly district: DistrictTag;
  readonly surface: SurfaceTag;
  readonly speedLimitMs: number;
  readonly laneCount: number;
  readonly laneWidthM: number;
  readonly oneWay: boolean;
  readonly isMajor: boolean;
  /** Offset of lane-0 inner curb edge relative to road centerline (m). For two-way roads, positive = right of travel. */
  readonly roadHalfWidthM: number;
}

export interface LaneDef {
  readonly edgeIndex: number;
  readonly edgeId: string;
  readonly laneIndex: number; // 0 = rightmost lane, increasing leftward
  readonly lateralOffsetM: number; // +right, -left relative to directed road axis
  readonly startX: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endZ: number;
  readonly lengthM: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly rightX: number;
  readonly rightZ: number;
  readonly yawRad: number;
  readonly isCurbLane: boolean;
}

export interface RoadEdge {
  readonly id: string;
  readonly index: number;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly fromNodeIndex: number;
  readonly toNodeIndex: number;
  /** Distance from each junction center to its stop line. */
  readonly setbackM: number;
  readonly oppositeEdgeIndex: number; // -1 if one-way
  readonly streetName: string;
  readonly district: DistrictTag;
  readonly surface: SurfaceTag;
  readonly speedLimitMs: number;
  readonly laneCount: number;
  readonly laneWidthM: number;
  readonly oneWay: boolean;
  readonly isMajor: boolean;
  readonly roadHalfWidthM: number;
  /** Directed travel centerline start/end (shifted right for two-way streets). */
  readonly startX: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endZ: number;
  readonly lengthM: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly rightX: number;
  readonly rightZ: number;
  readonly yawRad: number;
  readonly lanes: readonly LaneDef[];
}

export interface CurbAnchorDef {
  readonly id: string;
  readonly name: string;
  readonly edgeId: string;
  readonly tAlongEdge: number; // 0..1 fraction from edge start to end
  readonly lengthM: number;
  readonly widthM: number;
  readonly district: DistrictTag;
}

export interface CurbAnchor {
  readonly id: string;
  readonly name: string;
  readonly edgeId: string;
  readonly edgeIndex: number;
  readonly laneIndex: number;
  readonly tAlongEdge: number;
  readonly pos: Vec3;
  readonly yawRad: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly rightX: number;
  readonly rightZ: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly district: DistrictTag;
}

export interface BuildingBlockDef {
  readonly id: string;
  readonly centerX: number;
  readonly centerZ: number;
  readonly halfWidthX: number;
  readonly heightM: number;
  readonly halfLengthZ: number;
  readonly yawRad?: number;
  readonly colorHex: number;
  readonly trimColorHex: number;
}

export interface RoadGraphDef {
  readonly name: string;
  readonly halfExtentM: number;
  readonly intersectionSetbackM: number;
  readonly nodes: readonly RoadNodeDef[];
  readonly edges: readonly RoadEdgeDef[];
  readonly curbAnchors: readonly CurbAnchorDef[];
  readonly buildings: readonly BuildingBlockDef[];
  readonly spawnNodeId: string;
  readonly spawnEdgeId: string;
}

export interface RoadGraph {
  readonly maxSpeedMs: number;
  readonly name: string;
  readonly halfExtentM: number;
  readonly nodes: readonly RoadNode[];
  readonly nodeById: ReadonlyMap<string, RoadNode>;
  readonly edges: readonly RoadEdge[];
  readonly edgeById: ReadonlyMap<string, RoadEdge>;
  readonly curbAnchors: readonly CurbAnchor[];
  readonly anchorById: ReadonlyMap<string, CurbAnchor>;
  readonly buildings: readonly BuildingBlockDef[];
  readonly spawnEdgeIndex: number;
  readonly spawnPos: Vec3;
  readonly spawnYawRad: number;
}

export type SignalAspect = 'green' | 'yellow' | 'red';

/**
 * Pure deterministic traffic signal evaluation shared between Traffic AI and Renderer.
 * Major axis: North-South (|dirZ| >= |dirX|) gets phase 0; East-West gets phase 1.
 */
export function evaluateSignalAspect(
  node: Readonly<RoadNode>,
  edge: Readonly<RoadEdge>,
  simTimeSec: number,
): SignalAspect {
  if (!node.hasSignal) return 'green';
  const cycle = Math.max(node.signalCycleSec, 8);
  const t = (((simTimeSec + node.signalOffsetSec) % cycle) + cycle) % cycle;
  const half = cycle * 0.5;
  const yellowSec = Math.min(2.2, half * 0.22);
  const allRedSec = 0.8;
  const greenSec = Math.max(1.0, half - yellowSec - allRedSec);
  const isNorthSouth = Math.abs(edge.dirZ) >= Math.abs(edge.dirX);
  const localT = isNorthSouth ? t : (t + half) % cycle;
  if (localT < greenSec) return 'green';
  if (localT < greenSec + yellowSec) return 'yellow';
  return 'red';
}

/**
 * Builds the validated immutable shared RoadGraph consumed by both Navigation and Traffic.
 * Guarantees no duplicated topology definitions exist across subsystems.
 */
export function buildRoadGraph(def: RoadGraphDef): RoadGraph {
  const rawNodeMap = new Map<string, RoadNodeDef>();
  const nodeIndexById = new Map<string, number>();
  for (let i = 0; i < def.nodes.length; i += 1) {
    const n = def.nodes[i];
    if (!n) continue;
    rawNodeMap.set(n.id, n);
    nodeIndexById.set(n.id, i);
  }

  const incoming: number[][] = def.nodes.map(() => []);
  const outgoing: number[][] = def.nodes.map(() => []);
  const edgeIndexByPair = new Map<string, number>();

  for (let i = 0; i < def.edges.length; i += 1) {
    const e = def.edges[i];
    if (!e) continue;
    edgeIndexByPair.set(`${e.fromNodeId}->${e.toNodeId}`, i);
  }

  const edges: RoadEdge[] = [];
  const edgeById = new Map<string, RoadEdge>();

  for (let i = 0; i < def.edges.length; i += 1) {
    const e = def.edges[i];
    if (!e) continue;
    const fromNode = rawNodeMap.get(e.fromNodeId);
    const toNode = rawNodeMap.get(e.toNodeId);
    const fromIdx = nodeIndexById.get(e.fromNodeId);
    const toIdx = nodeIndexById.get(e.toNodeId);
    if (!fromNode || !toNode || fromIdx === undefined || toIdx === undefined) {
      throw new Error(`Road edge "${e.id}" references missing node`);
    }

    const dx = toNode.x - fromNode.x;
    const dz = toNode.z - fromNode.z;
    const fullDist = Math.hypot(dx, dz);
    if (fullDist < 1) {
      throw new Error(`Road edge "${e.id}" has degenerate length (${fullDist})`);
    }
    const dirX = dx / fullDist;
    const dirZ = dz / fullDist;
    // Right-hand perpendicular in Y-up XZ plane: cross(dir, up) = (-dirZ, dirX)
    const rightX = -dirZ;
    const rightZ = dirX;
    // Yaw matching vehicle convention (-Z forward rotated by yaw around +Y -> (-sin(yaw), -cos(yaw)))
    const yawRad = Math.atan2(-dirX, -dirZ);

    const setback = Math.min(def.intersectionSetbackM, fullDist * 0.25);
    const startCenterX = fromNode.x + dirX * setback;
    const startCenterZ = fromNode.z + dirZ * setback;
    const endCenterX = toNode.x - dirX * setback;
    const endCenterZ = toNode.z - dirZ * setback;
    const lengthM = Math.max(4, fullDist - setback * 2);

    const lanes: LaneDef[] = [];
    for (let laneIdx = 0; laneIdx < e.laneCount; laneIdx += 1) {
      // Lane 0 is the rightmost curb lane; higher indices step toward center/left.
      const offsetFromEdgeCenter = e.oneWay
        ? (e.laneCount - 1) * 0.5 * e.laneWidthM - laneIdx * e.laneWidthM
        : e.roadHalfWidthM - (laneIdx + 0.5) * e.laneWidthM;
      const sx = startCenterX + rightX * offsetFromEdgeCenter;
      const sz = startCenterZ + rightZ * offsetFromEdgeCenter;
      const ex = endCenterX + rightX * offsetFromEdgeCenter;
      const ez = endCenterZ + rightZ * offsetFromEdgeCenter;
      lanes.push({
        edgeIndex: i,
        edgeId: e.id,
        laneIndex: laneIdx,
        lateralOffsetM: offsetFromEdgeCenter,
        startX: sx,
        startZ: sz,
        endX: ex,
        endZ: ez,
        lengthM,
        dirX,
        dirZ,
        rightX,
        rightZ,
        yawRad,
        isCurbLane: laneIdx === 0,
      });
    }

    const oppIdx = e.oneWay ? -1 : (edgeIndexByPair.get(`${e.toNodeId}->${e.fromNodeId}`) ?? -1);
    const builtEdge: RoadEdge = {
      id: e.id,
      index: i,
      fromNodeId: e.fromNodeId,
      toNodeId: e.toNodeId,
      fromNodeIndex: fromIdx,
      toNodeIndex: toIdx,
      oppositeEdgeIndex: oppIdx,
      setbackM: setback,
      streetName: e.streetName,
      district: e.district,
      surface: e.surface,
      speedLimitMs: e.speedLimitMs,
      laneCount: e.laneCount,
      laneWidthM: e.laneWidthM,
      oneWay: e.oneWay,
      isMajor: e.isMajor,
      roadHalfWidthM: e.roadHalfWidthM,
      startX: startCenterX,
      startZ: startCenterZ,
      endX: endCenterX,
      endZ: endCenterZ,
      lengthM,
      dirX,
      dirZ,
      rightX,
      rightZ,
      yawRad,
      lanes,
    };
    edges.push(builtEdge);
    edgeById.set(builtEdge.id, builtEdge);
    outgoing[fromIdx]?.push(i);
    incoming[toIdx]?.push(i);
  }

  const nodes: RoadNode[] = [];
  const nodeById = new Map<string, RoadNode>();
  for (let i = 0; i < def.nodes.length; i += 1) {
    const n = def.nodes[i];
    if (!n) continue;
    const built: RoadNode = {
      ...n,
      index: i,
      incomingEdgeIndices: incoming[i] ?? [],
      outgoingEdgeIndices: outgoing[i] ?? [],
    };
    nodes.push(built);
    nodeById.set(built.id, built);
  }

  const curbAnchors: CurbAnchor[] = [];
  const anchorById = new Map<string, CurbAnchor>();
  for (const a of def.curbAnchors) {
    const edge = edgeById.get(a.edgeId);
    if (!edge) {
      throw new Error(`Curb anchor "${a.id}" references missing edge "${a.edgeId}"`);
    }
    const curbLane = edge.lanes[0];
    if (!curbLane) {
      throw new Error(`Curb anchor "${a.id}" edge "${a.edgeId}" has no lanes`);
    }
    const t = Math.max(0.15, Math.min(0.85, a.tAlongEdge));
    const px = curbLane.startX + curbLane.dirX * curbLane.lengthM * t;
    const pz = curbLane.startZ + curbLane.dirZ * curbLane.lengthM * t;
    const built: CurbAnchor = {
      id: a.id,
      name: a.name,
      edgeId: edge.id,
      edgeIndex: edge.index,
      laneIndex: 0,
      tAlongEdge: t,
      pos: { x: px, y: 0, z: pz },
      yawRad: curbLane.yawRad,
      dirX: curbLane.dirX,
      dirZ: curbLane.dirZ,
      rightX: curbLane.rightX,
      rightZ: curbLane.rightZ,
      lengthM: a.lengthM,
      widthM: a.widthM,
      district: a.district,
    };
    curbAnchors.push(built);
    anchorById.set(built.id, built);
  }

  const spawnEdge = edgeById.get(def.spawnEdgeId) ?? edges[0];
  if (!spawnEdge) {
    throw new Error('RoadGraph must contain at least one edge');
  }
  const spawnLane = spawnEdge.lanes[Math.min(spawnEdge.laneCount - 1, 1)] ?? spawnEdge.lanes[0]!;
  const spawnPos: Vec3 = {
    x: spawnLane.startX + spawnLane.dirX * Math.min(18, spawnLane.lengthM * 0.3),
    y: 0.85,
    z: spawnLane.startZ + spawnLane.dirZ * Math.min(18, spawnLane.lengthM * 0.3),
  };

  return {
    name: def.name,
    halfExtentM: def.halfExtentM,
    maxSpeedMs: edges.reduce((v, edge) => Math.max(v, edge.speedLimitMs), 3),
    nodes,
    nodeById,
    edges,
    edgeById,
    curbAnchors,
    anchorById,
    buildings: def.buildings,
    spawnEdgeIndex: spawnEdge.index,
    spawnPos,
    spawnYawRad: spawnLane.yawRad,
  };
}

/** Projects world point (x, z) onto a directed lane and returns along/lateral coordinates. */
export function projectPointOntoLane(
  lane: Readonly<LaneDef>,
  x: number,
  z: number,
  out = { s: 0, lateral: 0, distSq: 0 },
) {
  const vx = x - lane.startX;
  const vz = z - lane.startZ;
  const rawS = vx * lane.dirX + vz * lane.dirZ;
  const s = Math.max(0, Math.min(lane.lengthM, rawS));
  const lateral = vx * lane.rightX + vz * lane.rightZ;
  const px = lane.startX + lane.dirX * s;
  const pz = lane.startZ + lane.dirZ * s;
  const dx = x - px;
  const dz = z - pz;
  out.s = s;
  out.lateral = lateral;
  out.distSq = dx * dx + dz * dz;
  return out;
}

/**
 * Finds the closest directed road edge (and lane index) considering optional heading alignment.
 * Accepts optional `candidateEdgeIndices` (e.g., from active 3x3 spatial chunks) to stay O(local).
 */
export function findNearestEdge(
  graph: Readonly<RoadGraph>,
  x: number,
  z: number,
  fwdX?: number,
  fwdZ?: number,
  candidateEdgeIndices?: readonly number[],
  out = { edgeIndex: 0, laneIndex: 0, s: 0, lateral: 0, distM: Infinity },
  projection = { s: 0, lateral: 0, distSq: 0 },
) {
  let bestScore = Infinity;
  let bestEdgeIdx = 0;
  let bestLaneIdx = 0;
  let bestS = 0;
  let bestLat = 0;
  let bestDistM = Infinity;

  const hasHeading = fwdX !== undefined && fwdZ !== undefined;
  const count =
    candidateEdgeIndices !== undefined && candidateEdgeIndices.length > 0
      ? candidateEdgeIndices.length
      : graph.edges.length;
  for (let k = 0; k < count; k += 1) {
    const i =
      candidateEdgeIndices !== undefined && candidateEdgeIndices.length > 0
        ? (candidateEdgeIndices[k] ?? 0)
        : k;
    const edge = graph.edges[i];
    if (!edge) continue;
    for (let l = 0; l < edge.lanes.length; l += 1) {
      const lane = edge.lanes[l];
      if (!lane) continue;
      const proj = projectPointOntoLane(lane, x, z, projection);
      const distM = Math.sqrt(proj.distSq);
      let score = distM;
      if (hasHeading) {
        const align = fwdX * lane.dirX + fwdZ * lane.dirZ;
        // Favor matching travel direction when equidistant on two-way roads
        score += (1 - align) * 6.5;
      }
      if (score < bestScore) {
        bestScore = score;
        bestEdgeIdx = i;
        bestLaneIdx = l;
        bestS = proj.s;
        bestLat = proj.lateral;
        bestDistM = distM;
      }
    }
  }
  out.edgeIndex = bestEdgeIdx;
  out.laneIndex = bestLaneIdx;
  out.s = bestS;
  out.lateral = bestLat;
  out.distM = bestDistM;
  return out;
}
