import { DrivingView } from '../shared/driving-view';
import type { SimEventBus } from '../shared/events';
import { clamp, wrapAngleRad, SeededRng } from '../shared/math';
import {
  NPC_ARCHETYPE_CODES,
  MAX_NPC_SLOTS,
  NPC_BLINKER_CODES,
  type ActiveTrouble,
  type NpcArchetype,
  type NpcBlinker,
  type NpcPhysicsMode,
  type NpcProxyTransform,
  type NpcRenderBuffer,
  type TimeOfDay,
  type TrafficSummarySnapshot,
  type TroubleKind,
} from '../shared/phase2-types';
import {
  evaluateSignalAspect,
  type LaneDef,
  type RoadEdge,
  type RoadGraph,
} from '../shared/road-graph';
import { NPC_ARCHETYPES, pickNpcArchetype, TIME_OF_DAY_PROFILES } from './archetypes';
import { anticipatePlayer, CONFLICT_RANGE_SQ } from './conflict';
import { computeIdmAcceleration } from './idm';
import { screenedByBuilding, SCREEN_DISTANCE_M, spawnClear } from './spawn';

export const HYBRID_PHYSICS_RADIUS_M = 15.0;
export const TELEGRAPH_DURATION_SEC = 1.75; // 1.5 - 2.0s mandatory 사전 예고
export const DEADLOCK_TIMEOUT_SEC = 8.5; // 8 - 10s 교착 방지 타이머
const AI_TIME_SLICE_GROUPS = 6; // ~10Hz decision rate at 60fps
const OFFSCREEN_SEC = 0.65;
const SPAWN_CHECK_SEC = 0.85;
const QUEUE_GAP_M = 6;
const LANE_CHANGE_ENTRY_M = 8;
// Leave room to start a signalled bypass after stopping behind a parked car.
const PARKING_ENTRY_M = Math.ceil(
  LANE_CHANGE_ENTRY_M +
    (NPC_ARCHETYPES.heavy.lengthM + NPC_ARCHETYPES.double_parked.lengthM) / 2 +
    NPC_ARCHETYPES.heavy.minHeadwayM +
    1,
);
const SPAWN_BUBBLE_MIN_M = 45;
const SPAWN_BUBBLE_MAX_M = 340;
const DESPAWN_RADIUS_M = 395;
const NEAR_MISS_CLEARANCE_M = 1.55;
const NEAR_MISS_MIN_SPEED_MS = 9.5;
const NEAR_MISS_COOLDOWN_SEC = 1.25;

interface LaneBucket {
  readonly ids: Uint8Array;
  count: number;
}

interface MutableTrouble extends ActiveTrouble {
  remainingSec: number;
}

type Removal = 'density' | 'distance' | 'collision' | 'deadlock' | 'invalid';
interface NpcEntity {
  generation: number;
  retiredFor: Removal | null;
  unseenSec: number;
  id: number;
  active: boolean;
  archetype: NpcArchetype;
  group: number;
  edgeIndex: number;
  laneIndex: number;
  targetLaneIndex: number;
  plannedExit: number;
  junctionStartX: number;
  junctionStartZ: number;
  junctionStartYaw: number;
  junctionLengthM: number;
  stopWarningSec: number;
  leaderId: number;
  s: number;
  lateralOffsetFromLane: number; // animated smoothly during lane change / telegraph
  speedMs: number;
  desiredSpeedFactor: number;
  lengthM: number;
  widthM: number;
  heightM: number;
  colorHex: number;
  blinker: NpcBlinker;
  brakeOn: boolean;
  rollOffsetRad: number;
  telegraphTimerSec: number;
  laneChangeProgress: number; // 0 = idle, (0..1) = moving laterally
  busStopTimerSec: number;
  busStopCooldownSec: number;
  hesitantPauseTimerSec: number;
  stuckTimerSec: number;
  yieldOverrideSec: number;
  stoppedForRed: boolean;
  forcedStallForTest: boolean;
  physicsMode: NpcPhysicsMode;
  dynamicTimerSec: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  yawRad: number;
  nearMissCooldownSec: number;
  dodgeM: number;
  holdSec: number;
  accelerationLimit: number;
  contactSec: number;
}

function createEmptyNpc(id: number): NpcEntity {
  return {
    id,
    generation: 0,
    retiredFor: null,
    unseenSec: 0,
    active: false,
    archetype: 'commuter',
    group: id % AI_TIME_SLICE_GROUPS,
    edgeIndex: 0,
    laneIndex: 0,
    targetLaneIndex: 0,
    plannedExit: -1,
    junctionStartX: 0,
    junctionStartZ: 0,
    junctionStartYaw: 0,
    junctionLengthM: 0,
    stopWarningSec: 0,
    leaderId: -1,
    s: 0,
    lateralOffsetFromLane: 0,
    speedMs: 0,
    desiredSpeedFactor: 1,
    lengthM: 4.3,
    widthM: 1.85,
    heightM: 1.48,
    colorHex: 0x94a3b8,
    blinker: 'none',
    brakeOn: false,
    rollOffsetRad: 0,
    telegraphTimerSec: 0,
    laneChangeProgress: 0,
    busStopTimerSec: 0,
    busStopCooldownSec: 8,
    hesitantPauseTimerSec: 0,
    stuckTimerSec: 0,
    yieldOverrideSec: 0,
    stoppedForRed: false,
    forcedStallForTest: false,
    physicsMode: 'math',
    dynamicTimerSec: 0,
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    yawRad: 0,
    nearMissCooldownSec: 0,
    dodgeM: 0,
    holdSec: 0,
    accelerationLimit: Infinity,
    contactSec: Infinity,
  };
}

/**
 * Lightweight 1D-lane IDM traffic simulator sharing the single RoadGraph with Navigation.
 * Features:
 * - 5 NPC archetypes with mandatory 1.5-2.0s telegraph before lane changes/stops
 * - 6-group time-sliced AI decisions (~10Hz per NPC)
 * - Hybrid physics state tracking (math -> kinematic <=15m -> dynamic on collision)
 * - 8.5s deadlock breaker (yield override or out-of-view despawn)
 * - Random trouble injection updating shared edge congestion weights
 */
export class TrafficManager {
  private readonly graph: RoadGraph;
  private readonly eventBus: SimEventBus;
  private readonly npcs: NpcEntity[] = [];
  private readonly laneBuckets: LaneBucket[][];
  private readonly occupied: LaneBucket[] = new Array(MAX_NPC_SLOTS);
  private occupiedCount = 0;
  private readonly idm = {
    desiredSpeedMs: 0,
    maxAccelMs2: 0,
    comfortDecelMs2: 0,
    minGapM: 0,
    timeHeadwaySec: 0,
  };
  readonly edgeWeights: Float32Array;
  private readonly troubles: MutableTrouble[] = [];
  private readonly proxyScratch: NpcProxyTransform[] = [];
  private readonly nearbyEdgeScratch: Uint32Array;
  private timeOfDay: TimeOfDay = 'midday';
  private nextTroubleNum = 1;
  private aiSliceCounter = 0;
  private deadlockResolvedCount = 0;
  private laneChangesStarted = 0;
  private aiDecisionAccumSec = 0;
  private spawnCheckAccumSec = 0;
  private activeNpcCount = 0;
  private mathCount = 0;
  private kinematicCount = 0;
  private dynamicCount = 0;
  private readonly view = new DrivingView();
  private readonly placementRetry = new SeededRng(0);

