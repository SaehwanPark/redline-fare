import { DispatchController, type DispatchCallbacks, type DispatchStepInput } from '../dispatch';
import { RecentRoads } from './recent-roads';
import { NavigationController } from '../navigation';
import {
  DEFAULT_CHUNK_SIZE_M,
  chunkAxis,
  chunkIndexFromCoord,
  fillActiveChunkIndices3x3,
  type CityDataPack,
} from '../shared/city-pack';
import {
  createNpcRenderBuffer,
  MAX_NPC_SLOTS,
  type ActiveTrouble,
  type CallOffer,
  type CurbZoneVisual,
  type DispatchSnapshot,
  type NavSnapshot,
  type NpcRenderBuffer,
  type PassengerTier,
  type TimeOfDay,
  type TrafficSummarySnapshot,
  type TroubleKind,
} from '../shared/phase2-types';
import {
  VEHICLE_PRESETS,
  type DrivingMode,
  type VehicleId,
  type VehiclePreset,
} from '../shared/presets';
import {
  VEHICLE_ECONOMY_CATALOG,
  createInitialProgression,
  getNextUpgradeTier,
  purchaseUpgrade,
  purchaseVehicle,
  recordTripEarnings,
  selectOwnedVehicle,
  type ProgressionState,
} from '../shared/progression';
import type { DistrictTag, RoadGraph } from '../shared/road-graph';
import { advanceTimeCycle, TIME_STAGE_META, type TimeCycleSnapshot } from '../shared/time-cycle';
import { FIXED_DT, type RawInputFrame, type SimEvent, type VehicleSnapshot } from '../shared/types';
import {
  applyUpgradeLoadout,
  DEFAULT_UPGRADE_LOADOUT,
  type ComfortTradeoffMetrics,
  type UpgradeLoadout,
  type UpgradeSlot,
} from '../shared/upgrades';
import { overlapsNpc } from '../shared/vehicle-clearance';
import { streets } from '../shared/street-border';
import type { WorldLayout } from '../shared/world-layout';
import { TrafficManager } from '../traffic';
import { HeadlessSimulation } from './simulation';

export interface CitySimulationOptions {
  readonly layout: WorldLayout;
  readonly roadGraph: RoadGraph;
  readonly cityPack?: CityDataPack | undefined;
  readonly seed?: number | undefined;
  readonly presetId?: VehicleId | undefined;
  readonly drivingMode?: DrivingMode | undefined;
  readonly timeOfDay?: TimeOfDay | undefined;
  readonly autoCycleTime?: boolean | undefined;
  readonly autoTroubles?: boolean | undefined;
  readonly upgrades?: UpgradeLoadout | undefined;
  readonly startingProgression?: ProgressionState | undefined;
  readonly examination?: boolean;
  readonly freeVehicleMode?: boolean | undefined;
}

export interface CityFullSnapshot {
  readonly vehicle: Readonly<VehicleSnapshot>;
  readonly nav: Readonly<NavSnapshot>;
  readonly dispatch: DispatchSnapshot;
  readonly traffic: TrafficSummarySnapshot;
  readonly district: DistrictTag | null;
  readonly timeCycle: TimeCycleSnapshot;
  readonly progression: ProgressionState;
  readonly comfort: ComfortTradeoffMetrics;
}

const TROUBLE_KINDS: readonly TroubleKind[] = ['accident', 'construction', 'congestion'];

/**
 * Headless Phase 2/3 city simulation core orchestrating Physics, Navigation, Traffic,
 * Dispatch, Time Cycle, Random Troubles, Upgrades, and Progression exclusively via
 * read-only snapshots, event bus, and pre-allocated buffers.
 * Zero DOM, Three.js, Web Audio, or MCP imports.
 */
export class CitySimulation {
  readonly sim: HeadlessSimulation;
  readonly roadGraph: RoadGraph;
  readonly cityPack: CityDataPack | null;
  readonly navigation: NavigationController;
  readonly traffic: TrafficManager;
  readonly dispatch: DispatchController;
  readonly npcRenderBuffer: NpcRenderBuffer;

