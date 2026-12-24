import type { DistrictTag } from './road-graph';
import type { UpgradeLoadout } from './upgrades';
import type { SurfaceTag, VehicleId, Vec3 } from './types';

export const MAX_NPC_SLOTS = 48;
export const CURB_STOP_MAX_SPEED_KMH = 30;

export type SceneId = 'whitebox' | 'mini_city' | 'philly';
export type SaveIssue = 'changed' | 'unavailable' | null;

export type TimeOfDay = 'morning_rush' | 'midday' | 'evening_rush' | 'late_night';

export type PassengerTier = 'standard_vip' | 'late' | 'thrill';

export type CurbStopStyle = 'Smooth' | 'Skid' | 'Stylish';

export type CurbStopPhase = 'idle' | 'aligning' | 'waiting';

export type DispatchPhase =
  'idle' | 'offered' | 'to_pickup' | 'pickup_stop' | 'to_dropoff' | 'dropoff_stop' | 'settled';

export type NpcArchetype = 'commuter' | 'heavy' | 'double_parked' | 'lane_changer' | 'hesitant';

export type NpcBlinker = 'none' | 'left' | 'right' | 'hazard';

export type NpcPhysicsMode = 'math' | 'kinematic' | 'dynamic';

export type TroubleKind = 'accident' | 'construction' | 'congestion';

export type TurnManeuver = 'straight' | 'left' | 'right' | 'uturn' | 'arrive';

export interface ActiveTrouble {
  readonly id: string;
  readonly kind: TroubleKind;
  readonly edgeIndex: number;
  readonly edgeId: string;
  readonly blockedLaneIndex: number;
  readonly sAlongEdge: number;
  readonly worldPos: Vec3;
  readonly yawRad: number;
  readonly congestionMultiplier: number;
  readonly remainingSec: number;
  readonly maxDurationSec: number;
}

export interface NavGuideWaypoint {
  readonly x: number;
  readonly z: number;
  readonly yawRad: number;
  readonly brakingHint: boolean;
}

export interface NavSnapshot {
  readonly hasRoute: boolean;
  readonly targetAnchorId: string | null;
  readonly targetPos: Vec3 | null;
  readonly currentEdgeIndex: number;
  readonly currentEdgeId: string;
  readonly currentStreetName: string;
  readonly routeEdgeIndices: readonly number[];
  readonly routeEdgeIds: readonly string[];
  readonly distanceRemainingM: number;
  readonly nextTurn: TurnManeuver;
  readonly nextTurnDistanceM: number;
  readonly nextStreetName: string;
  readonly brakingHint: boolean;
  readonly rerouteCount: number;
  readonly uturnRerouteCount: number;
  readonly lastRerouteTick: number;
  readonly lastRerouteReason: string | null;
  readonly guidePoints: readonly NavGuideWaypoint[];
  readonly offRouteDistanceM: number;
}

export interface CallOffer {
  readonly callId: number;
  readonly tier: PassengerTier;
  readonly passengerName: string;
  readonly pickupAnchorId: string;
  readonly pickupName: string;
  readonly dropoffAnchorId: string;
  readonly dropoffName: string;
  readonly routeDistanceM: number;
  readonly estimatedEtaSec: number;
  readonly baseFare: number;
  readonly surgeMultiplier: number;
  readonly offerExpiresInSec: number;
}

export interface SettlementReport {
  readonly callId: number;
  readonly tier: PassengerTier;
  readonly passengerName: string;
  readonly arrivedInTime: boolean;
  readonly durationSec: number;
  readonly etaSec: number;
  readonly pickupStyle: CurbStopStyle;
  readonly dropoffStyle: CurbStopStyle;
  readonly satisfaction: number; // 0..100
  readonly stars: number; // 1..5
  readonly baseFare: number;
  readonly tipBonus: number;
  readonly timeBonus: number;
  readonly thrillBonus: number;
  readonly detourBonus: number;
  readonly nearMissBonus: number;
  readonly repairDeduction: number;
  readonly minimumFareTopUp: number;
  readonly totalPayout: number;
  readonly collisionsDuringRide: number;
  readonly exemptCollisionsDuringRide: number;
  readonly nearMisses: number;
  readonly peakCombo: number;
  readonly driftSeconds: number;
  readonly smartDetourAwarded: boolean;
  readonly vehiclePrestigeBonus?: number;
  readonly potholesHitDuringRide?: number;
  readonly dialogue: string;
}

