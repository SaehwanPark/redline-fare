import type { SimEventBus } from '../shared/events';
import type { Vec3 } from '../shared/types';
import type { NavGuideWaypoint, NavSnapshot, TurnManeuver } from '../shared/phase2-types';
import {
  findNearestEdge,
  projectPointOntoLane,
  type CurbAnchor,
  type RoadGraph,
} from '../shared/road-graph';
import { classifyTurnManeuver, findRouteAStar } from './astar';

export const OFF_ROUTE_HYSTERESIS_M = 18.0;
export const REROUTE_COOLDOWN_SEC = 0.9;
export const WEIGHT_REFRESH_INTERVAL_SEC = 1.25;
const TURN_AUDIO_CUE_DIST_M = 48;
const CHEVRON_SPACING_M = 9.0;
const MAX_GUIDE_POINTS = 64;

type SnapshotBuffer = { -readonly [K in keyof NavSnapshot]: NavSnapshot[K] };

interface MutableGuidePoint {
  x: number;
  z: number;
  yawRad: number;
  brakingHint: boolean;
}

/**
 * Dynamic A* navigation controller with off-route hysteresis, reroute cooldown,
 * periodic congestion-weight refresh, U-turn avoidance, turn-by-turn audio cues,
 * and pre-allocated 3D ground chevron waypoints.
 */
export class NavigationController {
  private readonly graph: RoadGraph;
  private readonly eventBus: SimEventBus;
  private targetAnchor: CurbAnchor | null = null;
  private routeEdges: number[] = [];
  private routeEdgeIds: string[] = [];
  private routeSet = new Set<number>();
  private currentEdgeIndex = 0;
  private offRouteDistM = 0;
  private distanceRemainingM = 0;
  private nextTurn: TurnManeuver = 'straight';
  private nextTurnDistanceM = 0;
  private nextStreetName = '';
  private brakingHint = false;
  private rerouteCount = 0;
  private uturnRerouteCount = 0;
  private lastRerouteSec = -10;
  private lastRerouteTick = -1;
  private lastRerouteReason: string | null = null;
  private lastWeightRefreshSec = -10;
  private lastCueEdgeIndex = -1;
  private offRouteArmed = true;
  private readonly guidePool: MutableGuidePoint[];
  private readonly guidePoints: NavGuideWaypoint[] = [];
  private readonly snapshotScratch: SnapshotBuffer;
  private readonly nearest = { edgeIndex: 0, laneIndex: 0, s: 0, lateral: 0, distM: Infinity };
  private readonly projection = { s: 0, lateral: 0, distSq: 0 };

  constructor(graph: RoadGraph, eventBus: SimEventBus) {
    this.graph = graph;
    this.eventBus = eventBus;
    this.currentEdgeIndex = graph.spawnEdgeIndex;
    this.guidePool = Array.from({ length: MAX_GUIDE_POINTS }, () => ({
      x: 0,
      z: 0,
      yawRad: 0,
      brakingHint: false,
    }));
    this.snapshotScratch = {
      hasRoute: false,
      targetAnchorId: null,
      targetPos: null,
      currentEdgeIndex: graph.spawnEdgeIndex,
      currentEdgeId: graph.edges[graph.spawnEdgeIndex]?.id ?? '',
      currentStreetName: graph.edges[graph.spawnEdgeIndex]?.streetName ?? '',
      routeEdgeIndices: this.routeEdges,
      routeEdgeIds: this.routeEdgeIds,
      distanceRemainingM: 0,
      nextTurn: 'straight',
      nextTurnDistanceM: 0,
      nextStreetName: '',
      brakingHint: false,
      rerouteCount: 0,
      uturnRerouteCount: 0,
      lastRerouteTick: -1,
      lastRerouteReason: null,
      guidePoints: this.guidePoints,
      offRouteDistanceM: 0,
    };
  }