  private readonly recentRoads: RecentRoads;
  private readonly routeEstimator = (fromId: string, toId: string) => {
    const pos = this.sim.getSnapshot().position;
    return this.recentRoads.estimate(
      fromId,
      toId,
      this.navigation.getCurrentEdgeIndex(),
      pos.x,
      pos.z,
      this.traffic.edgeWeights,
    );
  };

  private readonly dispatchInput: {
    -readonly [K in keyof DispatchStepInput]: DispatchStepInput[K];
  };
  private readonly dispatchCallbacks: DispatchCallbacks = {
    onTargetAnchorChanged: (anchorId) => {
      const snap = this.sim.getSnapshot();
      const fwd = forwardFromQuat(snap.rotation, this.forwardScratch);
      this.navigation.setTargetAnchor(
        anchorId,
        snap.position.x,
        snap.position.z,
        fwd.x,
        fwd.z,
        this.traffic.edgeWeights,
        snap.tick,
        snap.simTimeSec,
      );
    },
  };
  private cachedChunkIndex = -1;
  private readonly chunkEdgeScratch: number[] = [];
  private readonly activeChunkIdxScratch: number[] = [];
  private navRefreshCounter = 0;
  private curbBlocked = false;

  private readonly timeScratch = advanceTimeCycle('midday', 0, 0, false);
  private readonly forwardScratch = { x: 0, z: -1 };
  private autoCycleTime = true;
  private stageElapsedSec = 0;
  private totalCycleElapsedSec = 0;

  private autoTroubles = false;
  private nextTroubleTimerSec = 32;

  private progression: ProgressionState;
  private activeComfort: ComfortTradeoffMetrics;
  private freeVehicleMode = false;

  private constructor(
    sim: HeadlessSimulation,
    roadGraph: RoadGraph,
    options: CitySimulationOptions,
  ) {
    this.sim = sim;
    this.recentRoads = new RecentRoads(roadGraph);
    this.dispatchInput = {
      dt: FIXED_DT,
      tick: 0,
      simTimeSec: 0,
      rng: sim.rng,
      carX: 0,
      carY: 0,
      carZ: 0,
      carYawRad: 0,
      velocity: sim.getSnapshot().linearVelocity,
      carFwdX: 0,
      carFwdZ: -1,
      speedMs: 0,
      speedKmh: 0,
      slipAngleDeg: 0,
      longG: 0,
      latG: 0,
      maxGripUtilization: 0,
      throttle: 0,
      brake: 0,
      handbrake: 0,
      drivingMode: sim.getDrivingMode(),
      currentEdgeIndex: roadGraph.spawnEdgeIndex,
      routeEstimator: this.routeEstimator,
    };
    this.roadGraph = roadGraph;
    this.cityPack = options.cityPack ?? null;
    this.navigation = new NavigationController(roadGraph, sim.eventBus);
    this.traffic = new TrafficManager(
      roadGraph,
      sim.eventBus,
      options.examination ? 12 : undefined,
    );
    this.dispatch = new DispatchController(
      roadGraph,
      sim.eventBus,
      () => sim.getDrivingMode(),
      options.examination,
    );
    this.npcRenderBuffer = createNpcRenderBuffer(MAX_NPC_SLOTS);

    this.autoCycleTime = options.autoCycleTime ?? this.cityPack !== null;
    this.autoTroubles = options.autoTroubles ?? this.cityPack !== null;
    this.freeVehicleMode = options.freeVehicleMode ?? false;

    const startId = options.presetId ?? options.startingProgression?.activeVehicleId ?? 'fr_coupe';
    this.progression = options.startingProgression ?? createInitialProgression(startId, 0);
    if (options.upgrades) {
      this.progression = {
        ...this.progression,
        upgradesByVehicle: {
          ...this.progression.upgradesByVehicle,
          [startId]: { ...options.upgrades },
        },
      };
    }

    const basePreset = VEHICLE_PRESETS[startId];
    const loadout = this.progression.upgradesByVehicle[startId] ?? DEFAULT_UPGRADE_LOADOUT;
    const eff = applyUpgradeLoadout(basePreset, loadout);
    this.activeComfort = eff.comfort;
    sim.loadPreset(eff.preset, false);
    sim.setWetRailGripMult(eff.comfort.wetRailGripMult);
    this.dispatch.setComfortProfile(
      eff.comfort,
      VEHICLE_ECONOMY_CATALOG[startId].farePrestigeMultiplier,
    );
    this.dispatch.setWallet(this.progression.wallet);

    const spawnSnap = sim.getSnapshot();
    this.traffic.reset(
      sim.rng,
      options.timeOfDay ?? 'midday',
      spawnSnap.position.x,
      spawnSnap.position.z,
    );

    // Wire decoupled event routing between Physics, Traffic, and Dispatch
    sim.setNpcCollisionHandler((npcId, impulseNs, exempt) => {
      if (!exempt) this.traffic.promoteNpcToDynamic(npcId);
      const snap = sim.getSnapshot();
      this.dispatch.notifyCollision(impulseNs, snap.tick, snap.simTimeSec);
    });

    sim.eventBus.subscribe((event) => {
      if (event.type === 'collision' && event.targetKind !== 'npc' && event.targetKind !== 'cone') {
        this.dispatch.notifyCollision(event.impulseNs, event.tick, event.simTimeSec);
      } else if (event.type === 'near_miss') {
        this.dispatch.notifyNearMiss();
      } else if (event.type === 'pothole_hit') {
        this.dispatch.notifyPotholeHit(event.severity);
      } else if (event.type === 'settlement') {
        this.recentRoads.settle();
        this.progression = recordTripEarnings(
          this.progression,
          event.report.totalPayout,
          event.report.stars,
        );
        this.dispatch.setWallet(this.progression.wallet);
      }
    });
  }

