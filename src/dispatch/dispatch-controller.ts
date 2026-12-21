import { isRollingSpeed } from '../shared/tire-feedback';
import type { SimEventBus } from '../shared/events';
import { clamp, type SeededRng } from '../shared/math';
import type {
  CallOffer,
  CurbStopPhase,
  CurbStopSnapshot,
  CurbStopStyle,
  CurbZoneVisual,
  DispatchPhase,
  DispatchSnapshot,
  PassengerTier,
  SettlementReport,
} from '../shared/phase2-types';
import type { CurbAnchor, DistrictTag, RoadGraph } from '../shared/road-graph';
import { DRIVING_MODES, type DrivingMode } from '../shared/presets';
import { FIXED_DT, type SurfaceTag } from '../shared/types';
import type { ComfortTradeoffMetrics } from '../shared/upgrades';
import { TIME_STAGE_META } from '../shared/time-cycle';
import type { TimeOfDay } from '../shared/phase2-types';
import {
  CURB_STOP_ALIGN_SEC,
  CURB_STOP_THROTTLE_CANCEL_THRESHOLD,
  CURB_STOP_TOTAL_SEC,
  CURB_STOP_WAIT_SEC,
  classifyCurbStopStyle,
  easeAlignT,
  isInsideCurbZone,
  lerpAngleShortest,
} from './curb-stop';
import { computeSettlementReport } from './scoring';
import { PASSENGER_TIER_ORDER, PASSENGER_TIERS } from './tiers';

export interface CurbKinematicCommand {
  active: boolean;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  justStarted: boolean;
  justEnded: boolean;
  cancelledByThrottle: boolean;
}

type RouteEstimator = (
  from: string,
  to: string,
) => number | { distance: number; weight: number } | null;

export interface DispatchStepInput {
  readonly dt: number;
  readonly tick: number;
  readonly simTimeSec: number;
  readonly rng: SeededRng;
  readonly carX: number;
  readonly carY: number;
  readonly carZ: number;
  readonly carYawRad: number;
  readonly carFwdX: number;
  readonly carFwdZ: number;
  readonly speedMs: number;
  readonly speedKmh: number;
  readonly slipAngleDeg: number;
  readonly longG: number;
  readonly latG: number;
  readonly maxGripUtilization: number;
  readonly throttle: number;
  readonly brake: number;
  readonly handbrake: number;
  readonly drivingMode: DrivingMode;
  readonly surface?: SurfaceTag;
  readonly timeOfDay?: TimeOfDay;
  readonly currentEdgeIndex: number;
  readonly routeEstimator: RouteEstimator;
}

interface MutableCallOffer extends CallOffer {
  offerExpiresInSec: number;
}

export interface DispatchCallbacks {
  onTargetAnchorChanged(anchorId: string | null): void;
}

/**
 * Pure rideshare call loop, passenger evaluation, and automated curb-stop controller.
 * Manages discriminated dispatch phases with zero DOM/Three.js/Physics imports.
 */
export class DispatchController {
  private readonly graph: RoadGraph;
  private readonly eventBus: SimEventBus;
  private readonly readDrivingMode: () => DrivingMode;
  private phase: DispatchPhase = 'idle';
  private wallet = 0;
  private completedCalls = 0;
  private totalStarsSum = 0;
  private readonly completedByTier: Record<PassengerTier, number> = {
    standard_vip: 0,
    late: 0,
    thrill: 0,
  };
  private nextCallId = 1;
  private offer: MutableCallOffer | null = null;
  private activePickup: CurbAnchor | null = null;
  private activeDropoff: CurbAnchor | null = null;
  private activeTier: PassengerTier | null = null;
  private activeCallId = 0;
  private activePassengerName: string | null = null;
  private activeBaseFare = 0;
  private activeSurge = 1.0;
  private activeEtaSec = 0;
  // Fixed steps add exactly one tick. Adding 1/120 seconds repeatedly can turn
  // an exact ETA into either a late arrival or an undeserved detour bonus.
  private rideTicks = 0;
  private satisfaction = 100;
  private riskCombo = 0;
  private peakCombo = 0;
  private driftTicks = 0;
  private comboDriftTicks = 0;
  private peakSpeedMs = 0;
  private nearMisses = 0;
  private collisionsDuringRide = 0;
  private exemptCollisionsDuringRide = 0;
  private totalCollisionImpulseNs = 0;
  private potholesHitDuringRide = 0;
  private rideHarshnessMult = 1.0;
  private launchSharpnessMult = 1.0;
  private brakingHarshnessMult = 1.0;
  private vehiclePrestigeMultiplier = 1.0;
  private pickupStyle: CurbStopStyle = 'Smooth';
  private dropoffStyle: CurbStopStyle = 'Smooth';
  private dialogue: string | null = null;
  private lastSettlement: SettlementReport | null = null;
  private settledBannerTimerSec = 0;
  private idleOfferCooldownSec = 1.2;