  reset(initialEdgeIndex?: number): void {
    this.targetAnchor = null;
    this.routeEdges.length = 0;
    this.routeEdgeIds.length = 0;
    this.routeSet.clear();
    this.guidePoints.length = 0;
    this.currentEdgeIndex = initialEdgeIndex ?? this.graph.spawnEdgeIndex;
    this.offRouteDistM = 0;
    this.distanceRemainingM = 0;
    this.nextTurn = 'straight';
    this.nextTurnDistanceM = 0;
    this.nextStreetName = '';
    this.brakingHint = false;
    this.rerouteCount = 0;
    this.uturnRerouteCount = 0;
    this.lastRerouteSec = -10;
    this.lastRerouteTick = -1;
    this.lastRerouteReason = null;
    this.lastWeightRefreshSec = -10;
    this.lastCueEdgeIndex = -1;
    this.offRouteArmed = true;
  }

  setTargetAnchor(
    anchorId: string | CurbAnchor | null,
    playerX: number,
    playerZ: number,
    fwdX: number,
    fwdZ: number,
    edgeWeights: Float32Array,
    tick: number,
    simTimeSec: number,
  ): boolean {
    if (anchorId === null) {
      this.targetAnchor = null;
      this.routeEdges.length = 0;
      this.routeEdgeIds.length = 0;
      this.routeSet.clear();
      this.guidePoints.length = 0;
      this.distanceRemainingM = 0;
      this.nextTurn = 'straight';
      this.brakingHint = false;
      return true;
    }
    const anchor = typeof anchorId === 'string' ? this.graph.anchorById.get(anchorId) : anchorId;
    if (!anchor) return false;
    this.targetAnchor = anchor;
    this.lastCueEdgeIndex = -1;
    this.lastWeightRefreshSec = simTimeSec;
    return this.computeRoute(
      playerX,
      playerZ,
      fwdX,
      fwdZ,
      edgeWeights,
      tick,
      simTimeSec,
      'target_changed',
    );
  }

  forceTroubleReroute(
    playerX: number,
    playerZ: number,
    fwdX: number,
    fwdZ: number,
    edgeWeights: Float32Array,
    tick: number,
    simTimeSec: number,
  ): boolean {
    if (!this.targetAnchor) return false;
    this.lastWeightRefreshSec = simTimeSec;
    return this.computeRoute(
      playerX,
      playerZ,
      fwdX,
      fwdZ,
      edgeWeights,
      tick,
      simTimeSec,
      'trouble',
    );
  }

  getGuidePoints(): readonly NavGuideWaypoint[] {
    return this.guidePoints;
  }
  getCurrentEdgeIndex(): number {
    return this.currentEdgeIndex;
  }

  getRouteEdgeIndices(): readonly number[] {
    return this.routeEdges;
  }

  getTargetAnchor(): Readonly<CurbAnchor> | null {
    return this.targetAnchor;
  }