  static async create(options: CitySimulationOptions): Promise<CitySimulation> {
    const sim = await HeadlessSimulation.create({
      layout:
        options.layout.street && !options.examination
          ? { ...options.layout, drivingRoads: streets(options.roadGraph) }
          : options.layout,
      seed: options.seed ?? 20261219,
      presetId: options.presetId ?? options.startingProgression?.activeVehicleId ?? 'fr_coupe',
      drivingMode: options.drivingMode ?? 'Comfort',
    });
    return new CitySimulation(sim, options.roadGraph, options);
  }

  reset(
    seed?: number,
    presetId?: VehicleId,
    drivingMode?: DrivingMode,
    timeOfDay?: TimeOfDay,
  ): void {
    const targetPreset = presetId ?? this.sim.getPreset().id;
    this.sim.reset(seed, targetPreset, drivingMode);
    this.applyActiveVehicleSpecs(targetPreset, false);
    const snap = this.sim.getSnapshot();
    this.navigation.reset(this.roadGraph.spawnEdgeIndex);
    this.traffic.reset(
      this.sim.rng,
      timeOfDay ?? this.traffic.getTimeOfDay(),
      snap.position.x,
      snap.position.z,
    );
    this.dispatch.reset();
    this.recentRoads.reset();
    this.dispatch.setWallet(this.progression.wallet);
    this.stageElapsedSec = 0;
    this.totalCycleElapsedSec = 0;
    this.nextTroubleTimerSec = 32;
    this.navRefreshCounter = 0;
  }