export interface CurbStopSnapshot {
  readonly phase: CurbStopPhase;
  readonly purpose: 'pickup' | 'dropoff' | null;
  readonly anchorId: string | null;
  readonly elapsedSec: number;
  readonly alignDurationSec: number;
  readonly waitDurationSec: number;
  readonly totalDurationSec: number;
  readonly style: CurbStopStyle | null;
  readonly hazardLightsOn: boolean;
  readonly collisionExempt: boolean;
  readonly canCancelWithThrottle: boolean;
  readonly dialogue: string | null;
}

export interface DispatchSnapshot {
  readonly phase: DispatchPhase;
  readonly wallet: number;
  readonly completedCalls: number;
  readonly completedByTier: Readonly<Record<PassengerTier, number>>;
  readonly avgStars: number;
  readonly offer: CallOffer | null;
  readonly activeTier: PassengerTier | null;
  readonly passengerName: string | null;
  readonly activePickupAnchorId: string | null;
  readonly activeDropoffAnchorId: string | null;
  readonly etaRemainingSec: number;
  readonly rideElapsedSec: number;
  readonly satisfaction: number; // 0..100
  readonly riskCombo: number;
  readonly riskMultiplier: number;
  readonly driftSeconds: number;
  readonly nearMisses: number;
  readonly collisionsDuringRide: number;
  readonly exemptCollisionsDuringRide: number;
  readonly dialogue: string | null;
  readonly smartDetourPending: boolean;
  readonly smartDetourAwarded: boolean;
  readonly curbStop: CurbStopSnapshot;
  readonly lastSettlement: SettlementReport | null;
}

export interface TrafficSummarySnapshot {
  readonly activeNpcCount: number;
  readonly mathModeCount: number;
  readonly kinematicModeCount: number;
  readonly dynamicModeCount: number;
  readonly deadlockResolvedCount: number;
  readonly laneChangesStarted: number;
  readonly activeTroubles: readonly ActiveTrouble[];
  readonly timeOfDay: TimeOfDay;
}

/** Packed render buffer updated in place per tick (zero allocation in render loop). */
export interface NpcRenderBuffer {
  /** Circuit opponents have individual engines. Zero for a pure EV. */
  readonly firingHz?: Float32Array;
  readonly capacity: number;
  count: number;
  readonly id: Uint16Array;
  readonly speedMs: Float32Array;
  readonly posX: Float32Array;
  readonly posY: Float32Array;
  readonly posZ: Float32Array;
  readonly yawRad: Float32Array;
  readonly rollOffsetRad: Float32Array;
  readonly lengthM: Float32Array;
  readonly widthM: Float32Array;
  readonly heightM: Float32Array;
  readonly archetypeCode: Uint8Array; // 0 commuter, 1 heavy, 2 double_parked, 3 lane_changer, 4 hesitant
  readonly blinkerCode: Uint8Array; // 0 none, 1 left, 2 right, 3 hazard
  readonly brakeOn: Uint8Array;
  readonly colorHex: Uint32Array;
}

export interface NpcProxyTransform {
  id: number;
  active: boolean;
  mode: NpcPhysicsMode;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  halfWidthM: number;
  halfHeightM: number;
  halfLengthM: number;
}

export interface CurbZoneVisual {
  /** 0 at pickup approach, 1 when aligned and the door opens. */
  readonly boarding?: number;
  readonly active: boolean;
  readonly purpose: 'pickup' | 'dropoff' | null;
  readonly x: number;
  readonly z: number;
  readonly yawRad: number;
  readonly widthM: number;
  readonly lengthM: number;
}

export interface Phase2HudSnapshot {
  readonly sceneId: SceneId;
  readonly nav3dEnabled: boolean;
  readonly hazardLightsOn: boolean;
  readonly autoStopActive: boolean;
  readonly autoStopPhase: CurbStopPhase;
  readonly autoStopStyle: CurbStopStyle | null;
  readonly autoStopCanCancel: boolean;
  readonly dialogue: string | null;
  readonly district: DistrictTag | null;
  readonly timeOfDay: TimeOfDay;
  readonly clockLabel: string;
  readonly autoCycleTime: boolean;
  readonly chunkLabel: string;
  readonly activeChunkCount: number;
  readonly totalChunkCount: number;
  readonly potholesHit: number;
  readonly progression?: {
    readonly saveIssue: SaveIssue;
    readonly wallet: number;
    readonly ownedVehicleIds: readonly VehicleId[];
    readonly activeVehicleId: VehicleId;
    readonly upgradesByVehicle: Readonly<Record<VehicleId, UpgradeLoadout>>;
    readonly nextUnlockId: VehicleId | null;
    readonly nextUnlockRemaining: number;
    readonly rideHarshnessMult: number;
    readonly wetRailGripMult: number;
  };
  readonly nav: {
    readonly hasRoute: boolean;
    readonly currentStreetName: string;
    readonly nextTurn: TurnManeuver;
    readonly nextTurnDistanceM: number;
    readonly nextStreetName: string;
    readonly distanceRemainingM: number;
    readonly brakingHint: boolean;
    readonly rerouteFlash: boolean;
    readonly troubleAheadKind: TroubleKind | null;
  };
  readonly dispatch: {
    readonly phase: DispatchPhase;
    readonly wallet: number;
    readonly completedCalls: number;
    readonly avgStars: number;
    readonly activeTier: PassengerTier | null;
    readonly destination: string;
    readonly passengerName: string | null;
    readonly etaRemainingSec: number;
    readonly satisfaction: number;
    readonly riskCombo: number;
    readonly riskMultiplier: number;
    readonly offer: CallOffer | null;
    readonly lastSettlement: SettlementReport | null;
    readonly smartDetourAwarded: boolean;
  };
  readonly trafficCount: number;
  readonly troubleCount: number;
}