  /** The returned view is valid until the next navigation update. */
  update(
    playerX: number,
    playerZ: number,
    fwdX: number,
    fwdZ: number,
    speedMs: number,
    edgeWeights: Float32Array,
    tick: number,
    simTimeSec: number,
    candidateEdgeIndices?: readonly number[],
    velocity?: Readonly<Vec3>,
  ): Readonly<NavSnapshot> {
    const nearest = findNearestEdge(
      this.graph,
      playerX,
      playerZ,
      fwdX,
      fwdZ,
      candidateEdgeIndices,
      this.nearest,
      this.projection,
    );
    this.currentEdgeIndex = nearest.edgeIndex;

    if (this.targetAnchor) {
      // Measure lateral deviation to nearest edge currently in the active route
      let minRouteDist = Infinity;
      let matchedRouteIdx = -1;
      for (let i = 0; i < this.routeEdges.length; i += 1) {
        const edge = this.graph.edges[this.routeEdges[i]!];
        if (!edge) continue;
        // A later return lane may overlap the current road. Keep the planned
        // loop until the player actually turns toward that lane.
        if (i > 0 && edge.dirX * fwdX + edge.dirZ * fwdZ < -0.15) continue;
        const lane = edge.lanes[0];
        if (!lane) continue;
        const proj = projectPointOntoLane(lane, playerX, playerZ, this.projection);
        // A route can loop back to this junction via a diagonal street.
        // Never skip intervening turns just because the far end of that
        // street is closer than the next exit. Match it after entering it.
        if (i > 1 && (proj.s <= 0.5 || proj.s >= lane.lengthM - 0.5)) continue;
        // Check distance against full road corridor width by projecting centerline too
        const cx = playerX - edge.startX;
        const cz = playerZ - edge.startZ;
        const cs = Math.max(0, Math.min(edge.lengthM, cx * edge.dirX + cz * edge.dirZ));
        const distCenter = Math.hypot(
          playerX - (edge.startX + edge.dirX * cs),
          playerZ - (edge.startZ + edge.dirZ * cs),
        );
        const d = Math.min(Math.sqrt(proj.distSq), distCenter);
        if (d < minRouteDist) {
          minRouteDist = d;
          matchedRouteIdx = i;
        }
      }

      this.offRouteDistM = Number.isFinite(minRouteDist) ? minRouteDist : nearest.distM;

      // Trim passed edges cleanly from the front of the active route
      if (matchedRouteIdx > 0 && minRouteDist < OFF_ROUTE_HYSTERESIS_M) {
        this.routeEdges.splice(0, matchedRouteIdx);
        this.routeEdgeIds.splice(0, matchedRouteIdx);
        this.rebuildRouteSet();
      }

      // During a spin the nose can face the oncoming lane while the car
      // still moves along the planned route. Wait for a change of travel.
      const nearestEdge = this.graph.edges[nearest.edgeIndex]!;
      const facingBackwards =
        nearestEdge.oppositeEdgeIndex === this.routeEdges[0] &&
        velocity !== undefined &&
        velocity.x * nearestEdge.dirX + velocity.z * nearestEdge.dirZ <= 0;
      // Inside the intersection, a turning car can briefly face another exit.
      // Require progress beyond its stop line before abandoning the guided turn.
      const enteredUnscheduledEdge =
        !facingBackwards &&
        nearest.s > 0.5 &&
        nearest.s < nearestEdge.lengthM - 0.5 &&
        nearest.distM < 11.0 &&
        !this.routeSet.has(nearest.edgeIndex) &&
        this.routeEdges.length > 0;
      const farOffRoute = this.offRouteDistM > OFF_ROUTE_HYSTERESIS_M;
      const cooldownReady = simTimeSec - this.lastRerouteSec >= REROUTE_COOLDOWN_SEC;

      if ((farOffRoute || enteredUnscheduledEdge) && this.offRouteArmed && cooldownReady) {
        this.offRouteArmed = false;
        this.computeRoute(playerX, playerZ, fwdX, fwdZ, edgeWeights, tick, simTimeSec, 'off_route');
      } else if (!farOffRoute && this.offRouteDistM < 11.5) {
        this.offRouteArmed = true;
      }

      // Periodic congestion weight refresh (1.0 - 1.5s interval)
      if (simTimeSec - this.lastWeightRefreshSec >= WEIGHT_REFRESH_INTERVAL_SEC && cooldownReady) {
        this.lastWeightRefreshSec = simTimeSec;
        const currHead = this.routeEdges[0];
        if (currHead !== undefined) {
          let blockedAhead = false;
          for (let i = 1; i < Math.min(this.routeEdges.length, 4); i += 1) {
            const edgeIndex = this.routeEdges[i]!;
            // Replanning cannot bypass the destination curb's own edge.
            if (edgeIndex !== this.targetAnchor.edgeIndex && (edgeWeights[edgeIndex] ?? 1) >= 2.5) {
              blockedAhead = true;
              break;
            }
          }
          if (blockedAhead) {
            this.computeRoute(
              playerX,
              playerZ,
              fwdX,
              fwdZ,
              edgeWeights,
              tick,
              simTimeSec,
              'trouble',
            );
          }
        }
      }

      this.updateGuidanceMetrics(playerX, playerZ, speedMs, tick, simTimeSec);
    } else {
      this.offRouteDistM = 0;
      this.distanceRemainingM = 0;
      this.nextTurn = 'straight';
      this.nextTurnDistanceM = 0;
      this.brakingHint = false;
      this.guidePoints.length = 0;
    }

    return this.writeSnapshot(this.snapshotScratch);
  }