  step(input: Readonly<RawInputFrame>, dt = FIXED_DT): void {
    const preSnap = this.sim.getSnapshot();

    // 1. Advance 4-stage time-of-day cycle
    const timeUpdate = advanceTimeCycle(
      this.traffic.getTimeOfDay(),
      this.stageElapsedSec,
      dt,
      this.autoCycleTime,
      this.timeScratch,
    );
    this.stageElapsedSec = timeUpdate.stageElapsedSec;
    if (this.autoCycleTime) this.totalCycleElapsedSec += dt;
    if (timeUpdate.changed) {
      const prev = this.traffic.getTimeOfDay();
      this.traffic.setTimeOfDay(timeUpdate.timeOfDay);
      this.sim.eventBus.emitTimeOfDayChange(
        preSnap.tick,
        preSnap.simTimeSec,
        prev,
        timeUpdate.timeOfDay,
      );
    }

    // 2. Sync hybrid NPC colliders (<=15m kinematic, collided dynamic) before stepping physics
    const proxies = this.traffic.collectHybridProxies(
      preSnap.position.x,
      preSnap.position.z,
      !!preSnap.poles?.fallen.length,
    );
    this.sim.syncNpcProxies(proxies);

    // 3. Step physics (120Hz)
    this.sim.step(input, dt);

    // Write back any dynamic NPC bounces from Physics into Traffic
    for (let i = 0; i < proxies.length; i += 1) {
      const p = proxies[i];
      if (p && p.active && p.mode === 'dynamic') {
        this.traffic.applyDynamicPose(p.id, p.x, p.y, p.z, p.yawRad);
      }
    }

    const snap = this.sim.getSnapshot();
    const postFwd = forwardFromQuat(snap.rotation, this.forwardScratch);
    const yawRad = Math.atan2(-postFwd.x, -postFwd.z);

    // 4. Step traffic AI (1D IDM every tick, AI decisions time-sliced 6 groups ~10Hz)
    this.traffic.step(
      dt,
      snap.tick,
      snap.simTimeSec,
      this.sim.rng,
      snap.position.x,
      snap.position.z,
      postFwd.x,
      postFwd.z,
      snap.speedMs,
      this.dispatch.isAutoStopping(),
      snap.linearVelocity.x,
      snap.linearVelocity.z,
      this.sim.getPreset().halfLengthM,
      this.sim.getPreset().halfWidthM,
      snap.freelookYaw,
    );

    // 5. Refresh navigation guidance (~30Hz, chunk-local edge scan when CityDataPack present)
    this.navRefreshCounter += 1;
    if (this.navRefreshCounter >= 4) {
      this.navRefreshCounter = 0;
      const candEdges = this.collectLocalChunkEdges(snap.position.x, snap.position.z);
      this.navigation.update(
        snap.position.x,
        snap.position.z,
        postFwd.x,
        postFwd.z,
        snap.speedMs,
        this.traffic.edgeWeights,
        snap.tick,
        snap.simTimeSec,
        candEdges,
        snap.linearVelocity,
      );
    }

    // 6. Optional automatic random trouble injection 2-3 blocks ahead along active ride
    if (this.autoTroubles && this.dispatch.getPhase() === 'to_dropoff') {
      this.nextTroubleTimerSec -= dt;
      if (this.nextTroubleTimerSec <= 0) {
        this.nextTroubleTimerSec = 28 + this.sim.rng.next() * 18;
        const routeEdges = this.navigation.getRouteEdgeIndices();
        const existingOnRoute = this.traffic
          .getActiveTroubles()
          .some((t) => routeEdges.includes(t.edgeIndex));
        if (!existingOnRoute && routeEdges.length >= 4) {
          const kind =
            TROUBLE_KINDS[Math.floor(this.sim.rng.next() * TROUBLE_KINDS.length)] ?? 'construction';
          this.triggerTrouble(kind);
        }
      }
    }

    // 7. Step dispatch & automated curb-stop sequence
    const frame = this.dispatchInput;
    frame.dt = dt;
    frame.tick = snap.tick;
    frame.simTimeSec = snap.simTimeSec;
    frame.carX = snap.position.x;
    frame.carY = snap.position.y;
    frame.carZ = snap.position.z;
    frame.carYawRad = yawRad;
    frame.velocity = snap.linearVelocity;
    frame.carFwdX = postFwd.x;
    frame.carFwdZ = postFwd.z;
    frame.speedMs = snap.speedMs;
    frame.speedKmh = snap.speedKmh;
    frame.slipAngleDeg = snap.slipAngleDeg;
    frame.longG = snap.weightTransfer.longG;
    frame.latG = snap.weightTransfer.latG;
    frame.maxGripUtilization = snap.maxGripUtilization;
    frame.throttle = input.throttle;
    frame.brake = input.brake;
    frame.handbrake = input.handbrake;
    frame.drivingMode = snap.drivingMode;
    frame.surface = snap.dominantSurface;
    frame.timeOfDay = this.traffic.getTimeOfDay();
    frame.currentEdgeIndex = this.navigation.getCurrentEdgeIndex();
    const phase = this.dispatch.getPhase();
    if ((phase === 'to_pickup' || phase === 'to_dropoff') && snap.speedMs > 0.1)
      this.recentRoads.mark(frame.currentEdgeIndex, frame.carX, frame.carZ);
    const cmd = this.dispatch.step(frame, this.dispatchCallbacks);

    if (cmd.justStarted) {
      this.curbBlocked = false;
      this.sim.beginKinematicPose(frame.carX, frame.carY, frame.carZ, frame.carYawRad);
    }
    if (cmd.active) {
      // The car is already in the pickup zone. Hold the last safe pose
      // for this stop so a departing NPC cannot cause a jump to the anchor.
      for (let i = 0; i < proxies.length && !this.curbBlocked; i++) {
        const n = proxies[i]!;
        if (n.active)
          this.curbBlocked = overlapsNpc(cmd.x, cmd.z, cmd.yawRad, this.sim.getPreset(), n, 0.2);
      }
      if (!this.curbBlocked) this.sim.setKinematicPose(cmd.x, cmd.y, cmd.z, cmd.yawRad);
    } else if (cmd.justEnded) {
      this.sim.endKinematicPose();
    }

    this.sim.setHazardLights(this.dispatch.isHazardLightsOn());
    this.sim.setAutoStopActive(this.dispatch.isAutoStopping());
  }