export interface MinimapNpcDot {
  x: number;
  z: number;
  isHeavy: boolean;
  isHazard: boolean;
}

export interface CitySimEvents {
  readonly tick: number;
  readonly simTimeSec: number;
  readonly surface: SurfaceTag;
}

export type Phase2SimEvent =
  | {
      readonly type: 'nav_reroute';
      tick: number;
      simTimeSec: number;
      reason: 'off_route' | 'trouble' | 'target_changed';
      avoidedUturn: boolean;
      newRouteLengthM: number;
    }
  | {
      readonly type: 'nav_turn_cue';
      tick: number;
      simTimeSec: number;
      maneuver: TurnManeuver;
      distanceM: number;
      streetName: string;
    }
  | {
      readonly type: 'curb_stop';
      tick: number;
      simTimeSec: number;
      phase: 'start' | 'waiting' | 'complete' | 'cancelled';
      purpose: 'pickup' | 'dropoff';
      style: CurbStopStyle;
      anchorId: string;
      hazardLightsOn: boolean;
    }
  | {
      readonly type: 'call_update';
      tick: number;
      simTimeSec: number;
      phase: DispatchPhase;
      callId: number;
      tier: PassengerTier;
    }
  | {
      readonly type: 'settlement';
      tick: number;
      simTimeSec: number;
      report: SettlementReport;
    }
  | {
      readonly type: 'trouble_spawned';
      tick: number;
      simTimeSec: number;
      troubleId: string;
      kind: TroubleKind;
      edgeId: string;
    }
  | {
      readonly type: 'traffic_deadlock_resolved';
      tick: number;
      simTimeSec: number;
      npcId: number;
      method: 'yield_override' | 'despawn';
      waitSec: number;
    }
  | {
      readonly type: 'near_miss';
      tick: number;
      simTimeSec: number;
      clearanceM: number;
      speedMs: number;
      npcId: number;
    }
  | {
      readonly type: 'collision_exempt';
      tick: number;
      simTimeSec: number;
      impulseNs: number;
      reason: 'auto_stop';
    }
  | {
      readonly type: 'pothole_hit';
      tick: number;
      simTimeSec: number;
      potholeId: string;
      severity: number;
      worldPos: Vec3;
    }
  | {
      readonly type: 'chunk_transition';
      tick: number;
      simTimeSec: number;
      cx: number;
      cz: number;
      activeChunkCount: number;
      activeStaticColliders: number;
    }
  | {
      readonly type: 'time_of_day_change';
      tick: number;
      simTimeSec: number;
      previous: TimeOfDay;
      current: TimeOfDay;
    };

export const NPC_ARCHETYPE_CODES: Readonly<Record<NpcArchetype, number>> = {
  commuter: 0,
  heavy: 1,
  double_parked: 2,
  lane_changer: 3,
  hesitant: 4,
};

export const NPC_BLINKER_CODES: Readonly<Record<NpcBlinker, number>> = {
  none: 0,
  left: 1,
  right: 2,
  hazard: 3,
};

export function createNpcRenderBuffer(capacity: number): NpcRenderBuffer {
  return {
    capacity,
    count: 0,
    id: new Uint16Array(capacity),
    speedMs: new Float32Array(capacity),
    posX: new Float32Array(capacity),
    posY: new Float32Array(capacity),
    posZ: new Float32Array(capacity),
    yawRad: new Float32Array(capacity),
    rollOffsetRad: new Float32Array(capacity),
    lengthM: new Float32Array(capacity),
    widthM: new Float32Array(capacity),
    heightM: new Float32Array(capacity),
    archetypeCode: new Uint8Array(capacity),
    blinkerCode: new Uint8Array(capacity),
    brakeOn: new Uint8Array(capacity),
    colorHex: new Uint32Array(capacity),
  };
}