  constructor(
    graph: RoadGraph,
    eventBus: SimEventBus,
    private readonly populationLimit = MAX_NPC_SLOTS - 2,
  ) {
    this.graph = graph;
    this.eventBus = eventBus;
    this.edgeWeights = new Float32Array(graph.edges.length);
    this.nearbyEdgeScratch = new Uint32Array(graph.edges.length);
    this.edgeWeights.fill(1.0);
    this.laneBuckets = graph.edges.map((e) =>
      e.lanes.map(() => ({ ids: new Uint8Array(MAX_NPC_SLOTS), count: 0 })),
    );
    for (let i = 0; i < MAX_NPC_SLOTS; i += 1) {
      this.npcs.push(createEmptyNpc(i));
    }
    for (let i = 0; i < MAX_NPC_SLOTS; i += 1) {
      this.proxyScratch.push({
        id: -1,
        active: false,
        mode: 'math',
        x: 0,
        y: 0,
        z: 0,
        yawRad: 0,
        halfWidthM: 0.9,
        halfHeightM: 0.75,
        halfLengthM: 2.1,
      });
    }
  }

  reset(rng: SeededRng, timeOfDay: TimeOfDay = 'midday', playerX = 0, playerZ = 0): void {
    this.timeOfDay = timeOfDay;
    this.view.reset();
    this.troubles.length = 0;
    this.edgeWeights.fill(1.0);
    this.nextTroubleNum = 1;
    this.aiSliceCounter = 0;
    this.deadlockResolvedCount = 0;
    this.laneChangesStarted = 0;
    this.aiDecisionAccumSec = 0;
    this.spawnCheckAccumSec = 0;

    for (const npc of this.npcs) {
      npc.generation = 0;
      npc.active = false;
      npc.physicsMode = 'math';
      npc.stuckTimerSec = 0;
      npc.yieldOverrideSec = 0;
      npc.forcedStallForTest = false;
      npc.telegraphTimerSec = 0;
      npc.laneChangeProgress = 0;
      npc.blinker = 'none';
      npc.brakeOn = false;
      npc.rollOffsetRad = 0;
      npc.dynamicTimerSec = 0;
    }

    // Discard the previous session’s lane buckets before selecting slots.
    this.rebuildLaneBucketsAndWeights();
    const profile = TIME_OF_DAY_PROFILES[this.timeOfDay];
    const desired = Math.min(profile.targetNpcCount, this.populationLimit, MAX_NPC_SLOTS - 2);
    for (let i = 0; i < desired; i += 1) {
      this.trySpawnNpc(rng, playerX, playerZ, true);
    }
    this.rebuildLaneBucketsAndWeights();
    this.refreshCounts();
  }

  setTimeOfDay(timeOfDay: TimeOfDay): void {
    this.timeOfDay = timeOfDay;
  }

  getTimeOfDay(): TimeOfDay {
    return this.timeOfDay;
  }

  getActiveTroubles(): readonly ActiveTrouble[] {
    return this.troubles;
  }

  /**
   * Forces a specific NPC into a stalled state for automated deadlock-breaker verification.
   * Only exposed to core/dev test harnesses via controlled method.
   */
  forceNpcStallForTest(edgeIndex: number, minStuckSec = 0): number | null {
    for (const npc of this.npcs) {
      if (npc.active && npc.archetype !== 'double_parked' && npc.edgeIndex === edgeIndex) {
        npc.speedMs = 0;
        npc.stoppedForRed = false;
        npc.busStopTimerSec = 0;
        npc.stuckTimerSec = minStuckSec;
        npc.forcedStallForTest = true;
        return npc.id;
      }
    }
    return null;
  }

  /** Spawns a deterministic trouble obstacle 2-3 blocks ahead of player or on explicit edge. */
  triggerTrouble(
    kind: TroubleKind,
    activeRouteEdges: readonly number[],
    explicitEdgeId: string | undefined,
    tick: number,
    simTimeSec: number,
  ): ActiveTrouble | null {
    let targetEdge =
      explicitEdgeId !== undefined ? this.graph.edgeById.get(explicitEdgeId) : undefined;
    if (!targetEdge) {
      // Pick 2-3 blocks ahead along the active route (never spawn directly on routeEdges[0] under player)
      const routePick =
        activeRouteEdges.length >= 4
          ? activeRouteEdges[2]
          : activeRouteEdges.length >= 3
            ? activeRouteEdges[2]
            : activeRouteEdges.length >= 2
              ? activeRouteEdges[1]
              : undefined;
      if (routePick !== undefined) {
        targetEdge = this.graph.edges[routePick];
      }
    }
    if (!targetEdge) {
      targetEdge = this.graph.edges[(this.nextTroubleNum * 3) % this.graph.edges.length];
    }
    if (!targetEdge) return null;

    // Avoid duplicating trouble on the same edge
    const existing = this.troubles.find((t) => t.edgeIndex === targetEdge.index);
    if (existing) return existing;

    const sAlongEdge = targetEdge.lengthM * 0.5;
    const lane = targetEdge.lanes[0]!;
    const congestionMult = kind === 'accident' ? 5.5 : kind === 'construction' ? 4.2 : 3.2;
    const trouble: MutableTrouble = {
      id: `trouble_${this.nextTroubleNum++}`,
      kind,
      edgeIndex: targetEdge.index,
      edgeId: targetEdge.id,
      blockedLaneIndex: 0,
      sAlongEdge,
      worldPos: {
        x: lane.startX + lane.dirX * sAlongEdge,
        y: 0,
        z: lane.startZ + lane.dirZ * sAlongEdge,
      },
      yawRad: lane.yawRad,
      congestionMultiplier: congestionMult,
      remainingSec: kind === 'congestion' ? 50 : 75,
      maxDurationSec: kind === 'congestion' ? 50 : 75,
    };
    this.troubles.push(trouble);
    this.edgeWeights[targetEdge.index] = Math.max(
      this.edgeWeights[targetEdge.index] ?? 1.0,
      congestionMult,
    );
    this.eventBus.emitTroubleSpawned(tick, simTimeSec, trouble.id, kind, targetEdge.id);
    return trouble;
  }

  /** Marks an NPC as collided and promoted to Dynamic physics mode (controlled from core). */
  promoteNpcToDynamic(npcId: number): void {
    const npc = this.npcs[npcId];
    if (!npc || !npc.active || npc.physicsMode === 'dynamic') return;
    npc.physicsMode = 'dynamic';
    npc.dynamicTimerSec = 3.2;
    npc.speedMs = 0;
    npc.brakeOn = true;
    npc.blinker = 'hazard';
  }

  /** Syncs dynamic body pose back from Physics without importing Physics. */
  applyDynamicPose(npcId: number, x: number, y: number, z: number, yawRad: number): void {
    const npc = this.npcs[npcId];
    if (!npc || !npc.active || npc.physicsMode !== 'dynamic') return;
    npc.worldX = x;
    npc.worldY = y;
    npc.worldZ = z;
    npc.yawRad = yawRad;
  }