  spawnCall(options: {
    tier?: PassengerTier | undefined;
    pickupAnchorId?: string | undefined;
    dropoffAnchorId?: string | undefined;
    districtFilter?: DistrictTag | undefined;
    autoAccept?: boolean | undefined;
  }): CallOffer | null {
    const snap = this.sim.getSnapshot();
    return this.dispatch.spawnCall(
      this.sim.rng,
      { ...options, timeOfDay: this.traffic.getTimeOfDay() },
      snap.tick,
      snap.simTimeSec,
      this.routeEstimator,
      this.dispatchCallbacks,
    );
  }

  acceptOffer(): boolean {
    const snap = this.sim.getSnapshot();
    return this.dispatch.acceptOffer(snap.tick, snap.simTimeSec, this.dispatchCallbacks);
  }

  resumeExamRide(): void {
    this.dispatch.resumeExamRide(this.dispatchCallbacks);
  }

  declineOffer(): void {
    const snap = this.sim.getSnapshot();
    this.dispatch.declineOffer(snap.tick, snap.simTimeSec, this.dispatchCallbacks);
  }

  triggerTrouble(kind: TroubleKind, explicitEdgeId?: string): ActiveTrouble | null {
    const snap = this.sim.getSnapshot();
    const fwd = forwardFromQuat(snap.rotation, this.forwardScratch);
    const trouble = this.traffic.triggerTrouble(
      kind,
      this.navigation.getRouteEdgeIndices(),
      explicitEdgeId,
      snap.tick,
      snap.simTimeSec,
    );
    if (!trouble) return null;
    const route = this.navigation.getRouteEdgeIndices();
    const blocked = route.indexOf(trouble.edgeIndex);
    if (blocked > 0 && blocked < route.length - 1)
      this.dispatch.notifyTroubleOnRoute(trouble.edgeIndex);
    this.navigation.forceTroubleReroute(
      snap.position.x,
      snap.position.z,
      fwd.x,
      fwd.z,
      this.traffic.edgeWeights,
      snap.tick,
      snap.simTimeSec,
    );
    return trouble;
  }