  getSnapshot(): Readonly<NavSnapshot> {
    return this.writeSnapshot({ ...this.snapshotScratch });
  }

  private writeSnapshot(out: SnapshotBuffer): Readonly<NavSnapshot> {
    const currEdge = this.graph.edges[this.currentEdgeIndex];
    out.hasRoute = this.targetAnchor !== null && this.routeEdges.length > 0;
    out.targetAnchorId = this.targetAnchor?.id ?? null;
    out.targetPos = this.targetAnchor ? this.targetAnchor.pos : null;
    out.currentEdgeIndex = this.currentEdgeIndex;
    out.currentEdgeId = currEdge?.id ?? '';
    out.currentStreetName = currEdge?.streetName ?? '';
    out.routeEdgeIndices = this.routeEdges;
    out.routeEdgeIds = this.routeEdgeIds;
    out.distanceRemainingM = this.distanceRemainingM;
    out.nextTurn = this.nextTurn;
    out.nextTurnDistanceM = this.nextTurnDistanceM;
    out.nextStreetName = this.nextStreetName;
    out.brakingHint = this.brakingHint;
    out.rerouteCount = this.rerouteCount;
    out.uturnRerouteCount = this.uturnRerouteCount;
    out.lastRerouteTick = this.lastRerouteTick;
    out.lastRerouteReason = this.lastRerouteReason;
    out.guidePoints = this.guidePoints;
    out.offRouteDistanceM = this.offRouteDistM;
    return out;
  }

  private computeRoute(
    playerX: number,
    playerZ: number,
    fwdX: number,
    fwdZ: number,
    edgeWeights: Float32Array,
    tick: number,
    simTimeSec: number,
    reason: 'off_route' | 'trouble' | 'target_changed',
  ): boolean {
    if (!this.targetAnchor) return false;
    const nearest = findNearestEdge(
      this.graph,
      playerX,
      playerZ,
      fwdX,
      fwdZ,
      undefined,
      this.nearest,
      this.projection,
    );
    const startEdge = this.graph.edges[nearest.edgeIndex];
    if (!startEdge) return false;
    const startLane = startEdge.lanes[nearest.laneIndex] ?? startEdge.lanes[0]!;
    const startFrac = Math.max(0, Math.min(1, nearest.s / Math.max(startLane.lengthM, 1)));

    const result = findRouteAStar(this.graph, nearest.edgeIndex, this.targetAnchor.edgeIndex, {
      edgeWeights,
      startProgressFrac: startFrac,
      goalProgressFrac: this.targetAnchor.tAlongEdge,
      includeStartEdge: true,
    });
    if (!result) return false;
    // Checking a persistent blockage must not repeat the voice cue and HUD
    // reroute flash when A* found no better path.
    if (
      reason === 'trouble' &&
      result.edgeIndices.length === this.routeEdges.length &&
      result.edgeIndices.every((edge, i) => this.routeEdges[i] === edge)
    )
      return true;

    this.routeEdges.length = 0;
    this.routeEdgeIds.length = 0;
    for (const edgeIdx of result.edgeIndices) {
      const e = this.graph.edges[edgeIdx];
      if (!e) continue;
      this.routeEdges.push(edgeIdx);
      this.routeEdgeIds.push(e.id);
    }
    this.rebuildRouteSet();
    this.distanceRemainingM = result.totalDistanceM;
    this.lastRerouteSec = simTimeSec;
    this.lastRerouteTick = tick;
    this.lastRerouteReason = reason;

    if (reason !== 'target_changed') {
      this.rerouteCount += 1;
      let containsUturn = false;
      for (let i = 0; i < this.routeEdges.length - 1; i += 1) {
        const a = this.graph.edges[this.routeEdges[i]!];
        const b = this.graph.edges[this.routeEdges[i + 1]!];
        if (a && b && classifyTurnManeuver(a, b) === 'uturn') {
          containsUturn = true;
          break;
        }
      }
      if (containsUturn) {
        this.uturnRerouteCount += 1;
      }
      this.eventBus.emitNavReroute(
        tick,
        simTimeSec,
        reason,
        result.avoidedUturn || !containsUturn,
        result.totalDistanceM,
      );
    }

    this.buildGuidePoints(startFrac);
    return true;
  }