  /** Stable slot ownership keeps moving wrecks attached to their own rigid
   * bodies even when another vehicle leaves the physics bubble. */
  collectHybridProxies(
    playerX: number,
    playerZ: number,
    includeDistant = false,
  ): readonly NpcProxyTransform[] {
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i]!,
        slot = this.proxyScratch[i]!;
      slot.active = false;
      slot.id = -1;
      if (!npc.active) continue;
      const dx = npc.worldX - playerX,
        dz = npc.worldZ - playerZ;
      if (npc.physicsMode !== 'dynamic') {
        if (dx * dx + dz * dz > HYBRID_PHYSICS_RADIUS_M ** 2) {
          npc.physicsMode = 'math';
          // A fallen pole needs occupancy even outside the physics bubble.
          // Math poses never enable rigid bodies in syncNpcProxies.
          if (!includeDistant) continue;
        } else npc.physicsMode = 'kinematic';
      }
      slot.id = i;
      slot.active = true;
      slot.mode = npc.physicsMode;
      slot.x = npc.worldX;
      slot.y = npc.worldY;
      slot.z = npc.worldZ;
      slot.yawRad = npc.yawRad;
      slot.halfWidthM = npc.widthM / 2;
      slot.halfHeightM = npc.heightM / 2;
      slot.halfLengthM = npc.lengthM / 2;
    }
    return this.proxyScratch;
  }

  private retire(npc: NpcEntity, reason: Removal) {
    npc.retiredFor = reason;
    npc.active = false;
    npc.physicsMode = 'math';
    this.proxyScratch[npc.id]!.active = false;
  }

  /** Advances traffic motion every tick; executes AI decisions in 6 time-sliced groups (~10Hz). */
  step(
    dt: number,
    tick: number,
    simTimeSec: number,
    rng: SeededRng,
    playerX: number,
    playerZ: number,
    playerFwdX: number,
    playerFwdZ: number,
    playerSpeedMs: number,
    playerAutoStop: boolean,
    velocityX = playerFwdX * playerSpeedMs,
    velocityZ = playerFwdZ * playerSpeedMs,
    halfLength = 2.3,
    halfWidth = 0.92,
    lookYaw = 0,
  ): void {
    this.view.update(playerFwdX, playerFwdZ, lookYaw, dt);
    // 1. Update trouble lifetimes
    for (let i = this.troubles.length - 1; i >= 0; i -= 1) {
      const t = this.troubles[i]!;
      const nextRemaining = t.remainingSec - dt;
      if (nextRemaining <= 0) {
        this.troubles.splice(i, 1);
      } else {
        t.remainingSec = nextRemaining;
      }
    }

    // 2. Time-sliced AI decisions (every ~16.6ms advance 1 of 6 groups -> ~10Hz per NPC)
    this.aiDecisionAccumSec += dt;
    let sliceGroup = -1;
    if (this.aiDecisionAccumSec >= 1 / 60) {
      this.aiDecisionAccumSec -= 1 / 60;
      sliceGroup = this.aiSliceCounter;
      this.aiSliceCounter = (this.aiSliceCounter + 1) % AI_TIME_SLICE_GROUPS;
    }

    this.rebuildLaneBucketsAndWeights();

    // Locate player projection so NPCs behind an auto-stopping player yield politely
    const profile = TIME_OF_DAY_PROFILES[this.timeOfDay];

    // 3. Advance each active NPC
    for (let i = 0; i < this.npcs.length; i += 1) {
      const npc = this.npcs[i]!;
      if (!npc.active) continue;

      if (npc.nearMissCooldownSec > 0) {
        npc.nearMissCooldownSec = Math.max(0, npc.nearMissCooldownSec - dt);
      }

      const playerDx = npc.worldX - playerX;
      const playerDz = npc.worldZ - playerZ;
      const playerDistSq = playerDx * playerDx + playerDz * playerDz;

      const protectedView = this.view.protects(playerDx, playerDz);
      const screened =
        protectedView &&
        this.activeNpcCount > Math.min(profile.targetNpcCount, this.populationLimit) &&
        npc.physicsMode === 'math' &&
        playerDistSq > 100 ** 2 &&
        screenedByBuilding(this.graph.buildings, playerX, playerZ, playerDx, playerDz);
      npc.unseenSec = protectedView && !screened ? 0 : npc.unseenSec + dt;
      const canRetire = npc.unseenSec >= OFFSCREEN_SEC;
      // Wrecks remain physical while the driver watches or is still nearby.
      if (npc.physicsMode === 'dynamic') {
        npc.dynamicTimerSec -= dt;
        if (npc.dynamicTimerSec <= 0 && playerDistSq > 18 ** 2 && canRetire)
          this.retire(npc, 'collision');
        continue;
      }

      // Hybrid radius transition (math <-> kinematic) & 300-350m bubble despawn on large cities
      if (canRetire && this.graph.halfExtentM > 320 && playerDistSq > DESPAWN_RADIUS_M ** 2) {
        this.retire(npc, 'distance');
        continue;
      }
      if (npc.physicsMode === 'math' && playerDistSq <= HYBRID_PHYSICS_RADIUS_M ** 2) {
        npc.physicsMode = 'kinematic';
      } else if (
        npc.physicsMode === 'kinematic' &&
        playerDistSq > (HYBRID_PHYSICS_RADIUS_M + 3) ** 2
      ) {
        npc.physicsMode = 'math';
      }

      const edge = this.graph.edges[npc.edgeIndex];
      let lane = edge?.lanes[npc.laneIndex];
      if (!edge || !lane) {
        this.retire(npc, 'invalid');
        continue;
      }

      // Double-parked urban bottleneck stays stationary with hazard blinkers
      if (npc.archetype === 'double_parked') {
        npc.speedMs = 0;
        npc.blinker = 'hazard';
        npc.brakeOn = true;
        npc.worldX = lane.startX + lane.dirX * npc.s + lane.rightX * 0.45;
        npc.worldZ = lane.startZ + lane.dirZ * npc.s + lane.rightZ * 0.45;
        npc.worldY = npc.heightM * 0.5;
        npc.yawRad = lane.yawRad;
        this.checkNearMiss(
          npc,
          playerX,
          playerZ,
          playerFwdX,
          playerFwdZ,
          playerSpeedMs,
          tick,
          simTimeSec,
        );
        continue;
      }

      if (npc.yieldOverrideSec > 0) {
        npc.yieldOverrideSec = Math.max(0, npc.yieldOverrideSec - dt);
      }

      const fx = npc.s < 0 ? -Math.sin(npc.yawRad) : lane.dirX;
      const fz = npc.s < 0 ? -Math.cos(npc.yawRad) : lane.dirZ;
      // Keep unwinding an earlier dodge, but skip the full prediction
      // call for distant cars. A stale braking cap must never survive.
      if (playerDistSq < CONFLICT_RANGE_SQ || npc.holdSec > 0 || npc.dodgeM !== 0) {
        anticipatePlayer(
          npc,
          dt,
          fx,
          fz,
          edge.laneWidthM,
          -playerDx,
          -playerDz,
          playerFwdX,
          playerFwdZ,
          velocityX,
          velocityZ,
          halfLength,
          halfWidth,
          !playerAutoStop &&
            npc.s > 0 &&
            lane.lengthM - npc.s > 5 &&
            !npc.laneChangeProgress &&
            !npc.busStopTimerSec,
        );
      } else {
        npc.accelerationLimit = Infinity;
        npc.contactSec = Infinity;
      }
      // A gap may close during the 1.75 s warning. Recheck it before committing.
      const targetLane = edge.lanes[npc.targetLaneIndex];
      if (
        npc.telegraphTimerSec > 0 &&
        (npc.contactSec < 3 ||
          !targetLane ||
          !this.isTargetLaneClear(edge.index, npc.targetLaneIndex, npc.s, npc.lengthM) ||
          (Math.abs(
            (playerX - targetLane.startX) * lane.rightX +
              (playerZ - targetLane.startZ) * lane.rightZ,
          ) <
            npc.widthM / 2 + halfWidth + 0.4 &&
            Math.abs(
              (playerX - lane.startX) * lane.dirX + (playerZ - lane.startZ) * lane.dirZ - npc.s,
            ) <
              npc.lengthM / 2 +
                halfLength +
                4 +
                Math.abs(velocityX * fx + velocityZ * fz - npc.speedMs) * 1.2))
      ) {
        npc.telegraphTimerSec = 0;
        npc.targetLaneIndex = npc.laneIndex;
        npc.blinker = 'none';
      }

      // Update telegraph & lane-change interpolation smoothly
      if (npc.telegraphTimerSec > 0) {
        npc.telegraphTimerSec = Math.max(0, npc.telegraphTimerSec - dt);
        const dirSign = npc.targetLaneIndex > npc.laneIndex ? -1 : 1; // laneIndex+ is left (-right)
        npc.rollOffsetRad =
          dirSign * 0.045 * Math.min(1, (TELEGRAPH_DURATION_SEC - npc.telegraphTimerSec) / 0.5);
        if (npc.telegraphTimerSec === 0 && npc.targetLaneIndex !== npc.laneIndex) {
          npc.laneChangeProgress = 0.001;
          this.laneChangesStarted += 1;
        }
      } else if (npc.laneChangeProgress > 0) {
        npc.laneChangeProgress += dt * 0.95;
        if (targetLane) {
          const totalShift = targetLane.lateralOffsetM - lane.lateralOffsetM;
          npc.lateralOffsetFromLane = totalShift * Math.min(1, npc.laneChangeProgress);
          npc.rollOffsetRad =
            Math.sign(totalShift) * 0.035 * Math.sin(npc.laneChangeProgress * Math.PI);
        }
        if (npc.laneChangeProgress >= 1) {
          // Headway and a same-tick junction entry must use the new
          // lane as soon as the lateral offset is cleared.
          if (targetLane) {
            npc.laneIndex = npc.targetLaneIndex;
            lane = targetLane;
          }
          npc.lateralOffsetFromLane = 0;
          npc.laneChangeProgress = 0;
          npc.blinker = 'none';
          npc.rollOffsetRad = 0;
        }
      } else {
        npc.rollOffsetRad *= Math.exp(-8 * dt);
      }

      if (npc.stopWarningSec > 0) {
        npc.stopWarningSec = Math.max(0, npc.stopWarningSec - dt);
        if (npc.stopWarningSec === 0) {
          if (npc.archetype === 'heavy') npc.busStopTimerSec = 3.2;
          else npc.hesitantPauseTimerSec = 1.4;
        }
      }

      // Plan the exit before the stop line so approaching players see the turn signal.
      const approachM = lane.lengthM - npc.s;
      const lookAhead =
        TELEGRAPH_DURATION_SEC * npc.speedMs +
        0.5 * NPC_ARCHETYPES[npc.archetype].maxAccelMs2 * TELEGRAPH_DURATION_SEC ** 2;
      if (npc.s >= 0 && npc.plannedExit < 0 && approachM <= lookAhead) {
        npc.plannedExit = this.chooseExit(edge, rng);
      }
      const exit = this.graph.edges[npc.plannedExit];
      const turning = exit && edge.dirX * exit.dirX + edge.dirZ * exit.dirZ < 0.97;
      if (
        turning &&
        npc.laneChangeProgress === 0 &&
        npc.telegraphTimerSec === 0 &&
        !npc.stopWarningSec &&
        !npc.busStopTimerSec &&
        !npc.hesitantPauseTimerSec
      ) {
        npc.blinker = edge.rightX * exit.dirX + edge.rightZ * exit.dirZ > 0 ? 'right' : 'left';
      }

      // Time-sliced AI decisions (10Hz per NPC)
      if (npc.s >= 0 && npc.plannedExit < 0 && npc.group === sliceGroup) {
        this.runNpcDecisionSlice(npc, edge.index, simTimeSec, rng);
      }

      // O(1) leader lookup inside 1D lane bucket
      let leaderGapM = Infinity;
      let leaderSpeedMs = 0;
      const leader = this.npcs[npc.leaderId];
      if (
        leader &&
        leader.active &&
        leader.physicsMode !== 'dynamic' &&
        leader.edgeIndex === npc.edgeIndex &&
        leader.laneIndex === npc.laneIndex
      ) {
        leaderGapM = leader.s - leader.lengthM * 0.5 - (npc.s + npc.lengthM * 0.5);
        leaderSpeedMs = leader.speedMs;
      }

      // A real queue can outlast several deadlock timeouts. Only a virtual
      // obstruction can be waived, never the headway to the vehicle ahead.
      let queued = leaderGapM < QUEUE_GAP_M;

      // Check virtual obstacle: trouble zone blocking lane 0
      for (let j = 0; j < this.troubles.length; j++) {
        const tr = this.troubles[j]!;
        if (
          tr.edgeIndex === npc.edgeIndex &&
          tr.blockedLaneIndex === npc.laneIndex &&
          tr.sAlongEdge > npc.s &&
          tr.kind !== 'congestion'
        ) {
          const gap = tr.sAlongEdge - 4.5 - (npc.s + npc.lengthM * 0.5);
          if (npc.yieldOverrideSec > 0 && gap < QUEUE_GAP_M) continue;
          if (gap < leaderGapM) {
            leaderGapM = gap;
            leaderSpeedMs = 0;
          }
        }
      }

      // Respect player (especially when player is in automated curb-stop sequence!)
      // Project without clamping. A distant car beyond the intersection
      // must not become an obstacle at the end of every parallel lane.
      const px = playerX - lane.startX;
      const pz = playerZ - lane.startZ;
      const playerS = px * lane.dirX + pz * lane.dirZ;
      const side = px * lane.rightX + pz * lane.rightZ - npc.lateralOffsetFromLane - npc.dodgeM;
      const latClear = Math.abs(side);
      const along = velocityX * lane.dirX + velocityZ * lane.dirZ;
      const following =
        playerAutoStop ||
        (along <= npc.speedMs + 0.1 &&
          (Math.abs(velocityX * lane.rightX + velocityZ * lane.rightZ) < 1.5 ||
            playerFwdX * lane.dirX + playerFwdZ * lane.dirZ > 0.8));
      // Straight-line time-to-contact misses a turn across a parallel car.
      // Give its rear bumper room before committing to the junction curve.
      if (
        turning &&
        edge.laneCount > 1 &&
        npc.s >= 0 &&
        side * (lane.rightX * exit.dirX + lane.rightZ * exit.dirZ) > 0 &&
        latClear < edge.laneWidthM + halfWidth &&
        playerFwdX * lane.dirX + playerFwdZ * lane.dirZ > 0.8 &&
        playerS > npc.s &&
        playerS <= lane.lengthM + halfLength + npc.lengthM / 2
      ) {
        // Close excess headway over one second, then match pace. Limit
        // acceleration continuously so the brake lamps don't pulse as
        // relative speed crosses zero.
        const clearance = playerS - npc.s - halfLength - npc.lengthM / 2 - 1.5;
        const target = Math.max(0, along + clearance);
        npc.accelerationLimit = Math.min(
          npc.accelerationLimit,
          Math.max(-6, 2 * (target - npc.speedMs)),
        );
      }
      let playerLeads = false;
      if (
        following &&
        playerS > npc.s &&
        playerS <= lane.lengthM + 4 &&
        latClear < (playerAutoStop ? 3.1 : npc.widthM * 0.5 + halfWidth + 0.15) &&
        playerS - npc.s < 40
      ) {
        const pGap = playerS - halfLength - (npc.s + npc.lengthM * 0.5);
        if (pGap < leaderGapM) {
          leaderGapM = Math.max(0.2, pGap);
          playerLeads = true;
          leaderSpeedMs = playerAutoStop ? 0 : Math.max(0, along);
        }
      }

      // The next lane also holds cars crossing the junction (negative s).
      // Stop at the line when a slow queue leaves no space on the far side.
      const distToStop = approachM - npc.lengthM * 0.5;
      if (exit && distToStop >= -0.5 && distToStop < leaderGapM && this.exitBlocked(npc, exit)) {
        queued = true;
        leaderGapM = distToStop;
        leaderSpeedMs = 0;
      }

      // Virtual obstacle: red/yellow traffic light stop bar
      const toNode = this.graph.nodes[edge.toNodeIndex];
      npc.stoppedForRed = false;
      if (toNode && toNode.hasSignal) {
        const aspect = evaluateSignalAspect(toNode, edge, simTimeSec);
        if ((aspect === 'red' || (aspect === 'yellow' && distToStop > 8)) && distToStop >= -0.5) {
          if (distToStop < leaderGapM) {
            leaderGapM = distToStop;
            leaderSpeedMs = 0;
            if (distToStop < 7) {
              npc.stoppedForRed = true;
            }
          }
        }
      }

      // Compute IDM longitudinal acceleration
      const spec = NPC_ARCHETYPES[npc.archetype];
      let targetSpeed =
        edge.speedLimitMs * spec.speedScale * profile.speedScale * npc.desiredSpeedFactor;
      if (turning) targetSpeed = Math.min(targetSpeed, Math.sqrt(36 + 6 * approachM));
      if (npc.s < 0 && Math.abs(wrapAngleRad(lane.yawRad - npc.junctionStartYaw)) > 0.25)
        targetSpeed = Math.min(targetSpeed, 6);
      if (npc.busStopTimerSec > 0) {
        npc.busStopTimerSec = Math.max(0, npc.busStopTimerSec - dt);
        targetSpeed = 0;
        npc.blinker = 'hazard';
        if (npc.busStopTimerSec === 0) {
          npc.blinker = 'none';
          npc.busStopCooldownSec = 18;
        }
      } else if (npc.hesitantPauseTimerSec > 0) {
        npc.hesitantPauseTimerSec = Math.max(0, npc.hesitantPauseTimerSec - dt);
        if (!npc.hesitantPauseTimerSec) npc.blinker = 'none';
        targetSpeed *= 0.25;
        npc.brakeOn = true;
      }

      if (npc.busStopCooldownSec > 0) {
        npc.busStopCooldownSec = Math.max(0, npc.busStopCooldownSec - dt);
      }

      if (npc.forcedStallForTest) {
        npc.speedMs = 0;
        npc.brakeOn = true;
      } else {
        this.idm.desiredSpeedMs = Math.max(0.5, targetSpeed);
        this.idm.maxAccelMs2 = spec.maxAccelMs2;
        this.idm.comfortDecelMs2 = spec.comfortDecelMs2;
        this.idm.minGapM = spec.minHeadwayM;
        this.idm.timeHeadwaySec = spec.desiredTimeHeadwaySec;
        const accel = Math.min(
          npc.accelerationLimit,
          computeIdmAcceleration(npc.speedMs, leaderGapM, leaderSpeedMs, this.idm),
        );

        npc.speedMs = clamp(npc.speedMs + accel * dt, 0, Math.max(2, edge.speedLimitMs * 1.15));
        npc.brakeOn = accel < -0.65 || npc.speedMs < 0.3 || npc.hesitantPauseTimerSec > 0;
        npc.s += npc.speedMs * dt;
      }

      // Advance across intersection onto outgoing edge
      if (npc.s >= lane.lengthM) {
        this.transitionNpcToNextEdge(npc, edge, lane, rng);
        if (!npc.active) continue;
      }

      const curEdge = this.graph.edges[npc.edgeIndex] ?? edge;
      const curLane =
        curEdge.lanes[Math.min(npc.laneIndex, curEdge.lanes.length - 1)] ?? curEdge.lanes[0]!;
      if (npc.s < 0) {
        this.crossIntersection(npc, curLane);
      } else {
        if (npc.junctionLengthM > 0) {
          npc.blinker = 'none';
          npc.junctionLengthM = 0;
        }
        npc.worldX =
          curLane.startX +
          curLane.dirX * npc.s +
          curLane.rightX * (npc.lateralOffsetFromLane + npc.dodgeM);
        npc.worldZ =
          curLane.startZ +
          curLane.dirZ * npc.s +
          curLane.rightZ * (npc.lateralOffsetFromLane + npc.dodgeM);
        npc.yawRad = curLane.yawRad;
      }
      npc.worldY = npc.heightM * 0.5;

      // A zero acceleration cap means deliberate coasting before braking.
      // Do not launch a slowly yielding car into the approaching player.
      const intentionallyStopped =
        queued ||
        npc.stoppedForRed ||
        npc.busStopTimerSec > 0 ||
        playerLeads ||
        npc.accelerationLimit <= 0;
      if (npc.speedMs < 0.4 && !intentionallyStopped) {
        npc.stuckTimerSec += dt;
        if (npc.stuckTimerSec >= DEADLOCK_TIMEOUT_SEC) {
          const waited = npc.stuckTimerSec;
          npc.stuckTimerSec = 0;
          npc.forcedStallForTest = false;
          this.deadlockResolvedCount += 1;
          if (canRetire && playerDistSq > 65 ** 2) {
            this.retire(npc, 'deadlock');
            this.eventBus.emitDeadlockResolved(tick, simTimeSec, npc.id, 'despawn', waited);
            continue;
          } else {
            npc.yieldOverrideSec = 3.5;
            npc.speedMs = Math.max(npc.speedMs, 2.2);
            this.eventBus.emitDeadlockResolved(tick, simTimeSec, npc.id, 'yield_override', waited);
          }
        }
      } else {
        npc.stuckTimerSec = 0;
      }

      this.checkNearMiss(
        npc,
        playerX,
        playerZ,
        playerFwdX,
        playerFwdZ,
        playerSpeedMs,
        tick,
        simTimeSec,
      );
    }

    // 4. If a retirement takes us below target, leave the slot empty for
    // this tick and look for a safe replacement next tick. If none fits,
    // use the normal cadence so we don't retry every simulation step.
    const previousCount = this.activeNpcCount;
    this.refreshCounts();
    this.spawnCheckAccumSec += dt;
    if (
      this.activeNpcCount < previousCount &&
      this.activeNpcCount < Math.min(profile.targetNpcCount, this.populationLimit)
    ) {
      this.spawnCheckAccumSec = SPAWN_CHECK_SEC;
    } else if (this.spawnCheckAccumSec >= SPAWN_CHECK_SEC) {
      this.spawnCheckAccumSec = 0;
      const missing = Math.min(profile.targetNpcCount, this.populationLimit) - this.activeNpcCount;
      // When rush hour ends, retire distant cars gradually. Keep all nearby
      // traffic and active collision bodies in place.
      let surplus = Math.min(3, -missing);
      for (let i = 0; i < this.npcs.length && surplus > 0; i++) {
        const npc = this.npcs[i]!;
        if (
          npc.active &&
          npc.physicsMode === 'math' &&
          npc.unseenSec >= OFFSCREEN_SEC &&
          Math.hypot(npc.worldX - playerX, npc.worldZ - playerZ) > 100
        ) {
          this.retire(npc, 'density');
          surplus--;
        }
      }
      const toSpawn = Math.min(3, Math.max(0, missing));
      for (let s = 0; s < toSpawn; s += 1) {
        this.trySpawnNpc(rng, playerX, playerZ, false, playerFwdX, playerFwdZ, playerSpeedMs);
      }
      this.refreshCounts();
    }
  }

  /** Copies active NPC transforms directly into a pre-allocated typed render buffer (zero-alloc). */
  writeRenderBuffer(out: NpcRenderBuffer): number {
    let idx = 0;
    for (let i = 0; i < this.npcs.length && idx < out.capacity; i += 1) {
      const npc = this.npcs[i]!;
      if (!npc.active) continue;
      out.id[idx] = npc.id;
      out.speedMs[idx] = npc.speedMs;
      out.posX[idx] = npc.worldX;
      out.posY[idx] = npc.worldY;
      out.posZ[idx] = npc.worldZ;
      out.yawRad[idx] = npc.yawRad;
      out.rollOffsetRad[idx] = npc.rollOffsetRad;
      out.lengthM[idx] = npc.lengthM;
      out.widthM[idx] = npc.widthM;
      out.heightM[idx] = npc.heightM;
      out.archetypeCode[idx] = NPC_ARCHETYPE_CODES[npc.archetype];
      out.blinkerCode[idx] = NPC_BLINKER_CODES[npc.blinker];
      out.brakeOn[idx] = npc.brakeOn ? 1 : 0;
      out.colorHex[idx] = npc.colorHex;
      idx += 1;
    }
    out.count = idx;
    return idx;
  }

  get npcCapacity(): number {
    return this.npcs.length;
  }

  /** Borrow only until the next traffic tick. */
  readNpcMotion(
    id: number,
  ): Readonly<
    Pick<
      NpcEntity,
      'worldX' | 'worldZ' | 'yawRad' | 'speedMs' | 'widthM' | 'lengthM' | 'physicsMode'
    >
  > | null {
    const npc = this.npcs[id];
    return npc?.active ? npc : null;
  }

  getNpcPosition(id: number): Readonly<{ worldX: number; worldZ: number }> | null {
    const npc = this.readNpcMotion(id);
    return npc ? { worldX: npc.worldX, worldZ: npc.worldZ } : null;
  }

  getSummary(): TrafficSummarySnapshot {
    return {
      activeNpcCount: this.activeNpcCount,
      mathModeCount: this.mathCount,
      kinematicModeCount: this.kinematicCount,
      dynamicModeCount: this.dynamicCount,
      deadlockResolvedCount: this.deadlockResolvedCount,
      laneChangesStarted: this.laneChangesStarted,
      activeTroubles: this.troubles,
      timeOfDay: this.timeOfDay,
    };
  }

  private runNpcDecisionSlice(
    npc: NpcEntity,
    edgeIndex: number,
    simTimeSec: number,
    rng: SeededRng,
  ): void {
    const edge = this.graph.edges[edgeIndex];
    if (
      !edge ||
      npc.stopWarningSec > 0 ||
      npc.busStopTimerSec > 0 ||
      npc.hesitantPauseTimerSec > 0 ||
      npc.telegraphTimerSec > 0 ||
      npc.laneChangeProgress > 0
    )
      return;

    // Periodic bus/truck stop on curb lane with telegraph
    if (
      npc.archetype === 'heavy' &&
      npc.laneIndex === 0 &&
      npc.busStopCooldownSec <= 0 &&
      npc.busStopTimerSec <= 0 &&
      npc.s > edge.lengthM * 0.3 &&
      npc.s < edge.lengthM * 0.65 &&
      rng.next() < 0.08
    ) {
      npc.stopWarningSec = TELEGRAPH_DURATION_SEC;
      npc.blinker = 'hazard';
      return;
    }

    // Hesitant driver occasional speed wobble & brake flicker
    if (npc.archetype === 'hesitant') {
      npc.desiredSpeedFactor = 0.8 + 0.3 * Math.sin(simTimeSec * 1.1 + npc.id);
      if (npc.hesitantPauseTimerSec <= 0 && rng.next() < 0.04) {
        npc.stopWarningSec = TELEGRAPH_DURATION_SEC;
        npc.blinker = 'hazard';
        return;
      }
    }

    // Lane changer / obstacle avoidance (ALWAYS telegraphed 1.5-2.0s before moving laterally!)
    if (
      npc.dodgeM === 0 &&
      npc.contactSec > 3 &&
      edge.laneCount >= 2 &&
      npc.telegraphTimerSec <= 0 &&
      npc.laneChangeProgress === 0 &&
      npc.s > LANE_CHANGE_ENTRY_M &&
      npc.s < edge.lengthM - Math.max(16, npc.speedMs * (TELEGRAPH_DURATION_SEC + 1.1))
    ) {
      const wantBypass = this.isLaneBlockedAhead(npc, edge.index);
      const eager = npc.archetype === 'lane_changer' && rng.next() < 0.06;
      if (wantBypass || eager) {
        const candidateLane = npc.laneIndex === 0 ? 1 : 0;
        if (this.isTargetLaneClear(edge.index, candidateLane, npc.s, npc.lengthM)) {
          npc.targetLaneIndex = candidateLane;
          npc.telegraphTimerSec = TELEGRAPH_DURATION_SEC;
          // laneIndex+ moves left (-right)
          npc.blinker = candidateLane > npc.laneIndex ? 'left' : 'right';
        }
      }
    }
  }

  private isLaneBlockedAhead(npc: NpcEntity, edgeIndex: number): boolean {
    const bucket = this.laneBuckets[edgeIndex]?.[npc.laneIndex];
    if (bucket) {
      for (let i = 0; i + 1 < bucket.count; i++) {
        if (bucket.ids[i] !== npc.id) continue;
        const leader = this.npcs[bucket.ids[i + 1]!]!;
        if (
          leader.active &&
          (leader.archetype === 'double_parked' || leader.speedMs < 0.5) &&
          leader.s - npc.s < 22
        )
          return true;
        break;
      }
    }
    for (let i = 0; i < this.troubles.length; i++) {
      const t = this.troubles[i]!;
      if (
        t.edgeIndex === edgeIndex &&
        t.blockedLaneIndex === npc.laneIndex &&
        t.sAlongEdge > npc.s &&
        t.sAlongEdge - npc.s < 28
      )
        return true;
    }
    return false;
  }

  private isTargetLaneClear(
    edgeIndex: number,
    targetLane: number,
    myS: number,
    myLen: number,
  ): boolean {
    const bucket = this.laneBuckets[edgeIndex]?.[targetLane];
    if (!bucket) return true;
    for (let i = 0; i < bucket.count; i++) {
      const other = this.npcs[bucket.ids[i]!];
      if (!other || !other.active) continue;
      if (Math.abs(other.s - myS) < (other.lengthM + myLen) * 0.5 + 4.5) {
        return false;
      }
    }
    return true;
  }

  private exitBlocked(npc: NpcEntity, exit: RoadEdge): boolean {
    const laneIndex = Math.min(npc.laneIndex, exit.laneCount - 1);
    const bucket = this.laneBuckets[exit.index]?.[laneIndex];
    if (!bucket?.count) return false;
    const tail = this.npcs[bucket.ids[0]!]!;
    return (
      tail.active &&
      tail.edgeIndex === exit.index &&
      tail.laneIndex === laneIndex &&
      tail.speedMs < 2 &&
      tail.s - tail.lengthM * 0.5 < npc.lengthM + NPC_ARCHETYPES[npc.archetype].minHeadwayM
    );
  }

  private chooseExit(edge: RoadEdge, rng: SeededRng): number {
    const exits = this.graph.nodes[edge.toNodeIndex]?.outgoingEdgeIndices;
    if (!exits?.length) return -1;
    const reverse = exits.indexOf(edge.oppositeEdgeIndex);
    if (exits.length === 1) return exits[0]!;
    const count = exits.length - Number(reverse >= 0);
    const pick = Math.floor(rng.next() * count);
    return exits[reverse >= 0 && pick >= reverse ? pick + 1 : pick]!;
  }

  private transitionNpcToNextEdge(
    npc: NpcEntity,
    edge: RoadEdge,
    lane: LaneDef,
    rng: SeededRng,
  ): void {
    const exit =
      this.graph.edges[npc.plannedExit < 0 ? this.chooseExit(edge, rng) : npc.plannedExit];
    if (!exit) {
      this.retire(npc, 'invalid');
      return;
    }
    npc.edgeIndex = exit.index;
    npc.laneIndex = Math.min(npc.laneIndex, exit.laneCount - 1);
    npc.targetLaneIndex = npc.laneIndex;
    npc.plannedExit = -1;
    const next = exit.lanes[npc.laneIndex]!;
    npc.junctionStartX = lane.endX + lane.rightX * (npc.lateralOffsetFromLane + npc.dodgeM);
    npc.junctionStartZ = lane.endZ + lane.rightZ * (npc.lateralOffsetFromLane + npc.dodgeM);
    npc.junctionStartYaw = lane.yawRad;
    const chord = Math.hypot(next.startX - npc.junctionStartX, next.startZ - npc.junctionStartZ);
    const turn = Math.abs(wrapAngleRad(next.yawRad - lane.yawRad));
    npc.junctionLengthM = Math.max(chord * (1 + 0.055 * turn * turn), turn * 2.5, 0.1);
    // Negative progress is the gap between stop lines. Include it in the
    // outgoing queue's headway and carry the overshoot into the junction.
    npc.s -= lane.lengthM + npc.junctionLengthM;
    npc.dodgeM = npc.holdSec = 0;
    npc.lateralOffsetFromLane = 0;
    npc.laneChangeProgress = 0;
    npc.telegraphTimerSec = 0;
  }

  /** Cubic Hermite curve with the entry and exit lane tangents. */
  private crossIntersection(npc: NpcEntity, lane: LaneDef): void {
    const length = npc.junctionLengthM;
    const t = clamp(1 + npc.s / length, 0, 1);
    const blend = t * t * (3 - 2 * t);
    const from = t * (1 - t) * (1 - t) * length;
    const to = t * t * (t - 1) * length;
    const yaw = npc.junctionStartYaw;
    npc.worldX =
      npc.junctionStartX +
      (lane.startX - npc.junctionStartX) * blend -
      Math.sin(yaw) * from +
      lane.dirX * to;
    npc.worldZ =
      npc.junctionStartZ +
      (lane.startZ - npc.junctionStartZ) * blend -
      Math.cos(yaw) * from +
      lane.dirZ * to;
    npc.yawRad = yaw + wrapAngleRad(lane.yawRad - yaw) * t;
  }

  private nearPickup(edge: number, x: number, z: number) {
    for (let i = 0; i < this.graph.curbAnchors.length; i++) {
      const a = this.graph.curbAnchors[i]!;
      if (a.edgeIndex === edge && Math.hypot(a.pos.x - x, a.pos.z - z) < 22) return true;
    }
    return false;
  }

  private trySpawnNpc(
    sessionRng: SeededRng,
    playerX: number,
    playerZ: number,
    initial: boolean,
    forwardX = 0,
    forwardZ = 0,
    speedMs = 0,
  ): boolean {
    let slot: NpcEntity | undefined;
    for (let i = 0; i < this.npcs.length; i++) {
      if (!this.npcs[i]!.active) {
        slot = this.npcs[i];
        break;
      }
    }
    if (!slot) return false;
    const profile = TIME_OF_DAY_PROFILES[this.timeOfDay];

    // Pre-filter edges within the spawn bubble on large 2x2km maps so spawns stay O(local)
    const minDistM = initial ? 26 : SPAWN_BUBBLE_MIN_M;
    const maxR2 = (SPAWN_BUBBLE_MAX_M + 60) ** 2;
    const minR2 = Math.max(0, minDistM - 30) * Math.max(0, minDistM - 30);
    const useFiltered = this.graph.edges.length > 80;
    let poolLen = this.graph.edges.length;
    if (useFiltered) {
      poolLen = 0;
      for (let i = 0; i < this.graph.edges.length; i += 1) {
        const e = this.graph.edges[i]!;
        const mx = (e.startX + e.endX) * 0.5 - playerX;
        const mz = (e.startZ + e.endZ) * 0.5 - playerZ;
        const d2 = mx * mx + mz * mz;
        if (d2 >= minR2 && d2 <= maxR2) {
          this.nearbyEdgeScratch[poolLen++] = i;
        }
      }
    }

    if (poolLen === 0) return false;

    // Moving down a street exhausts the forward traffic first. Try cross
    // streets ahead, then keep the usual 20 attempts anywhere safe.
    const moving = speedMs > 3 && this.graph.halfExtentM > 320;
    const aheadTrials = moving ? 16 : 0;
    let rng = sessionRng;
    for (let attempt = 0; attempt < 20 + aheadTrials; attempt += 1) {
      const pick = Math.floor(rng.next() * poolLen);
      const edgeIdx = useFiltered ? (this.nearbyEdgeScratch[pick] ?? 0) : pick;
      const edge = this.graph.edges[edgeIdx];
      if (!edge) continue;
      // Weight spawns subtly by district x time-of-day density profile
      const densityWeight = profile.districtDensity[edge.district] ?? 1.0;
      if (densityWeight < 1.0 && rng.next() > densityWeight) continue;

      const archetype = pickNpcArchetype(rng.next(), profile.doubleParkedScale);
      // Prefer multi-lane streets for double-parked hazard cars so 1-lane alleys stay navigable
      if (archetype === 'double_parked' && edge.laneCount < 2) continue;
      const laneIdx = archetype === 'double_parked' ? 0 : Math.floor(rng.next() * edge.laneCount);
      const lane = edge.lanes[laneIdx]!;
      const s = lane.lengthM * (0.18 + rng.next() * 0.64);
      const laneX = lane.startX + lane.dirX * s;
      const laneZ = lane.startZ + lane.dirZ * s;
      const parked = archetype === 'double_parked';
      const wx = parked ? laneX + lane.rightX * 0.45 : laneX;
      const wz = parked ? laneZ + lane.rightZ * 0.45 : laneZ;
      const dx = wx - playerX;
      const dz = wz - playerZ;
      const d = Math.hypot(dx, dz);

      // The initial traffic lottery samples lane centres. A parked car must
      // also fit at its actual curb offset without blocking a pickup.
      if (initial && parked) {
        const centerDist = Math.hypot(laneX - playerX, laneZ - playerZ);
        if (
          centerDist < minDistM ||
          centerDist > SPAWN_BUBBLE_MAX_M ||
          this.nearPickup(edgeIdx, laneX, laneZ)
        )
          continue;
      } else if (d < minDistM || d > SPAWN_BUBBLE_MAX_M) continue;
      if (
        attempt < aheadTrials &&
        (dx * forwardX + dz * forwardZ < SPAWN_BUBBLE_MIN_M || d > 300 || d < SCREEN_DISTANCE_M)
      )
        continue;
      if (
        !initial &&
        this.view.protects(dx, dz) &&
        (!moving || !screenedByBuilding(this.graph.buildings, playerX, playerZ, dx, dz))
      )
        continue;

      const spec = NPC_ARCHETYPES[archetype];
      const clear =
        (!parked ||
          (s >= PARKING_ENTRY_M &&
            d >= minDistM &&
            d <= SPAWN_BUBBLE_MAX_M &&
            !this.nearPickup(edgeIdx, wx, wz))) &&
        spawnClear(this.npcs, edgeIdx, laneIdx, s, wx, wz, spec);
      if (!clear && !initial) continue;
      // Preserve the original three vehicle draws per initial candidate. Extra
      // spacing retries must not shift the first passenger's seeded route.
      const speedRoll = rng.next();
      const colorRoll = rng.next();
      const cooldownRoll = rng.next();
      if (!clear) {
        if (rng === sessionRng) {
          this.placementRetry.reset(speedRoll * 0x1_0000_0000);
          rng = this.placementRetry;
        }
        continue;
      }
      slot.generation++;
      slot.unseenSec = 0;
      slot.retiredFor = null;
      slot.active = true;
      slot.archetype = archetype;
      slot.edgeIndex = edgeIdx;
      slot.laneIndex = laneIdx;
      slot.targetLaneIndex = laneIdx;
      slot.plannedExit = -1;
      slot.junctionLengthM = 0;
      slot.stopWarningSec = 0;
      slot.forcedStallForTest = false;
      slot.leaderId = -1;
      slot.s = s;
      slot.lateralOffsetFromLane = 0;
      slot.speedMs = archetype === 'double_parked' ? 0 : edge.speedLimitMs * spec.speedScale * 0.7;
      slot.desiredSpeedFactor = 0.92 + speedRoll * 0.16;
      slot.lengthM = spec.lengthM;
      slot.widthM = spec.widthM;
      slot.heightM = spec.heightM;
      slot.colorHex = spec.paletteHex[Math.floor(colorRoll * spec.paletteHex.length)] ?? 0x94a3b8;
      slot.blinker = archetype === 'double_parked' ? 'hazard' : 'none';
      slot.brakeOn = archetype === 'double_parked';
      slot.rollOffsetRad = 0;
      slot.telegraphTimerSec = 0;
      slot.laneChangeProgress = 0;
      slot.busStopTimerSec = 0;
      slot.busStopCooldownSec = 6 + cooldownRoll * 14;
      slot.hesitantPauseTimerSec = 0;
      slot.stuckTimerSec = 0;
      slot.yieldOverrideSec = 0;
      slot.stoppedForRed = false;
      slot.physicsMode = d <= HYBRID_PHYSICS_RADIUS_M ? 'kinematic' : 'math';
      slot.dynamicTimerSec = 0;
      slot.worldX = wx;
      slot.worldY = spec.heightM * 0.5;
      slot.worldZ = wz;
      slot.yawRad = lane.yawRad;
      slot.nearMissCooldownSec = 0;
      slot.dodgeM = slot.holdSec = 0;
      slot.accelerationLimit = slot.contactSec = Infinity;
      return true;
    }
    return false;
  }

  private rebuildLaneBucketsAndWeights(): void {
    for (let i = 0; i < this.occupiedCount; i++) this.occupied[i]!.count = 0;
    this.occupiedCount = 0;
    this.edgeWeights.fill(1);

    for (let i = 0; i < this.npcs.length; i += 1) {
      const npc = this.npcs[i]!;
      if (!npc.active || npc.physicsMode === 'dynamic') continue;
      const bucket = this.laneBuckets[npc.edgeIndex]?.[npc.laneIndex];
      if (bucket) {
        if (bucket.count === 0) this.occupied[this.occupiedCount++] = bucket;
        // Short queues stay sorted on insertion. Equal positions retain slot order.
        let j = bucket.count;
        while (j > 0 && this.npcs[bucket.ids[j - 1]!]!.s > npc.s) {
          bucket.ids[j] = bucket.ids[j - 1]!;
          j--;
        }
        bucket.ids[j] = npc.id;
        bucket.count++;
      }
      // Congestion bump for slow/double-parked cars
      const add = npc.archetype === 'double_parked' ? 0.35 : npc.speedMs < 2 ? 0.25 : 0.08;
      this.edgeWeights[npc.edgeIndex] = (this.edgeWeights[npc.edgeIndex] ?? 1.0) + add;
    }

    // Apply active trouble congestion weights on top
    for (let j = 0; j < this.troubles.length; j++) {
      const t = this.troubles[j]!;
      this.edgeWeights[t.edgeIndex] = Math.max(
        this.edgeWeights[t.edgeIndex] ?? 1.0,
        t.congestionMultiplier,
      );
    }

    for (let i = 0; i < this.occupiedCount; i++) {
      const { ids, count } = this.occupied[i]!;
      for (let j = 0; j < count; j++)
        this.npcs[ids[j]!]!.leaderId = j + 1 < count ? ids[j + 1]! : -1;
    }
  }

  private checkNearMiss(
    npc: NpcEntity,
    playerX: number,
    playerZ: number,
    playerFwdX: number,
    playerFwdZ: number,
    playerSpeedMs: number,
    tick: number,
    simTimeSec: number,
  ): void {
    if (playerSpeedMs < NEAR_MISS_MIN_SPEED_MS || npc.nearMissCooldownSec > 0) return;
    const dx = npc.worldX - playerX;
    const dz = npc.worldZ - playerZ;
    const distSq = dx * dx + dz * dz;
    if (distSq > 36) return;

    const along = Math.abs(dx * playerFwdX + dz * playerFwdZ);
    const rightX = -playerFwdZ;
    const rightZ = playerFwdX;
    const lat = Math.abs(dx * rightX + dz * rightZ);
    const minAlong = npc.lengthM * 0.5 + 2.1;
    const edgeGap = lat - (npc.widthM * 0.5 + 0.92);

    if (along < minAlong && edgeGap > 0.05 && edgeGap < NEAR_MISS_CLEARANCE_M) {
      npc.nearMissCooldownSec = NEAR_MISS_COOLDOWN_SEC;
      this.eventBus.emitNearMiss(tick, simTimeSec, edgeGap, playerSpeedMs, npc.id);
    }
  }

  private refreshCounts(): void {
    let active = 0;
    let math = 0;
    let kin = 0;
    let dyn = 0;
    for (let i = 0; i < this.npcs.length; i += 1) {
      const npc = this.npcs[i]!;
      if (!npc.active) continue;
      active += 1;
      if (npc.physicsMode === 'math') math += 1;
      else if (npc.physicsMode === 'kinematic') kin += 1;
      else dyn += 1;
    }
    this.activeNpcCount = active;
    this.mathCount = math;
    this.kinematicCount = kin;
    this.dynamicCount = dyn;
  }
}