  buyOrSelectVehicle(id: VehicleId, resetPose = false): boolean {
    if (this.freeVehicleMode) {
      this.progression = {
        ...this.progression,
        ownedVehicleIds: this.progression.ownedVehicleIds.includes(id)
          ? this.progression.ownedVehicleIds
          : [...this.progression.ownedVehicleIds, id],
        activeVehicleId: id,
      };
      this.applyActiveVehicleSpecs(id, resetPose);
      return true;
    }
    if (this.progression.ownedVehicleIds.includes(id)) {
      const next = selectOwnedVehicle(this.progression, id);
      if (!next) return false;
      this.progression = next;
      this.applyActiveVehicleSpecs(id, resetPose);
      return true;
    }
    const bought = purchaseVehicle(this.progression, id);
    if (!bought) return false;
    this.progression = bought;
    this.dispatch.setWallet(this.progression.wallet);
    this.applyActiveVehicleSpecs(id, resetPose);
    return true;
  }

  buyUpgrade(slot: UpgradeSlot, vehicleId?: VehicleId): boolean {
    const target = vehicleId ?? this.progression.activeVehicleId;
    if (this.freeVehicleMode) {
      const tier = getNextUpgradeTier(this.progression, target, slot);
      if (tier === null || !this.progression.ownedVehicleIds.includes(target)) return false;
      this.applyUpgradeLoadoutDirect(
        { ...this.progression.upgradesByVehicle[target], [slot]: tier },
        target,
      );
      return true;
    }
    const upgraded = purchaseUpgrade(this.progression, target, slot);
    if (!upgraded) return false;
    this.progression = upgraded;
    this.dispatch.setWallet(this.progression.wallet);
    if (target === this.progression.activeVehicleId) {
      this.applyActiveVehicleSpecs(target, false);
    }
    return true;
  }

  applyUpgradeLoadoutDirect(loadout: UpgradeLoadout, vehicleId?: VehicleId): void {
    const target = vehicleId ?? this.progression.activeVehicleId;
    this.progression = {
      ...this.progression,
      upgradesByVehicle: {
        ...this.progression.upgradesByVehicle,
        [target]: { ...loadout },
      },
    };
    if (target === this.progression.activeVehicleId) {
      this.applyActiveVehicleSpecs(target, false);
    }
  }

  setProgression(next: ProgressionState): void {
    this.progression = next;
    this.dispatch.setWallet(next.wallet);
    this.applyActiveVehicleSpecs(next.activeVehicleId, false);
  }

  getProgression(): ProgressionState {
    return this.progression;
  }

  getComfortMetrics(): ComfortTradeoffMetrics {
    return this.activeComfort;
  }

  setAutoCycleTime(enabled: boolean): void {
    this.autoCycleTime = enabled;
  }

  getAutoCycleTime(): boolean {
    return this.autoCycleTime;
  }

  getTimeCycleSnapshot(): TimeCycleSnapshot {
    const tod = this.traffic.getTimeOfDay();
    const meta = TIME_STAGE_META[tod];
    return {
      timeOfDay: tod,
      label: meta.label,
      clockLabel: meta.clockLabel,
      stageProgress01: Math.max(0, Math.min(1, this.stageElapsedSec / meta.durationSec)),
      cycleElapsedSec: Number(this.totalCycleElapsedSec.toFixed(1)),
      autoCycleEnabled: this.autoCycleTime,
    };
  }

  syncNpcRenderBuffer(): NpcRenderBuffer {
    this.traffic.writeRenderBuffer(this.npcRenderBuffer);
    return this.npcRenderBuffer;
  }

  getCurbZoneVisual(): CurbZoneVisual {
    return this.dispatch.getCurbZoneVisual();
  }

  setPresetById(presetId: VehicleId, resetPose = false): void {
    this.progression = {
      ...this.progression,
      activeVehicleId: presetId,
    };
    this.applyActiveVehicleSpecs(presetId, resetPose);
  }

  loadPreset(preset: VehiclePreset, resetPose = false): void {
    this.sim.loadPreset(preset, resetPose);
  }

  setDrivingMode(mode: DrivingMode): void {
    this.sim.setDrivingMode(mode);
  }

