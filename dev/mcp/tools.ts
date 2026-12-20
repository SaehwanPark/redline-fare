import { CitySimulation, HeadlessSimulation } from '../../src/core';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from '../../src/data/mini-city';
import { PHILLY_CITY_PACK, PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import {
  FIXED_DT,
  parseVehiclePreset,
  type DrivingMode,
  type PassengerTier,
  type RawInputFrame,
  type SceneId,
  type SimEvent,
  type TimeOfDay,
  type TroubleKind,
  type VehicleId,
  type VehicleSnapshot,
} from '../../src/shared';
import { SCENARIO_CATALOG } from '../headless/city-scenarios';
import { detectSnapshotAnomalies } from '../headless/scenarios';

export interface StepSummary {
  readonly scene: SceneId;
  readonly tick: number;
  readonly simTimeSec: number;
  readonly position: { x: number; y: number; z: number };
  readonly speedKmh: number;
  readonly forwardSpeedMs: number;
  readonly lateralSpeedMs: number;
  readonly slipAngleDeg: number;
  readonly gear: number;
  readonly engineRpm: number;
  readonly drivetrain: string;
  readonly drivingMode: string;
  readonly surface: string;
  readonly maxGripUtilization: number;
  readonly groundedWheels: number;
  readonly uprightDot: number;
  readonly absActive: boolean;
  readonly tcsActive: boolean;
  readonly hazardLightsOn: boolean;
  readonly autoStopActive: boolean;
  readonly totalCollisions: number;
  readonly destructiblesHit: number;
  readonly weightTransfer: {
    longG: number;
    latG: number;
    pitchRad: number;
    rollRad: number;
    visualPitchRad: number;
    visualRollRad: number;
  };
  readonly nav?: {
    hasRoute: boolean;
    currentEdgeId: string;
    targetAnchorId: string | null;
    distanceRemainingM: number;
    nextTurn: string;
    nextTurnDistanceM: number;
    rerouteCount: number;
    uturnRerouteCount: number;
  };
  readonly dispatch?: {
    phase: string;
    wallet: number;
    completedCalls: number;
    avgStars: number;
    activeTier: string | null;
    satisfaction: number;
    riskCombo: number;
    etaRemainingSec: number;
    curbStopPhase: string;
    curbStopStyle: string | null;
    lastPayout: number | null;
  };
  readonly traffic?: {
    activeNpcCount: number;
    kinematicModeCount: number;
    dynamicModeCount: number;
    deadlockResolvedCount: number;
    activeTroubles: number;
  };
  readonly anomalies: ReturnType<typeof detectSnapshotAnomalies>;
  readonly eventsInStep: number;
}

export interface ResetArgs {
  scene?: SceneId | undefined;
  seed?: number | undefined;
  presetId?: VehicleId | undefined;
  drivingMode?: DrivingMode | undefined;
  timeOfDay?: TimeOfDay | undefined;
}

export interface StepArgs {
  ticks: number;
  throttle?: number | undefined;
  brake?: number | undefined;
  steer?: number | undefined;
  handbrake?: number | undefined;
  isDigitalSteer?: boolean | undefined;
  gearShiftRequest?: -1 | 0 | 1 | undefined;
}

export interface LoadPresetArgs {
  presetId?: VehicleId | undefined;
  presetJson?: unknown;
  drivingMode?: DrivingMode | undefined;
  resetPose?: boolean | undefined;
}

export interface SpawnCallArgs {
  tier?: PassengerTier | undefined;
  pickupAnchorId?: string | undefined;
  dropoffAnchorId?: string | undefined;
  autoAccept?: boolean | undefined;
}

export interface TriggerTroubleArgs {
  kind: TroubleKind;
  edgeId?: string | undefined;
}

/**
 * Stateful headless session wrapper backing the dev-only MCP server tools.
 * Supports both Phase 1 whitebox track and Phase 2 mini city rideshare loop.
 */
export class McpHeadlessSession {
  private scene: SceneId = 'mini_city';
  private whitebox: HeadlessSimulation | null = null;
  private city: CitySimulation | null = null;
  private readonly eventScratch: SimEvent[] = [];

  async ensureInitialized(scene: SceneId = this.scene): Promise<void> {
    if (scene !== this.scene && this.city) {
      this.city.dispose();
      this.city = null;
    }
    if (scene === 'whitebox') {
      if (this.city) {
        this.city.dispose();
        this.city = null;
      }
      if (!this.whitebox) {
        this.whitebox = await HeadlessSimulation.create({
          layout: WHITEBOX_TEST_TRACK,
          seed: 20261219,
          presetId: 'fr_coupe',
          drivingMode: 'Comfort',
        });
      }
    } else if (scene === 'philly') {
      if (this.whitebox) {
        this.whitebox.dispose();
        this.whitebox = null;
      }
      if (!this.city) {
        this.city = await CitySimulation.create({
          layout: PHILLY_WORLD_LAYOUT,
          roadGraph: PHILLY_GRAPH,
          cityPack: PHILLY_CITY_PACK,
          seed: 20261219,
          presetId: 'fr_coupe',
          drivingMode: 'Comfort',
          timeOfDay: 'midday',
          freeVehicleMode: true,
        });
      }
    } else {
      if (this.whitebox) {
        this.whitebox.dispose();
        this.whitebox = null;
      }
      if (!this.city) {
        this.city = await CitySimulation.create({
          layout: MINI_CITY_WORLD_LAYOUT,
          roadGraph: MINI_CITY_GRAPH,
          seed: 20261219,
          presetId: 'fr_coupe',
          drivingMode: 'Comfort',
          timeOfDay: 'midday',
          freeVehicleMode: true,
        });
      }
    }
    this.scene = scene;
  }

  private getCoreSim(): HeadlessSimulation {
    const s = this.city ? this.city.sim : this.whitebox;
    if (!s) throw new Error('MCP headless simulation not initialized');
    return s;
  }

  listScenarios() {
    return SCENARIO_CATALOG;
  }

  async reset(args: ResetArgs): Promise<StepSummary> {
    const targetScene = args.scene ?? this.scene;
    await this.ensureInitialized(targetScene);
    if (this.city) {
      this.city.reset(args.seed, args.presetId, args.drivingMode, args.timeOfDay);
      if (args.presetId) this.city.buyOrSelectVehicle(args.presetId);
    } else if (this.whitebox) {
      this.whitebox.reset(args.seed, args.presetId, args.drivingMode);
    }
    return this.buildSummary([], 0);
  }

  async step(args: StepArgs): Promise<StepSummary> {
    await this.ensureInitialized();
    const sim = this.getCoreSim();
    const startTick = sim.getSnapshot().tick;
    const clampedTicks = Math.max(1, Math.min(Math.floor(args.ticks), 3600));
    const input: RawInputFrame = {
      throttle: args.throttle ?? 0,
      brake: args.brake ?? 0,
      steer: args.steer ?? 0,
      handbrake: args.handbrake ?? 0,
      mouseSteerNorm: 0,
      freelookYaw: 0,
      freelookPitch: 0,
      isDigitalSteer: args.isDigitalSteer ?? true,
      gearShiftRequest: args.gearShiftRequest ?? 0,
    };

    const anomalies: ReturnType<typeof detectSnapshotAnomalies> = [];
    for (let i = 0; i < clampedTicks; i += 1) {
      if (this.city) {
        this.city.step(input, FIXED_DT);
      } else {
        sim.step(input, FIXED_DT);
      }
      const found = detectSnapshotAnomalies(sim.getSnapshot());
      if (found.length > 0 && anomalies.length < 10) {
        anomalies.push(...found);
      }
    }

    const events = sim.collectEventsSince(startTick, this.eventScratch);
    return this.buildSummary(anomalies, events.length);
  }

  async getSnapshot() {
    await this.ensureInitialized();
    if (this.city) {
      return structuredClone(this.city.getFullSnapshot());
    }
    return structuredClone(this.getCoreSim().getSnapshot()) as VehicleSnapshot;
  }

  async getEvents(sinceTick = 0): Promise<SimEvent[]> {
    await this.ensureInitialized();
    return [...this.getCoreSim().collectEventsSince(sinceTick, this.eventScratch)];
  }

  async loadPreset(args: LoadPresetArgs): Promise<{
    ok: boolean;
    error?: string;
    presetId?: string;
    drivingMode?: string;
  }> {
    await this.ensureInitialized();
    const sim = this.getCoreSim();
    if (args.presetJson !== undefined) {
      const parsed = parseVehiclePreset(args.presetJson);
      if (!parsed) {
        return { ok: false, error: 'Invalid preset JSON payload (failed schema validation)' };
      }
      sim.loadPreset(parsed, args.resetPose ?? false);
    } else if (args.presetId !== undefined) {
      if (this.city) this.city.buyOrSelectVehicle(args.presetId, args.resetPose ?? false);
      else sim.setPresetById(args.presetId, args.resetPose ?? false);
    }
    if (args.drivingMode !== undefined) {
      sim.setDrivingMode(args.drivingMode);
    }
    return {
      ok: true,
      presetId: sim.getPreset().id,
      drivingMode: sim.getDrivingMode(),
    };
  }

  async spawnCall(args: SpawnCallArgs) {
    await this.ensureInitialized();
    if (!this.city) {
      return {
        ok: false,
        error: 'spawn_call requires scene="philly" or "mini_city" (call reset first)',
      };
    }
    const offer = this.city.spawnCall({
      tier: args.tier,
      pickupAnchorId: args.pickupAnchorId,
      dropoffAnchorId: args.dropoffAnchorId,
      autoAccept: args.autoAccept ?? true,
    });
    if (!offer) {
      return { ok: false, error: 'Could not spawn a reachable passenger call' };
    }
    return {
      ok: true,
      offer,
      nav: this.city.navigation.getSnapshot(),
      dispatch: this.city.dispatch.getSnapshot(),
    };
  }

  async triggerTrouble(args: TriggerTroubleArgs) {
    await this.ensureInitialized();
    if (!this.city) {
      return {
        ok: false,
        error: 'trigger_trouble requires scene="philly" or "mini_city" (call reset first)',
      };
    }
    const trouble = this.city.triggerTrouble(args.kind, args.edgeId);
    if (!trouble) {
      return { ok: false, error: 'Failed to place trouble on road graph' };
    }
    return {
      ok: true,
      trouble,
      nav: this.city.navigation.getSnapshot(),
    };
  }

  async captureReplay() {
    await this.ensureInitialized();
    return this.getCoreSim().captureReplay();
  }

  dispose(): void {
    this.city?.dispose();
    this.whitebox?.dispose();
    this.city = null;
    this.whitebox = null;
  }

  private buildSummary(
    anomalies: ReturnType<typeof detectSnapshotAnomalies>,
    eventsInStep: number,
  ): StepSummary {
    const snap = this.getCoreSim().getSnapshot();
    const base: StepSummary = {
      scene: this.scene,
      tick: snap.tick,
      simTimeSec: Number(snap.simTimeSec.toFixed(3)),
      position: {
        x: Number(snap.position.x.toFixed(3)),
        y: Number(snap.position.y.toFixed(3)),
        z: Number(snap.position.z.toFixed(3)),
      },
      speedKmh: Number(snap.speedKmh.toFixed(2)),
      forwardSpeedMs: Number(snap.forwardSpeedMs.toFixed(2)),
      lateralSpeedMs: Number(snap.lateralSpeedMs.toFixed(2)),
      slipAngleDeg: Number(snap.slipAngleDeg.toFixed(2)),
      gear: snap.gear,
      engineRpm: Math.round(snap.engineRpm),
      drivetrain: snap.drivetrain,
      drivingMode: snap.drivingMode,
      surface: snap.dominantSurface,
      maxGripUtilization: Number(snap.maxGripUtilization.toFixed(3)),
      groundedWheels: snap.groundedWheels,
      uprightDot: Number(snap.uprightDot.toFixed(4)),
      absActive: snap.absActive,
      tcsActive: snap.tcsActive,
      hazardLightsOn: snap.hazardLightsOn,
      autoStopActive: snap.autoStopActive,
      totalCollisions: snap.totalCollisions,
      destructiblesHit: snap.destructiblesHit,
      weightTransfer: {
        longG: Number(snap.weightTransfer.longG.toFixed(3)),
        latG: Number(snap.weightTransfer.latG.toFixed(3)),
        pitchRad: Number(snap.weightTransfer.pitchRad.toFixed(4)),
        rollRad: Number(snap.weightTransfer.rollRad.toFixed(4)),
        visualPitchRad: Number(snap.weightTransfer.visualPitchRad.toFixed(4)),
        visualRollRad: Number(snap.weightTransfer.visualRollRad.toFixed(4)),
      },
      anomalies,
      eventsInStep,
    };

    if (this.city) {
      const nav = this.city.navigation.getSnapshot();
      const disp = this.city.dispatch.getSnapshot();
      const traf = this.city.traffic.getSummary();
      return {
        ...base,
        nav: {
          hasRoute: nav.hasRoute,
          currentEdgeId: nav.currentEdgeId,
          targetAnchorId: nav.targetAnchorId,
          distanceRemainingM: Number(nav.distanceRemainingM.toFixed(1)),
          nextTurn: nav.nextTurn,
          nextTurnDistanceM: Number(nav.nextTurnDistanceM.toFixed(1)),
          rerouteCount: nav.rerouteCount,
          uturnRerouteCount: nav.uturnRerouteCount,
        },
        dispatch: {
          phase: disp.phase,
          wallet: disp.wallet,
          completedCalls: disp.completedCalls,
          avgStars: disp.avgStars,
          activeTier: disp.activeTier,
          satisfaction: disp.satisfaction,
          riskCombo: disp.riskCombo,
          etaRemainingSec: disp.etaRemainingSec,
          curbStopPhase: disp.curbStop.phase,
          curbStopStyle: disp.curbStop.style,
          lastPayout: disp.lastSettlement?.totalPayout ?? null,
        },
        traffic: {
          activeNpcCount: traf.activeNpcCount,
          kinematicModeCount: traf.kinematicModeCount,
          dynamicModeCount: traf.dynamicModeCount,
          deadlockResolvedCount: traf.deadlockResolvedCount,
          activeTroubles: traf.activeTroubles.length,
        },
      };
    }
    return base;
  }
}
