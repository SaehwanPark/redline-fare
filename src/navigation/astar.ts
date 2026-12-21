import type { RoadEdge, RoadGraph } from '../shared/road-graph';
import type { TurnManeuver } from '../shared/phase2-types';

export const UTURN_PENALTY_SEC = 180;

export interface AStarResult {
  readonly edgeIndices: number[];
  readonly totalCostSec: number;
  readonly totalDistanceM: number;
  readonly avoidedUturn: boolean;
}

export interface AStarOptions {
  /** Edge-level runtime congestion multiplier array (>= 1.0). */
  readonly edgeWeights?: Float32Array;
  /** Optional starting edge to apply turn/U-turn transition penalty from the car's current heading. */
  readonly startEdgeIndex?: number;
  /** If true, startEdge itself is included as the first edge in the result when moving to goalEdge. */
  readonly includeStartEdge?: boolean;
  /** Override U-turn penalty (defaults to massive 180s to prevent forcing 180° turns). */
  readonly uturnPenaltySec?: number;
  /** Fraction [0..1] along start edge already traversed. */
  readonly startProgressFrac?: number;
  /** Fraction [0..1] along goal edge where target anchor sits. */
  readonly goalProgressFrac?: number;
}

/** Classifies turn maneuver from incoming edge direction to outgoing edge direction. */
export function classifyTurnManeuver(
  prevEdge: Readonly<RoadEdge>,
  nextEdge: Readonly<RoadEdge>,
): TurnManeuver {
  if (nextEdge.index === prevEdge.oppositeEdgeIndex) return 'uturn';
  const dot = prevEdge.dirX * nextEdge.dirX + prevEdge.dirZ * nextEdge.dirZ;
  if (dot < -0.78) return 'uturn';
  if (dot > 0.72) return 'straight';
  // Y-up XZ cross product: cross(prev, next).y = prevZ*nextX - prevX*nextZ; right-handed +Y = CCW (left turn)
  // Using dot with prevRight (+right): >0 means turning right.
  const rightProj = nextEdge.dirX * prevEdge.rightX + nextEdge.dirZ * prevEdge.rightZ;
  return rightProj >= 0 ? 'right' : 'left';
}

function surfacePenaltySec(edge: Readonly<RoadEdge>): number {
  switch (edge.surface) {
    case 'grass':
    case 'kerb':
    case 'concrete':
    case 'asphalt':
      return 0;
    case 'cobblestone':
      return 2.2;
    case 'trolley_rail':
      return 1.6;
  }
}

function transitionPenaltySec(
  graph: Readonly<RoadGraph>,
  prevEdge: Readonly<RoadEdge>,
  nextEdge: Readonly<RoadEdge>,
  uturnPenaltySec: number,
): { cost: number; isUturn: boolean } {
  const maneuver = classifyTurnManeuver(prevEdge, nextEdge);
  const toNode = graph.nodes[prevEdge.toNodeIndex];
  const signalWait = toNode?.hasSignal ? 2.5 : 0;
  // Lane lengths stop at the stop lines. Include both halves of the junction.
  const crossing =
    prevEdge.setbackM / Math.max(3, prevEdge.speedLimitMs) +
    nextEdge.setbackM / Math.max(3, nextEdge.speedLimitMs);
  switch (maneuver) {
    case 'uturn':
      return { cost: crossing + uturnPenaltySec + signalWait, isUturn: true };
    case 'straight':
      return { cost: crossing + signalWait * 0.6, isUturn: false };
    case 'right':
      return { cost: crossing + 2.0 + signalWait * 0.8, isUturn: false };
    case 'left':
      return { cost: crossing + 3.4 + signalWait, isUturn: false };
    case 'arrive':
      return { cost: 0, isUturn: false };
  }
}

function edgeBaseCostSec(edge: Readonly<RoadEdge>, weight: number): number {
  const travel = (edge.lengthM / Math.max(edge.speedLimitMs, 3)) * Math.max(1.0, weight);
  return travel + surfacePenaltySec(edge);
}

/**
 * Edge-based dynamic A* pathfinder on the shared directional RoadGraph.
 * Searching over directed edges (rather than nodes alone) lets us penalize 180° U-turns accurately.
 */