  setTimeOfDay(timeOfDay: TimeOfDay): void {
    const prev = this.traffic.getTimeOfDay();
    this.traffic.setTimeOfDay(timeOfDay);
    this.stageElapsedSec = 0;
    if (prev !== timeOfDay) {
      const snap = this.sim.getSnapshot();
      this.sim.eventBus.emitTimeOfDayChange(snap.tick, snap.simTimeSec, prev, timeOfDay);
    }
  }

  collectEventsSince(sinceTick: number, out?: SimEvent[]): SimEvent[] {
    return this.sim.collectEventsSince(sinceTick, out);
  }

  getFullSnapshot(): CityFullSnapshot {
    const nav = this.navigation.getSnapshot();
    const edge = this.roadGraph.edges[nav.currentEdgeIndex];
    return {
      vehicle: this.sim.getSnapshot(),
      nav,
      dispatch: this.dispatch.getSnapshot(),
      traffic: this.traffic.getSummary(),
      district: edge?.district ?? null,
      timeCycle: this.getTimeCycleSnapshot(),
      progression: this.progression,
      comfort: this.activeComfort,
    };
  }

  getVehicleSnapshot(): Readonly<VehicleSnapshot> {
    return this.sim.getSnapshot();
  }

  syncConePoses(outPositions: Float32Array, outRotations: Float32Array): number {
    return this.sim.syncConePoses(outPositions, outRotations);
  }

  getConeCount(): number {
    return this.sim.getConeCount();
  }

  dispose(): void {
    this.sim.dispose();
  }

  private applyActiveVehicleSpecs(id: VehicleId, resetPose: boolean): void {
    const loadout = this.progression.upgradesByVehicle[id] ?? DEFAULT_UPGRADE_LOADOUT;
    const eff = applyUpgradeLoadout(VEHICLE_PRESETS[id], loadout);
    this.activeComfort = eff.comfort;
    this.sim.loadPreset(eff.preset, resetPose);
    this.sim.setWetRailGripMult(eff.comfort.wetRailGripMult);
    this.dispatch.setComfortProfile(
      eff.comfort,
      VEHICLE_ECONOMY_CATALOG[id].farePrestigeMultiplier,
    );
  }

  private collectLocalChunkEdges(x: number, z: number): readonly number[] | undefined {
    const pack = this.cityPack;
    if (!pack) return undefined;
    // The pack is immutable. Rebuild candidates only after crossing a chunk boundary.
    const size = pack.chunkSizeM || DEFAULT_CHUNK_SIZE_M;
    const cx = chunkAxis(x, pack.halfExtentM, size, pack.gridCount);
    const cz = chunkAxis(z, pack.halfExtentM, size, pack.gridCount);
    const index = chunkIndexFromCoord(cx, cz, pack.gridCount);
    if (index === this.cachedChunkIndex)
      return this.chunkEdgeScratch.length ? this.chunkEdgeScratch : undefined;
    this.cachedChunkIndex = index;
    const count = fillActiveChunkIndices3x3(
      x,
      z,
      pack.halfExtentM,
      size,
      pack.gridCount,
      this.activeChunkIdxScratch,
    );
    let cursor = 0;
    for (let i = 0; i < count; i += 1) {
      const ch = pack.chunks[this.activeChunkIdxScratch[i]!];
      if (!ch) continue;
      for (let j = 0; j < ch.edgeIndices.length; j += 1) {
        this.chunkEdgeScratch[cursor++] = ch.edgeIndices[j]!;
      }
    }
    this.chunkEdgeScratch.length = cursor;
    return cursor ? this.chunkEdgeScratch : undefined;
  }
}

function forwardFromQuat(
  q: { x: number; y: number; z: number; w: number },
  out: { x: number; z: number },
): {
  x: number;
  z: number;
} {
  const x = -(2 * (q.x * q.z + q.y * q.w));
  const z = -(1 - 2 * (q.x * q.x + q.y * q.y));
  const len = Math.hypot(x, z);
  out.x = len > 1e-5 ? x / len : 0;
  out.z = len > 1e-5 ? z / len : -1;
  return out;
}