  private updateGuidanceMetrics(
    playerX: number,
    playerZ: number,
    speedMs: number,
    tick: number,
    simTimeSec: number,
  ): void {
    const anchor = this.targetAnchor;
    if (!anchor || this.routeEdges.length === 0) return;

    const firstEdge = this.graph.edges[this.routeEdges[0]!];
    if (!firstEdge) return;
    const firstLane = firstEdge.lanes[0]!;
    const proj = projectPointOntoLane(firstLane, playerX, playerZ, this.projection);
    const startFrac = Math.max(0, Math.min(1, proj.s / Math.max(firstLane.lengthM, 1)));

    // Include the intersection gaps in the same centerline measure as A*.
    // Continue counting down while between a stop line and the junction center.
    const along =
      (playerX - firstEdge.startX) * firstEdge.dirX + (playerZ - firstEdge.startZ) * firstEdge.dirZ;
    const toCenter = Math.max(
      0,
      firstEdge.lengthM + firstEdge.setbackM - Math.max(-firstEdge.setbackM, along),
    );
    let dist = 0;
    if (this.routeEdges.length === 1 && this.routeEdges[0] === anchor.edgeIndex) {
      dist = Math.hypot(anchor.pos.x - playerX, anchor.pos.z - playerZ);
    } else {
      dist += toCenter;
      for (let i = 1; i < this.routeEdges.length; i += 1) {
        const e = this.graph.edges[this.routeEdges[i]!];
        if (!e) continue;
        dist +=
          e.setbackM +
          (i === this.routeEdges.length - 1
            ? e.lengthM * anchor.tAlongEdge
            : e.lengthM + e.setbackM);
      }
    }
    this.distanceRemainingM = dist;

    // Identify next non-straight turn maneuver (or arrival)
    let accumDist = toCenter;
    let maneuver: TurnManeuver = 'arrive';
    let turnDist = dist;
    let nextStreet = anchor.name;
    let turnEdgeIdx = firstEdge.index;

    for (let i = 0; i < this.routeEdges.length - 1; i += 1) {
      const a = this.graph.edges[this.routeEdges[i]!];
      const b = this.graph.edges[this.routeEdges[i + 1]!];
      if (!a || !b) continue;
      const m = classifyTurnManeuver(a, b);
      if (m !== 'straight') {
        maneuver = m;
        turnDist = accumDist;
        nextStreet = b.streetName;
        turnEdgeIdx = a.index;
        break;
      }
      accumDist += b.lengthM + 2 * b.setbackM;
    }

    this.nextTurn = maneuver;
    this.nextTurnDistanceM = Math.max(0, turnDist);
    this.nextStreetName = nextStreet;

    // Corner braking hint when approaching sharp turn or curb zone faster than comfortable speed
    const safeSpeedMs = maneuver === 'arrive' ? 8.0 : 9.5;
    const brakeDistNeeded = Math.max(
      0,
      (speedMs * speedMs - safeSpeedMs * safeSpeedMs) / (2 * 5.2),
    );
    this.brakingHint = speedMs > safeSpeedMs + 2.5 && turnDist <= brakeDistNeeded + 16;

    // Turn-by-turn audio cue (~48m before turn, emitted once per edge)
    if (turnDist <= TURN_AUDIO_CUE_DIST_M && turnEdgeIdx !== this.lastCueEdgeIndex) {
      this.lastCueEdgeIndex = turnEdgeIdx;
      this.eventBus.emitNavTurnCue(tick, simTimeSec, maneuver, Math.round(turnDist), nextStreet);
    }

    this.buildGuidePoints(startFrac);
  }