  // Smart detour tracking
  private smartDetourPending = false;
  private smartDetourAwarded = false;
  private detourTroubleEdgeSet = new Set<number>();

  // Curb stop state
  private curbPhase: CurbStopPhase = 'idle';
  private curbPurpose: 'pickup' | 'dropoff' | null = null;
  private curbAnchor: CurbAnchor | null = null;
  private curbElapsedSec = 0;
  private curbStyle: CurbStopStyle | null = null;
  private curbStartX = 0;
  private curbStartY = 0;
  private curbStartZ = 0;
  private curbStartYaw = 0;
  private curbApproachSlope = 0;
  private curbWaitEmitted = false;
  private hazardLightsOn = false;

  // Approach history trackers (rolling peak decay over ~1.5s)
  private brakeHoldSec = 0;
  private recentPeakSlipDeg = 0;
  private recentMinLongG = 0;
  private recentMaxGripUtil = 0;
  private recentHandbrakeTimerSec = 0;
  private comfortPenaltyCooldownSec = 0;
  private hazardReleaseCooldownSec = 0;

  readonly kinematicCmd: CurbKinematicCommand = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    yawRad: 0,
    justStarted: false,
    justEnded: false,
    cancelledByThrottle: false,
  };

  constructor(
    graph: RoadGraph,
    eventBus: SimEventBus,
    readDrivingMode: () => DrivingMode,
    private readonly examination = false,
  ) {
    this.graph = graph;
    this.eventBus = eventBus;
    this.readDrivingMode = readDrivingMode;
  }

  reset(): void {
    this.phase = 'idle';
    this.wallet = 0;
    this.completedCalls = 0;
    this.totalStarsSum = 0;
    this.completedByTier.standard_vip = 0;
    this.completedByTier.late = 0;
    this.completedByTier.thrill = 0;
    this.nextCallId = 1;
    this.offer = null;
    this.activePickup = null;
    this.activeDropoff = null;
    this.activeTier = null;
    this.activeCallId = 0;
    this.activePassengerName = null;
    this.activeBaseFare = 0;
    this.activeSurge = 1.0;
    this.activeEtaSec = 0;
    this.rideTicks = 0;
    this.satisfaction = 100;
    this.riskCombo = 0;
    this.peakCombo = 0;
    this.driftTicks = 0;
    this.comboDriftTicks = 0;
    this.peakSpeedMs = 0;
    this.nearMisses = 0;
    this.collisionsDuringRide = 0;
    this.exemptCollisionsDuringRide = 0;
    this.totalCollisionImpulseNs = 0;
    this.potholesHitDuringRide = 0;
    this.pickupStyle = 'Smooth';
    this.dropoffStyle = 'Smooth';
    this.dialogue = null;
    this.lastSettlement = null;
    this.settledBannerTimerSec = 0;
    this.idleOfferCooldownSec = 1.2;
    this.smartDetourPending = false;
    this.smartDetourAwarded = false;
    this.detourTroubleEdgeSet.clear();
    this.resetCurbStop();
    this.brakeHoldSec = 0;
    this.recentPeakSlipDeg = 0;
    this.recentMinLongG = 0;
    this.recentMaxGripUtil = 0;
    this.recentHandbrakeTimerSec = 0;
    this.comfortPenaltyCooldownSec = 0;
    this.hazardReleaseCooldownSec = 0;
    this.hazardLightsOn = false;
  }

  isAutoStopping(): boolean {
    return this.curbPhase !== 'idle';
  }

  isHazardLightsOn(): boolean {
    return this.hazardLightsOn;
  }

  /** Updates active vehicle comfort tradeoffs & prestige multiplier (Performance vs Comfort). */
  setComfortProfile(metrics: Readonly<ComfortTradeoffMetrics>, prestigeMultiplier: number): void {
    this.rideHarshnessMult = metrics.rideHarshnessMult;
    this.launchSharpnessMult = metrics.launchSharpnessMult;
    this.brakingHarshnessMult = metrics.brakingHarshnessMult;
    this.vehiclePrestigeMultiplier = prestigeMultiplier;
  }

  setWallet(amount: number): void {
    this.wallet = Math.max(0, Math.round(amount));
  }

  /** Applies pothole jolt comfort penalty scaled sharply by suspension stiffness upgrades. */
  notifyPotholeHit(severity: number): void {
    if (this.phase !== 'to_dropoff' || this.activeTier === null) return;
    this.potholesHitDuringRide += 1;
    const basePenalty =
      this.activeTier === 'standard_vip' ? 7.5 : this.activeTier === 'late' ? 3.0 : 1.5;
    const deduction = basePenalty * severity * this.rideHarshnessMult;
    this.satisfaction = clamp(this.satisfaction - deduction, 5, 100);
  }

  getPhase(): DispatchPhase {
    return this.phase;
  }

  getActivePickupAnchor(): Readonly<CurbAnchor> | null {
    return this.activePickup;
  }

  getActiveDropoffAnchor(): Readonly<CurbAnchor> | null {
    return this.activeDropoff;
  }

  /** Marks active ride as having a trouble spawned on route so taking a parallel street pays bonus. */
  notifyTroubleOnRoute(edgeIndex: number): void {
    if (this.phase === 'to_dropoff') {
      this.smartDetourPending = true;
      this.detourTroubleEdgeSet.add(edgeIndex);
    }
  }

  notifyCollision(impulseNs: number, tick: number, simTimeSec: number): boolean {
    if (this.curbPhase !== 'idle') {
      // SSOT: rear-end collisions during automated curb stop are exempt from penalty!
      if (this.phase === 'to_dropoff' || this.phase === 'dropoff_stop') {
        this.exemptCollisionsDuringRide += 1;
      }
      this.eventBus.emitCollisionExempt(tick, simTimeSec, impulseNs);
      return true;
    }

    if (this.phase === 'to_dropoff' && this.activeTier !== null) {
      const spec = PASSENGER_TIERS[this.activeTier];
      this.collisionsDuringRide += 1;
      this.totalCollisionImpulseNs += impulseNs;
      const scale = clamp(impulseNs / 4000, 0.4, 1.8);
      this.satisfaction = clamp(this.satisfaction - spec.collisionPenalty * scale, 5, 100);
      this.riskCombo = 0;
      this.comboDriftTicks = 0;
    }
    return false;
  }

  notifyNearMiss(): void {
    if (this.phase !== 'to_dropoff' || this.activeTier === null) return;
    this.nearMisses += 1;
    if (this.activeTier === 'late' || this.activeTier === 'thrill') {
      this.riskCombo += 1;
      this.peakCombo = Math.max(this.peakCombo, this.riskCombo);
    }
  }

  spawnCall(
    rng: SeededRng,
    options: {
      tier?: PassengerTier | undefined;
      pickupAnchorId?: string | undefined;
      dropoffAnchorId?: string | undefined;
      districtFilter?: DistrictTag | undefined;
      timeOfDay?: TimeOfDay | undefined;
      autoAccept?: boolean | undefined;
    },
    tick: number,
    simTimeSec: number,
    routeEstimator: RouteEstimator,
    callbacks: DispatchCallbacks,
  ): CallOffer | null {
    if (this.curbPhase !== 'idle' || this.phase === 'to_pickup' || this.phase === 'to_dropoff')
      return null;
    const anchors =
      options.districtFilter !== undefined
        ? this.graph.curbAnchors.filter((a) => a.district === options.districtFilter)
        : this.graph.curbAnchors;
    const allAnchors = this.graph.curbAnchors;
    if (allAnchors.length < 2 || anchors.length === 0) return null;

    let tier: PassengerTier;
    if (options.tier !== undefined) {
      tier = options.tier;
    } else if (options.timeOfDay !== undefined) {
      const stage = TIME_STAGE_META[options.timeOfDay];
      const r = rng.next();
      if (r < stage.thrillCallWeight) tier = 'thrill';
      else if (r < stage.thrillCallWeight + stage.lateCallWeight) tier = 'late';
      else tier = 'standard_vip';
    } else {
      tier =
        PASSENGER_TIER_ORDER[Math.floor(rng.next() * PASSENGER_TIER_ORDER.length)] ??
        'standard_vip';
    }

    let pickup =
      options.pickupAnchorId !== undefined
        ? (this.graph.anchorById.get(options.pickupAnchorId) ?? null)
        : null;
    let dropoff =
      options.dropoffAnchorId !== undefined
        ? (this.graph.anchorById.get(options.dropoffAnchorId) ?? null)
        : null;

    // An explicit anchor is a constraint. Never silently replace it with a random destination.
    if (
      (options.pickupAnchorId !== undefined && !pickup) ||
      (options.dropoffAnchorId !== undefined && !dropoff) ||
      (pickup && pickup.id === dropoff?.id)
    )
      return null;

    let routeDistM = 0;
    if (!pickup || !dropoff) {
      const fixedPickup = pickup,
        fixedDropoff = dropoff;
      let weightSum = 0,
        valid = 0;
      // Weighted reservoir sampling keeps one candidate. The first offer keeps
      // the original seeded draw and explicit requests never enter this lottery.
      const destinations = fixedDropoff ? 1 : allAnchors.length;
      const pairs = (fixedPickup ? 1 : anchors.length) * destinations;
      for (let attempt = 0; attempt < 32 + pairs && valid < 5; attempt += 1) {
        // On sparse graphs, exhaust the permitted pairs only if every
        // random draw failed. Stop at the first feasible route.
        const fallback = attempt - 32;
        if (fallback >= 0 && valid) break;
        const pCand =
          fixedPickup ??
          anchors[
            fallback < 0
              ? Math.floor(rng.next() * anchors.length)
              : Math.floor(fallback / destinations)
          ]!;
        const dCand =
          fixedDropoff ??
          allAnchors[
            fallback < 0 ? Math.floor(rng.next() * destinations) : fallback % destinations
          ]!;
        if (pCand.id === dCand.id) continue;
        const estimate = routeEstimator(pCand.id, dCand.id);
        if (estimate === null) continue;
        const metres = typeof estimate === 'number' ? estimate : estimate.distance;
        if (!Number.isFinite(metres) || metres < 110) continue;
        const weight = typeof estimate === 'number' ? 1 : estimate.weight;
        weightSum += weight;
        if (valid === 0 || rng.next() * weightSum < weight) {
          pickup = pCand;
          dropoff = dCand;
          routeDistM = metres;
        }
        valid++;
        if (typeof estimate === 'number') break;
      }
    } else {
      const estimate = routeEstimator(pickup.id, dropoff.id);
      routeDistM = typeof estimate === 'number' ? estimate : (estimate?.distance ?? 0);
    }

    if (!pickup || !dropoff || !Number.isFinite(routeDistM) || routeDistM <= 0) return null;

    const spec = PASSENGER_TIERS[tier];
    const isExpressHotspot = pickup.district === 'highway' || dropoff.district === 'highway';
    const surgeBase = tier === 'thrill' ? 1.25 : tier === 'late' ? 1.15 : 1.0;
    const surge = Number((surgeBase + (isExpressHotspot ? 0.15 : 0)).toFixed(2));
    const baseFare = Math.max(
      spec.minBaseFare,
      Math.round((routeDistM / 100) * spec.baseFarePer100m),
    );
    const etaSec = Math.round(routeDistM / spec.avgSpeedMsForEta + spec.etaBufferSec);
    const name = spec.passengerNames[Math.floor(rng.next() * spec.passengerNames.length)] ?? 'Alex';

    const offer: MutableCallOffer = {
      callId: this.nextCallId++,
      tier,
      passengerName: name,
      pickupAnchorId: pickup.id,
      pickupName: pickup.name,
      dropoffAnchorId: dropoff.id,
      dropoffName: dropoff.name,
      routeDistanceM: Math.round(routeDistM),
      estimatedEtaSec: etaSec,
      baseFare,
      surgeMultiplier: surge,
      offerExpiresInSec: 25,
    };

    this.offer = offer;
    this.activePickup = pickup;
    this.activeDropoff = dropoff;
    this.phase = 'offered';
    this.settledBannerTimerSec = 0;
    this.eventBus.emitCallUpdate(tick, simTimeSec, 'offered', offer.callId, offer.tier);

    if (options.autoAccept) {
      this.acceptOffer(tick, simTimeSec, callbacks);
    }
    return offer;
  }

  acceptOffer(tick: number, simTimeSec: number, callbacks: DispatchCallbacks): boolean {
    if (this.phase !== 'offered' || !this.offer || !this.activePickup || !this.activeDropoff) {
      return false;
    }
    this.activeCallId = this.offer.callId;
    this.activeTier = this.offer.tier;
    this.activePassengerName = this.offer.passengerName;
    this.activeBaseFare = this.offer.baseFare;
    this.activeSurge = this.offer.surgeMultiplier;
    this.activeEtaSec = this.offer.estimatedEtaSec;
    this.offer = null;

    this.phase = 'to_pickup';
    this.rideTicks = 0;
    this.satisfaction = 100;
    this.riskCombo = 0;
    this.peakCombo = 0;
    this.driftTicks = 0;
    this.comboDriftTicks = 0;
    this.peakSpeedMs = 0;
    this.nearMisses = 0;
    this.collisionsDuringRide = 0;
    this.exemptCollisionsDuringRide = 0;
    this.totalCollisionImpulseNs = 0;
    this.potholesHitDuringRide = 0;
    this.pickupStyle = 'Smooth';
    this.dropoffStyle = 'Smooth';
    this.dialogue = null;
    this.smartDetourPending = false;
    this.smartDetourAwarded = false;
    this.detourTroubleEdgeSet.clear();

    callbacks.onTargetAnchorChanged(this.activePickup.id);
    this.eventBus.emitCallUpdate(tick, simTimeSec, 'to_pickup', this.activeCallId, this.activeTier);
    return true;
  }

  resumeExamRide(callbacks: DispatchCallbacks): void {
    if (!this.examination || this.phase !== 'to_pickup' || !this.activeDropoff)
      throw Error('Invalid exam checkpoint');
    this.phase = 'to_dropoff';
    callbacks.onTargetAnchorChanged(this.activeDropoff.id);
  }

  declineOffer(tick: number, simTimeSec: number, callbacks: DispatchCallbacks): void {
    if (this.phase !== 'offered' || !this.offer) return;
    const oldId = this.offer.callId;
    const oldTier = this.offer.tier;
    this.offer = null;
    this.activePickup = null;
    this.activeDropoff = null;
    this.phase = 'idle';
    this.idleOfferCooldownSec = 2.0;
    callbacks.onTargetAnchorChanged(null);
    this.eventBus.emitCallUpdate(tick, simTimeSec, 'idle', oldId, oldTier);
  }

  step(input: DispatchStepInput, callbacks: DispatchCallbacks): Readonly<CurbKinematicCommand> {
    this.kinematicCmd.justStarted = false;
    this.kinematicCmd.justEnded = false;
    this.kinematicCmd.cancelledByThrottle = false;

    // Update approach window telemetry for Smooth / Skid / Stylish classification
    if (input.brake > 0.25) {
      this.brakeHoldSec += input.dt;
    } else {
      this.brakeHoldSec = 0;
    }
    if (input.handbrake > 0.35) {
      this.recentHandbrakeTimerSec = 1.6;
    } else if (this.recentHandbrakeTimerSec > 0) {
      this.recentHandbrakeTimerSec = Math.max(0, this.recentHandbrakeTimerSec - input.dt);
    }

    const decay = Math.exp(-input.dt * 0.65);
    // Tight rolling turns can use all the grip and turn the nose across the
    // centre of mass trajectory. Keep real braking G and prior high-speed skids.
    const rolling = isRollingSpeed(input.speedMs);
    this.recentPeakSlipDeg = Math.max(
      rolling ? 0 : Math.abs(input.slipAngleDeg),
      this.recentPeakSlipDeg * decay,
    );
    this.recentMinLongG = Math.min(input.longG, this.recentMinLongG * decay);
    this.recentMaxGripUtil = Math.max(
      rolling ? 0 : input.maxGripUtilization,
      this.recentMaxGripUtil * decay,
    );

    if (this.comfortPenaltyCooldownSec > 0) {
      this.comfortPenaltyCooldownSec = Math.max(0, this.comfortPenaltyCooldownSec - input.dt);
    }

    if (this.hazardReleaseCooldownSec > 0 && this.curbPhase === 'idle') {
      this.hazardReleaseCooldownSec = Math.max(0, this.hazardReleaseCooldownSec - input.dt);
      if (this.hazardReleaseCooldownSec === 0) {
        this.hazardLightsOn = false;
      }
    }

    // Entering one blockage disqualifies that edge, not subsequent detours.
    if (this.smartDetourPending && this.detourTroubleEdgeSet.delete(input.currentEdgeIndex)) {
      this.smartDetourPending = this.detourTroubleEdgeSet.size > 0;
    }

    // Update active automated curb-stop sequence
    if (this.curbPhase !== 'idle' && this.curbAnchor && this.curbPurpose) {
      this.stepCurbStop(input, callbacks);
      return this.kinematicCmd;
    }

    // Advance dispatch phases outside curb stop
    switch (this.phase) {
      case 'idle':
        if (this.examination) break;
        this.idleOfferCooldownSec -= input.dt;
        if (this.idleOfferCooldownSec <= 0) {
          this.spawnCall(
            input.rng,
            { autoAccept: false, timeOfDay: input.timeOfDay },
            input.tick,
            input.simTimeSec,
            input.routeEstimator,
            callbacks,
          );
          this.idleOfferCooldownSec = 3.0;
        }
        break;

      case 'offered':
        if (this.examination) break;
        if (this.offer) {
          const nextExp = this.offer.offerExpiresInSec - input.dt;
          if (nextExp <= 0) {
            this.declineOffer(input.tick, input.simTimeSec, callbacks);
          } else {
            this.offer.offerExpiresInSec = nextExp;
          }
        }
        break;

      case 'to_pickup':
        if (this.activePickup) {
          const inside = isInsideCurbZone({
            anchor: this.activePickup,
            carX: input.carX,
            carZ: input.carZ,
            carFwdX: input.carFwdX,
            carFwdZ: input.carFwdZ,
            speedKmh: input.speedKmh,
            brakeActive: input.brake > 0.2,
            brakeHoldSec: this.brakeHoldSec,
          });
          if (inside) {
            this.startCurbStop(this.activePickup, 'pickup', input);
          }
        }
        break;

      case 'to_dropoff':
        this.rideTicks += input.dt / FIXED_DT;
        this.peakSpeedMs = Math.max(this.peakSpeedMs, input.speedMs);
        this.accumulateRideStyleMetrics(input);

        if (this.activeDropoff) {
          const inside = isInsideCurbZone({
            anchor: this.activeDropoff,
            carX: input.carX,
            carZ: input.carZ,
            carFwdX: input.carFwdX,
            carFwdZ: input.carFwdZ,
            speedKmh: input.speedKmh,
            brakeActive: input.brake > 0.2,
            brakeHoldSec: this.brakeHoldSec,
          });
          if (inside) {
            this.startCurbStop(this.activeDropoff, 'dropoff', input);
          }
        }
        break;

      case 'settled':
        this.settledBannerTimerSec -= input.dt;
        if (this.settledBannerTimerSec <= 0) {
          this.phase = 'idle';
          this.dialogue = null;
          this.idleOfferCooldownSec = 1.0;
        }
        break;

      case 'pickup_stop':
      case 'dropoff_stop':
        break;
    }

    return this.kinematicCmd;
  }

  private readonly inactiveZone: CurbZoneVisual = {
    active: false,
    purpose: null,
    x: 0,
    z: 0,
    yawRad: 0,
    widthM: 0,
    lengthM: 0,
  };
  private zoneAnchor: CurbAnchor | null = null;
  private zone: CurbZoneVisual & { boarding?: number } = this.inactiveZone;

  getCurbZoneVisual(): CurbZoneVisual {
    const pickup = this.phase === 'to_pickup' || this.phase === 'pickup_stop';
    const dropoff = this.phase === 'to_dropoff' || this.phase === 'dropoff_stop';
    const a = pickup ? this.activePickup : dropoff ? this.activeDropoff : null;
    if (!a) return this.inactiveZone;
    const purpose = pickup ? 'pickup' : 'dropoff';
    if (a !== this.zoneAnchor || purpose !== this.zone.purpose) {
      this.zoneAnchor = a;
      this.zone = {
        active: true,
        purpose,
        x: a.pos.x,
        z: a.pos.z,
        yawRad: a.yawRad,
        widthM: a.widthM,
        lengthM: a.lengthM,
      };
    }
    this.zone.boarding =
      this.phase === 'pickup_stop' ? Math.min(1, this.curbElapsedSec / CURB_STOP_ALIGN_SEC) : 0;
    return this.zone;
  }

  getSnapshot(): DispatchSnapshot {
    const curb: CurbStopSnapshot = {
      phase: this.curbPhase,
      purpose: this.curbPurpose,
      anchorId: this.curbAnchor?.id ?? null,
      elapsedSec: Number(this.curbElapsedSec.toFixed(2)),
      alignDurationSec: CURB_STOP_ALIGN_SEC,
      waitDurationSec: CURB_STOP_WAIT_SEC,
      totalDurationSec: CURB_STOP_TOTAL_SEC,
      style: this.curbStyle,
      hazardLightsOn: this.hazardLightsOn,
      collisionExempt: this.curbPhase !== 'idle',
      canCancelWithThrottle: this.curbPhase === 'waiting',
      dialogue: this.curbPhase !== 'idle' ? this.dialogue : null,
    };

    const rideElapsedSec = this.rideTicks * FIXED_DT;
    return {
      phase: this.phase,
      wallet: this.wallet,
      completedCalls: this.completedCalls,
      completedByTier: { ...this.completedByTier },
      avgStars:
        this.completedCalls > 0
          ? Number((this.totalStarsSum / this.completedCalls).toFixed(2))
          : 5.0,
      offer: this.offer ? { ...this.offer } : null,
      activeTier: this.activeTier,
      passengerName: this.activePassengerName,
      activePickupAnchorId: this.activePickup?.id ?? null,
      activeDropoffAnchorId: this.activeDropoff?.id ?? null,
      etaRemainingSec:
        this.phase === 'to_dropoff' || this.phase === 'dropoff_stop'
          ? Math.max(0, this.activeEtaSec - rideElapsedSec)
          : this.activeEtaSec,
      rideElapsedSec,
      satisfaction: Math.round(this.satisfaction),
      riskCombo: this.riskCombo,
      riskMultiplier: Number(this.computeCurrentRiskMultiplier(this.readDrivingMode()).toFixed(2)),
      driftSeconds: Number((this.driftTicks * FIXED_DT).toFixed(2)),
      nearMisses: this.nearMisses,
      collisionsDuringRide: this.collisionsDuringRide,
      exemptCollisionsDuringRide: this.exemptCollisionsDuringRide,
      dialogue: this.dialogue,
      smartDetourPending: this.smartDetourPending,
      smartDetourAwarded: this.smartDetourAwarded,
      curbStop: curb,
      lastSettlement: this.lastSettlement ? { ...this.lastSettlement } : null,
    };
  }

  private startCurbStop(
    anchor: CurbAnchor,
    purpose: 'pickup' | 'dropoff',
    input: DispatchStepInput,
  ): void {
    const style = classifyCurbStopStyle({
      recentPeakSlipDeg: this.recentPeakSlipDeg,
      recentHandbrakeUsed: this.recentHandbrakeTimerSec > 0,
      recentMinLongG: this.recentMinLongG,
      recentMaxGripUtil: this.recentMaxGripUtil,
    });

    this.curbPhase = 'aligning';
    this.curbPurpose = purpose;
    this.curbAnchor = anchor;
    this.curbElapsedSec = 0;
    this.curbStyle = style;
    this.curbStartX = input.carX;
    this.curbStartY = input.carY;
    this.curbStartZ = input.carZ;
    this.curbStartYaw = input.carYawRad;
    // Match the component moving toward the curb, without snapping to three
    // times the average alignment speed or rotating a quarter-turn in one tick.
    const dx = anchor.pos.x - input.carX;
    const dz = anchor.pos.z - input.carZ;
    const along = dx * input.carFwdX + dz * input.carFwdZ;
    this.curbApproachSlope =
      (input.speedMs * along * CURB_STOP_ALIGN_SEC) / Math.max(0.01, dx * dx + dz * dz);
    this.curbWaitEmitted = false;
    this.hazardLightsOn = true;
    this.hazardReleaseCooldownSec = 0;
    this.phase = purpose === 'pickup' ? 'pickup_stop' : 'dropoff_stop';

    if (purpose === 'pickup') {
      this.pickupStyle = style;
      const spec = PASSENGER_TIERS[this.activeTier ?? 'standard_vip'];
      this.dialogue =
        spec.pickupLines[Math.floor(input.rng.next() * spec.pickupLines.length)] ??
        spec.pickupLines[0]!;
    } else {
      this.dropoffStyle = style;
      const spec = PASSENGER_TIERS[this.activeTier ?? 'standard_vip'];
      this.dialogue = spec.dropoffLines[style];
    }

    this.kinematicCmd.active = true;
    this.kinematicCmd.justStarted = true;
    this.kinematicCmd.x = input.carX;
    this.kinematicCmd.y = input.carY;
    this.kinematicCmd.z = input.carZ;
    this.kinematicCmd.yawRad = input.carYawRad;

    this.eventBus.emitCurbStop(
      input.tick,
      input.simTimeSec,
      'start',
      purpose,
      style,
      anchor.id,
      true,
    );
    this.eventBus.emitCallUpdate(
      input.tick,
      input.simTimeSec,
      this.phase,
      this.activeCallId,
      this.activeTier ?? 'standard_vip',
    );
  }

  private stepCurbStop(input: DispatchStepInput, callbacks: DispatchCallbacks): void {
    const anchor = this.curbAnchor!;
    const purpose = this.curbPurpose!;
    const style = this.curbStyle ?? 'Smooth';

    this.curbElapsedSec += input.dt;
    const progress = this.curbElapsedSec / CURB_STOP_ALIGN_SEC;
    const alignT = easeAlignT(progress, this.curbApproachSlope);
    this.kinematicCmd.active = true;
    this.kinematicCmd.x = this.curbStartX + (anchor.pos.x - this.curbStartX) * alignT;
    this.kinematicCmd.y = this.curbStartY;
    this.kinematicCmd.z = this.curbStartZ + (anchor.pos.z - this.curbStartZ) * alignT;
    this.kinematicCmd.yawRad = lerpAngleShortest(
      this.curbStartYaw,
      anchor.yawRad,
      easeAlignT(progress),
    );

    if (this.curbElapsedSec >= CURB_STOP_ALIGN_SEC && !this.curbWaitEmitted) {
      this.curbPhase = 'waiting';
      this.curbWaitEmitted = true;
      this.eventBus.emitCurbStop(
        input.tick,
        input.simTimeSec,
        'waiting',
        purpose,
        style,
        anchor.id,
        true,
      );
    }

    const canCancel =
      this.curbPhase === 'waiting' && input.throttle >= CURB_STOP_THROTTLE_CANCEL_THRESHOLD;
    const finished = this.curbElapsedSec >= CURB_STOP_TOTAL_SEC;

    if (canCancel || finished) {
      this.completeCurbStop(input, callbacks, canCancel);
    }
  }

  private completeCurbStop(
    input: DispatchStepInput,
    callbacks: DispatchCallbacks,
    cancelledByThrottle: boolean,
  ): void {
    const anchor = this.curbAnchor!;
    const purpose = this.curbPurpose!;
    const style = this.curbStyle ?? 'Smooth';

    this.kinematicCmd.active = false;
    this.kinematicCmd.justEnded = true;
    this.kinematicCmd.cancelledByThrottle = cancelledByThrottle;

    this.eventBus.emitCurbStop(
      input.tick,
      input.simTimeSec,
      cancelledByThrottle ? 'cancelled' : 'complete',
      purpose,
      style,
      anchor.id,
      false,
    );

    this.resetCurbStop();
    this.hazardReleaseCooldownSec = 0.25;
    this.recentPeakSlipDeg = 0;
    this.recentMinLongG = 0;
    this.recentMaxGripUtil = 0;
    this.recentHandbrakeTimerSec = 0;

    if (purpose === 'pickup' && this.activeDropoff) {
      this.phase = 'to_dropoff';
      this.rideTicks = 0;
      callbacks.onTargetAnchorChanged(this.activeDropoff.id);
      this.eventBus.emitCallUpdate(
        input.tick,
        input.simTimeSec,
        'to_dropoff',
        this.activeCallId,
        this.activeTier ?? 'standard_vip',
      );
    } else if (purpose === 'dropoff' && this.activeTier !== null) {
      if (this.examination) {
        this.phase = 'settled';
        this.activePickup = this.activeDropoff = null;
        callbacks.onTargetAnchorChanged(null);
        this.eventBus.emitCallUpdate(
          input.tick,
          input.simTimeSec,
          'settled',
          this.activeCallId,
          this.activeTier,
        );
        return;
      }
      // One reward per ride for bypassing at least one blockage and beating the quoted ETA.
      const durationSec = this.rideTicks * FIXED_DT;
      this.smartDetourAwarded = this.smartDetourPending && durationSec < this.activeEtaSec;
      this.smartDetourPending = false;

      const report = computeSettlementReport({
        callId: this.activeCallId,
        tier: this.activeTier,
        passengerName: this.activePassengerName ?? 'Passenger',
        baseFare: this.activeBaseFare,
        surgeMultiplier: this.activeSurge,
        etaSec: this.activeEtaSec,
        durationSec,
        pickupStyle: this.pickupStyle,
        dropoffStyle: this.dropoffStyle,
        satisfaction: this.satisfaction,
        collisionsDuringRide: this.collisionsDuringRide,
        exemptCollisionsDuringRide: this.exemptCollisionsDuringRide,
        totalCollisionImpulseNs: this.totalCollisionImpulseNs,
        nearMisses: this.nearMisses,
        peakCombo: this.peakCombo,
        riskMultiplier: this.computeCurrentRiskMultiplier(input.drivingMode),
        driftSeconds: this.driftTicks * FIXED_DT,
        peakSpeedMs: this.peakSpeedMs,
        smartDetourAwarded: this.smartDetourAwarded,
        vehiclePrestigeMultiplier: this.vehiclePrestigeMultiplier,
        potholesHitDuringRide: this.potholesHitDuringRide,
      });

      this.wallet += report.totalPayout;
      this.completedCalls += 1;
      this.completedByTier[this.activeTier] += 1;
      this.totalStarsSum += report.stars;
      this.lastSettlement = report;
      this.dialogue = report.dialogue;
      this.phase = 'settled';
      this.settledBannerTimerSec = 3.6;
      this.activePickup = null;
      this.activeDropoff = null;
      callbacks.onTargetAnchorChanged(null);
      this.eventBus.emitSettlement(input.tick, input.simTimeSec, report);
      this.eventBus.emitCallUpdate(
        input.tick,
        input.simTimeSec,
        'settled',
        this.activeCallId,
        this.activeTier,
      );
    }
  }

  private accumulateRideStyleMetrics(input: DispatchStepInput): void {
    if (this.activeTier === null) return;
    const spec = PASSENGER_TIERS[this.activeTier];
    const absLong = Math.abs(input.longG);
    const absLat = Math.abs(input.latG);
    const roughSurface = input.surface === 'cobblestone';
    const harshScale =
      input.longG > 0.25
        ? this.launchSharpnessMult
        : input.longG < -0.25
          ? this.brakingHarshnessMult
          : 1.0;

    // Collisions and potholes can already have lowered the score below the comfort floor.
    if (this.satisfaction > 10 && this.comfortPenaltyCooldownSec <= 0) {
      if (absLong > spec.comfortLongGThreshold || absLat > spec.comfortLatGThreshold) {
        const base = this.activeTier === 'standard_vip' ? 2.6 : 0.8;
        this.satisfaction = clamp(this.satisfaction - base * harshScale, 10, 100);
        this.comfortPenaltyCooldownSec = 0.4;
      } else if (
        roughSurface &&
        input.speedMs > 9.0 &&
        this.rideHarshnessMult > 1.2 &&
        this.activeTier === 'standard_vip'
      ) {
        // Stiff coilovers transmit harsh cobblestone chatter directly to VIP comfort
        this.satisfaction = clamp(
          this.satisfaction - 0.85 * (this.rideHarshnessMult - 1.0),
          10,
          100,
        );
        this.comfortPenaltyCooldownSec = 0.45;
      }
    }

    if (!isRollingSpeed(input.speedMs) && Math.abs(input.slipAngleDeg) >= 9.0) {
      this.driftTicks += input.dt / FIXED_DT;
      if (this.activeTier === 'thrill') {
        // Settlement keeps total drift time. Only drift since the last impact builds this combo.
        this.comboDriftTicks += input.dt / FIXED_DT;
        const driftCombo = Math.min(12, Math.floor(this.comboDriftTicks * FIXED_DT * 1.6) + 1);
        this.riskCombo = Math.max(this.riskCombo, driftCombo);
        this.peakCombo = Math.max(this.peakCombo, this.riskCombo);
      }
    }
  }

  private computeCurrentRiskMultiplier(mode: DrivingMode): number {
    const modeBonus = DRIVING_MODES[mode].riskBonusMultiplier;
    return modeBonus + Math.min(1.75, this.riskCombo * 0.2);
  }

  private resetCurbStop(): void {
    this.curbPhase = 'idle';
    this.curbPurpose = null;
    this.curbAnchor = null;
    this.curbElapsedSec = 0;
    this.curbStyle = null;
    this.curbWaitEmitted = false;
    this.kinematicCmd.active = false;
  }
}
