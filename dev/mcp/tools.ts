import { HeadlessSimulation } from '../../src/core';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import {
  FIXED_DT,
  parseVehiclePreset,
  type DrivingMode,
  type RawInputFrame,
  type SimEvent,
  type VehicleId,
  type VehicleSnapshot,
} from '../../src/shared';
import { detectSnapshotAnomalies } from '../headless/scenarios';

export interface StepSummary {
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
  readonly anomalies: ReturnType<typeof detectSnapshotAnomalies>;
  readonly eventsInStep: number;
}

export interface ResetArgs {
  seed?: number | undefined;
  presetId?: VehicleId | undefined;
  drivingMode?: DrivingMode | undefined;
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

/**
 * Stateful headless session wrapper backing the dev-only MCP server tools.
 * Summarizes telemetry per step call to avoid blowing up agent context windows.
 */
export class McpHeadlessSession {
  private sim: HeadlessSimulation | null = null;
  private readonly eventScratch: SimEvent[] = [];

  async ensureInitialized(): Promise<HeadlessSimulation> {
    if (this.sim === null) {
      this.sim = await HeadlessSimulation.create({
        layout: WHITEBOX_TEST_TRACK,
        seed: 20261219,
        presetId: 'fr_coupe',
        drivingMode: 'Comfort',
      });
    }
    return this.sim;
  }

  async reset(args: ResetArgs): Promise<StepSummary> {
    const sim = await this.ensureInitialized();
    sim.reset(args.seed, args.presetId, args.drivingMode);
    return summarizeSnapshot(sim.getSnapshot(), [], 0);
  }

  async step(args: StepArgs): Promise<StepSummary> {
    const sim = await this.ensureInitialized();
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
      sim.step(input, FIXED_DT);
      const found = detectSnapshotAnomalies(sim.getSnapshot());
      if (found.length > 0 && anomalies.length < 10) {
        anomalies.push(...found);
      }
    }

    const events = sim.collectEventsSince(startTick, this.eventScratch);
    return summarizeSnapshot(sim.getSnapshot(), anomalies, events.length);
  }

  async getSnapshot(): Promise<VehicleSnapshot> {
    const sim = await this.ensureInitialized();
    return structuredClone(sim.getSnapshot()) as VehicleSnapshot;
  }

  async getEvents(sinceTick = 0): Promise<SimEvent[]> {
    const sim = await this.ensureInitialized();
    return [...sim.collectEventsSince(sinceTick, this.eventScratch)];
  }

  async loadPreset(args: LoadPresetArgs): Promise<{
    ok: boolean;
    error?: string;
    presetId?: string;
    drivingMode?: string;
  }> {
    const sim = await this.ensureInitialized();
    if (args.presetJson !== undefined) {
      const parsed = parseVehiclePreset(args.presetJson);
      if (!parsed) {
        return { ok: false, error: 'Invalid preset JSON payload (failed schema validation)' };
      }
      sim.loadPreset(parsed, args.resetPose ?? false);
    } else if (args.presetId !== undefined) {
      sim.setPresetById(args.presetId, args.resetPose ?? false);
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

  async captureReplay() {
    const sim = await this.ensureInitialized();
    return sim.captureReplay();
  }

  dispose(): void {
    this.sim?.dispose();
    this.sim = null;
  }
}

function summarizeSnapshot(
  snap: Readonly<VehicleSnapshot>,
  anomalies: ReturnType<typeof detectSnapshotAnomalies>,
  eventsInStep: number,
): StepSummary {
  return {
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
}