  private buildGuidePoints(startFrac: number): void {
    let used = 0;
    const anchor = this.targetAnchor;
    if (!anchor || this.routeEdges.length === 0) {
      this.guidePoints.length = 0;
      return;
    }

    for (let i = 0; i < this.routeEdges.length && used < MAX_GUIDE_POINTS; i += 1) {
      const edge = this.graph.edges[this.routeEdges[i]!];
      if (!edge) continue;
      const lane = edge.lanes[0]!;
      const fromT = i === 0 ? startFrac : 0.04;
      const toT = i === this.routeEdges.length - 1 ? anchor.tAlongEdge : 0.96;
      if (toT <= fromT) continue;

      // The stop lines are set back on both roads. Keep a guide on the
      // outgoing lane inside the junction, before its normally spaced arrows.
      // Do this even when the entire inbound lane is already behind the car.
      if (i > 0) {
        const previous = this.graph.edges[this.routeEdges[i - 1]!]!;
        const turn = classifyTurnManeuver(previous, edge);
        if (turn === 'left' || turn === 'right') {
          const offset = Math.min(4.5, edge.setbackM * 0.43);
          const x = lane.startX - lane.dirX * offset;
          const z = lane.startZ - lane.dirZ * offset;
          const last = used > 0 ? this.guidePoints[used - 1] : undefined;
          if (!last || (last.x - x) ** 2 + (last.z - z) ** 2 > 25) {
            const slot = this.guidePool[used]!;
            slot.x = x;
            slot.z = z;
            slot.yawRad = lane.yawRad;
            slot.brakingHint = i === 1 && this.brakingHint;
            this.guidePoints[used++] = slot;
          }
        }
      }
      const nextEdge =
        i < this.routeEdges.length - 1 ? this.graph.edges[this.routeEdges[i + 1]!] : null;
      const isUpcomingTurn = nextEdge ? classifyTurnManeuver(edge, nextEdge) !== 'straight' : false;
      const segLen = (toT - fromT) * lane.lengthM;
      const count = Math.max(1, Math.floor(segLen / CHEVRON_SPACING_M));

      for (let k = 0; k < count && used < MAX_GUIDE_POINTS; k += 1) {
        const t = fromT + ((k + 0.5) / count) * (toT - fromT);
        const remainingOnEdge = (1 - t) * lane.lengthM;
        const slot = this.guidePool[used];
        if (!slot) break;
        slot.x = lane.startX + lane.dirX * lane.lengthM * t;
        slot.z = lane.startZ + lane.dirZ * lane.lengthM * t;
        slot.yawRad = lane.yawRad;
        slot.brakingHint =
          (isUpcomingTurn && remainingOnEdge < 28 && this.brakingHint) ||
          (i === this.routeEdges.length - 1 && (toT - t) * lane.lengthM < 18);
        this.guidePoints[used++] = slot;
      }
    }
    this.guidePoints.length = used;
  }

  private rebuildRouteSet(): void {
    this.routeSet.clear();
    for (const idx of this.routeEdges) {
      this.routeSet.add(idx);
    }
  }
}