export function findRouteAStar(
  graph: Readonly<RoadGraph>,
  startEdgeIndex: number,
  goalEdgeIndex: number,
  options: AStarOptions = {},
): AStarResult | null {
  const edgeCount = graph.edges.length;
  if (startEdgeIndex < 0 || startEdgeIndex >= edgeCount) return null;
  if (goalEdgeIndex < 0 || goalEdgeIndex >= edgeCount) return null;

  const startEdge = graph.edges[startEdgeIndex];
  const goalEdge = graph.edges[goalEdgeIndex];
  if (!startEdge || !goalEdge) return null;

  const startFrac = Math.max(0, Math.min(1, options.startProgressFrac ?? 0));
  const goalFrac = Math.max(0, Math.min(1, options.goalProgressFrac ?? 0.5));
  const weights = options.edgeWeights;
  const uturnPenalty = options.uturnPenaltySec ?? UTURN_PENALTY_SEC;

  // Already on the goal edge and ahead of the anchor!
  if (startEdgeIndex === goalEdgeIndex && startFrac <= goalFrac + 0.08) {
    const dist = startEdge.lengthM * Math.max(0, goalFrac - startFrac);
    const w = weights?.[startEdgeIndex] ?? 1.0;
    return {
      edgeIndices: [startEdgeIndex],
      totalCostSec: (dist / Math.max(startEdge.speedLimitMs, 3)) * Math.max(1.0, w),
      totalDistanceM: dist,
      avoidedUturn: false,
    };
  }

  const goalX = goalEdge.startX + goalEdge.dirX * goalEdge.lengthM * goalFrac;
  const goalZ = goalEdge.startZ + goalEdge.dirZ * goalEdge.lengthM * goalFrac;
  const maxHeuristicSpeed = graph.maxSpeedMs;

  const gScore = new Float64Array(edgeCount);
  const fScore = new Float64Array(edgeCount);
  const cameFrom = new Int32Array(edgeCount);
  const closed = new Uint8Array(edgeCount);
  const inOpen = new Uint8Array(edgeCount);
  gScore.fill(Infinity);
  fScore.fill(Infinity);
  cameFrom.fill(-1);

  const openList: number[] = [];
  const startRemainingLen = startEdge.lengthM * (1 - startFrac);
  const startWeight = weights?.[startEdgeIndex] ?? 1.0;
  const initialCost =
    (startRemainingLen / Math.max(startEdge.speedLimitMs, 3)) * Math.max(1.0, startWeight) +
    surfacePenaltySec(startEdge) * (1 - startFrac);

  const startNode = graph.nodes[startEdge.toNodeIndex];
  if (!startNode) return null;

  // If we're already past the goal anchor on the same edge, leave goalEdge open so A* loops back around the block!
  const mustLoopBack = startEdgeIndex === goalEdgeIndex && startFrac > goalFrac + 0.08;
  let avoidedUturn = false;
  if (mustLoopBack) {
    for (const nextIdx of startNode.outgoingEdgeIndices) {
      const nextEdge = graph.edges[nextIdx];
      if (!nextEdge) continue;
      const trans = transitionPenaltySec(graph, startEdge, nextEdge, uturnPenalty);
      const nw = weights?.[nextIdx] ?? 1.0;
      const cost = initialCost + trans.cost + edgeBaseCostSec(nextEdge, nw);
      const h =
        nextIdx === goalEdgeIndex
          ? 0
          : Math.hypot(nextEdge.endX - goalX, nextEdge.endZ - goalZ) / maxHeuristicSpeed;
      if (cost < gScore[nextIdx]!) {
        gScore[nextIdx] = cost;
        fScore[nextIdx] = cost + h;
        cameFrom[nextIdx] = startEdgeIndex;
        openList.push(nextIdx);
        inOpen[nextIdx] = 1;
      }
      if (trans.isUturn) avoidedUturn = true;
    }
  } else {
    gScore[startEdgeIndex] = initialCost;
    fScore[startEdgeIndex] =
      initialCost + Math.hypot(startEdge.endX - goalX, startEdge.endZ - goalZ) / maxHeuristicSpeed;
    openList.push(startEdgeIndex);
    inOpen[startEdgeIndex] = 1;
  }

  let foundGoal = false;
  while (openList.length > 0) {
    // Select lowest fScore edge (linear scan is super fast & zero-alloc for <1000 edges)
    let bestPos = 0;
    let bestEdgeIdx = openList[0]!;
    let bestF = fScore[bestEdgeIdx] ?? Infinity;
    for (let i = 1; i < openList.length; i += 1) {
      const candidate = openList[i]!;
      const cf = fScore[candidate] ?? Infinity;
      if (cf < bestF) {
        bestF = cf;
        bestEdgeIdx = candidate;
        bestPos = i;
      }
    }

    if (bestEdgeIdx === goalEdgeIndex && cameFrom[bestEdgeIdx] !== -1) {
      foundGoal = true;
      break;
    }
    if (bestEdgeIdx === goalEdgeIndex && startEdgeIndex !== goalEdgeIndex) {
      foundGoal = true;
      break;
    }

    openList.splice(bestPos, 1);
    inOpen[bestEdgeIdx] = 0;
    closed[bestEdgeIdx] = 1;

    const currentEdge = graph.edges[bestEdgeIdx];
    if (!currentEdge) continue;
    const junction = graph.nodes[currentEdge.toNodeIndex];
    if (!junction) continue;

    for (const nextIdx of junction.outgoingEdgeIndices) {
      if (closed[nextIdx] === 1) continue;
      const nextEdge = graph.edges[nextIdx];
      if (!nextEdge) continue;

      const trans = transitionPenaltySec(graph, currentEdge, nextEdge, uturnPenalty);
      if (trans.isUturn) avoidedUturn = true;
      const nextWeight = weights?.[nextIdx] ?? 1.0;
      const nextCost =
        nextIdx === goalEdgeIndex
          ? ((nextEdge.lengthM * goalFrac) / Math.max(nextEdge.speedLimitMs, 3)) *
              Math.max(1.0, nextWeight) +
            surfacePenaltySec(nextEdge) * goalFrac
          : edgeBaseCostSec(nextEdge, nextWeight);

      const tentativeG = (gScore[bestEdgeIdx] ?? Infinity) + trans.cost + nextCost;
      if (tentativeG < (gScore[nextIdx] ?? Infinity)) {
        cameFrom[nextIdx] = bestEdgeIdx;
        gScore[nextIdx] = tentativeG;
        const h =
          nextIdx === goalEdgeIndex
            ? 0
            : Math.hypot(nextEdge.endX - goalX, nextEdge.endZ - goalZ) / maxHeuristicSpeed;
        fScore[nextIdx] = tentativeG + h;
        if (inOpen[nextIdx] === 0) {
          openList.push(nextIdx);
          inOpen[nextIdx] = 1;
        }
      }
    }
  }

  if (!foundGoal) return null;

  const reversed: number[] = [];
  let cursor = goalEdgeIndex;
  let guard = 0;
  while (cursor !== -1 && guard <= edgeCount + 1) {
    reversed.push(cursor);
    if (cursor === startEdgeIndex && (!mustLoopBack || reversed.length > 1)) {
      if (options.includeStartEdge ?? true) break;
      reversed.pop();
      break;
    }
    const prev = cameFrom[cursor] ?? -1;
    if (prev === startEdgeIndex && !(options.includeStartEdge ?? true)) break;
    cursor = prev;
    guard += 1;
  }
  reversed.reverse();

  let totalDistanceM = 0;
  for (let i = 0; i < reversed.length; i += 1) {
    const e = graph.edges[reversed[i]!];
    if (!e) continue;
    if (i > 0) totalDistanceM += graph.edges[reversed[i - 1]!]!.setbackM + e.setbackM;
    if (i === 0 && reversed[i] === startEdgeIndex) {
      totalDistanceM += e.lengthM * (1 - startFrac);
    } else if (i === reversed.length - 1 && reversed[i] === goalEdgeIndex) {
      totalDistanceM += e.lengthM * goalFrac;
    } else {
      totalDistanceM += e.lengthM;
    }
  }

  // Check if the chosen path actually contains a U-turn (should be false on strongly connected loops)
  let pathContainsUturn = false;
  for (let i = 0; i < reversed.length - 1; i += 1) {
    const a = graph.edges[reversed[i]!];
    const b = graph.edges[reversed[i + 1]!];
    if (a && b && classifyTurnManeuver(a, b) === 'uturn') {
      pathContainsUturn = true;
      break;
    }
  }

  return {
    edgeIndices: reversed,
    totalCostSec: gScore[goalEdgeIndex] ?? 0,
    totalDistanceM,
    avoidedUturn: avoidedUturn && !pathContainsUturn,
  };
}

/** Convenience helper to verify reachability and distance between two curb anchors. */
export function computeAnchorRoute(
  graph: Readonly<RoadGraph>,
  fromAnchorId: string,
  toAnchorId: string,
  edgeWeights?: Float32Array,
): AStarResult | null {
  const from = graph.anchorById.get(fromAnchorId);
  const to = graph.anchorById.get(toAnchorId);
  if (!from || !to) return null;
  const opts: AStarOptions = {
    startProgressFrac: from.tAlongEdge,
    goalProgressFrac: to.tAlongEdge,
    includeStartEdge: true,
    ...(edgeWeights ? { edgeWeights } : {}),
  };
  return findRouteAStar(graph, from.edgeIndex, to.edgeIndex, opts);
}
