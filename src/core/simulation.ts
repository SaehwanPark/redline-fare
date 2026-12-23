import { SimEventBus } from '../shared/events';
import { SeededRng } from '../shared/math';
import {
  VEHICLE_PRESETS,
  type DrivingMode,
  type VehicleId,
  type VehiclePreset,
} from '../shared/presets';
import { FIXED_DT, type RawInputFrame, type SimEvent, type VehicleSnapshot } from '../shared/types';
import type { NpcProxyTransform } from '../shared/phase2-types';
import type { WorldLayout } from '../shared/world-layout';
import { ensureRapierReady, VehiclePhysicsRig } from '../physics/index';
import { FixedTimestepLoop } from './fixed-loop';
import { ReplayRecorder, type ReplayDocument } from './replay';

export interface SimulationOptions {
  readonly layout: WorldLayout;
  readonly seed?: number;
  readonly presetId?: VehicleId;
  readonly drivingMode?: DrivingMode;
}

/**
 * Headless simulation core orchestrating the 120Hz physics rig, seeded PRNG,
 * replay recorder, and event bus. Contains zero DOM, Three.js, Audio, or MCP imports.
 */
export class HeadlessSimulation {
  readonly layout: WorldLayout;
  readonly eventBus: SimEventBus;
  readonly rng: SeededRng;
  readonly loop: FixedTimestepLoop;
  readonly replay: ReplayRecorder;
  private readonly rig: VehiclePhysicsRig;
  private seed: number;
  private readonly stepBuffer: SimEvent[] = [];

  private constructor(layout: WorldLayout, seed: number, preset: VehiclePreset, mode: DrivingMode) {
    this.layout = layout;
    this.seed = seed;
    this.eventBus = new SimEventBus(256);
    this.rng = new SeededRng(seed);
    this.loop = new FixedTimestepLoop(FIXED_DT);
    this.replay = new ReplayRecorder(16384);
    this.rig = new VehiclePhysicsRig(layout, preset, this.eventBus);
    this.rig.setDrivingMode(mode);
    this.replay.reset(seed, preset.id, mode, FIXED_DT);
  }

  static async create(options: SimulationOptions): Promise<HeadlessSimulation> {
    await ensureRapierReady();
    const presetId = options.presetId ?? 'ff_compact';
    const mode = options.drivingMode ?? 'Comfort';
    const seed = options.seed ?? 42;
    return new HeadlessSimulation(options.layout, seed, VEHICLE_PRESETS[presetId], mode);
  }

  step(input: Readonly<RawInputFrame>, dt = FIXED_DT): void {
    this.replay.record(this.rig.snapshot.tick, input);
    this.rig.step(input, dt);
  }

  createCircuitField(entries: readonly { preset: VehiclePreset; mode: DrivingMode }[]) {
    const rigs = [this.rig];
    for (let i = 1; i < entries.length; i++) {
      const entry = entries[i]!;
      const rig = new VehiclePhysicsRig(this.layout, entry.preset, new SimEventBus(32), this.rig);
      rig.setDrivingMode(entry.mode);
      rigs.push(rig);
    }
    return {
      snapshots: rigs.map((r) => r.snapshot as Readonly<VehicleSnapshot>),
      contacts: rigs.map((r) => r.racingContact),
      stage: (slot: number, index: number, lateral: number, speed: number, yaw = 0) =>
        rigs[slot]!.stage(index, lateral, speed, yaw),
      onGrid: (slot: number, enabled: boolean) => rigs[slot]!.setOnGrid(enabled),
      step: (inputs: readonly Readonly<RawInputFrame>[], waiting = -1) =>
        this.rig.stepField(inputs, waiting),
    };
  }

  reset(seed?: number, presetId?: VehicleId, drivingMode?: DrivingMode): void {
    if (seed !== undefined) this.seed = seed;
    this.rng.reset(this.seed);
    this.loop.reset();
    this.eventBus.clearHistory();
    if (drivingMode !== undefined) this.rig.setDrivingMode(drivingMode);
    if (presetId !== undefined) {
      this.rig.applyPreset(VEHICLE_PRESETS[presetId], false);
    }
    this.rig.reset('api_reset');
    this.replay.reset(this.seed, this.rig.getPreset().id, this.rig.getDrivingMode(), FIXED_DT);
  }

  loadPreset(preset: VehiclePreset, resetPose = false): void {
    this.rig.applyPreset(preset, resetPose);
    this.syncInitialReplay();
  }

  setPresetById(presetId: VehicleId, resetPose = false): void {
    this.loadPreset(VEHICLE_PRESETS[presetId], resetPose);
  }

  setDrivingMode(mode: DrivingMode): void {
    this.rig.setDrivingMode(mode);
    this.syncInitialReplay();
  }

  private syncInitialReplay(): void {
    // A preset selected before the first tick is the starting configuration.
    if (this.rig.snapshot.tick === 0)
      this.replay.reset(this.seed, this.rig.getPreset().id, this.rig.getDrivingMode(), FIXED_DT);
  }

  getPreset(): Readonly<VehiclePreset> {
    return this.rig.getPreset();
  }

  getDrivingMode(): DrivingMode {
    return this.rig.getDrivingMode();
  }

  getSeed(): number {
    return this.seed;
  }

  getSnapshot(): Readonly<VehicleSnapshot> {
    return this.rig.snapshot;
  }

  collectEventsSince(sinceTick: number, out: SimEvent[] = this.stepBuffer): SimEvent[] {
    return this.eventBus.collectSince(sinceTick, out);
  }

  captureReplay(): ReplayDocument {
    return this.replay.export();
  }

  syncConePoses(outPositions: Float32Array, outRotations: Float32Array): number {
    return this.rig.syncConePoses(outPositions, outRotations);
  }

  getConeCount(): number {
    return this.rig.getConeCount();
  }

  beginKinematicPose(x: number, y: number, z: number, yawRad: number): void {
    this.rig.beginKinematicPose(x, y, z, yawRad);
  }

  setKinematicPose(x: number, y: number, z: number, yawRad: number): void {
    this.rig.setKinematicPose(x, y, z, yawRad);
  }

  endKinematicPose(): void {
    this.rig.endKinematicPose();
  }

  private poseRevision = 0;

  getPoseRevision(): number {
    return this.poseRevision;
  }

  get limitCounts() {
    return this.rig.limits;
  }
  recoverCircuit(index: number) {
    const p = this.layout.circuit?.points[index];
    if (!p) throw new Error('Missing recovery point');
    this.poseRevision++;
    this.rig.teleportToPose(p.x, p.z, 0, p);
    this.loop.reset();
  }

  teleportToPose(x: number, z: number, yawRad: number): void {
    this.poseRevision += 1;
    this.rig.teleportToPose(x, z, yawRad);
  }

  setHazardLights(on: boolean): void {
    this.rig.setHazardLights(on);
  }

  setAutoStopActive(active: boolean): void {
    this.rig.setAutoStopActive(active);
  }

  setWetRailGripMult(mult: number): void {
    this.rig.setWetRailGripMult(mult);
  }

  syncNpcProxies(proxies: readonly NpcProxyTransform[]): void {
    this.rig.syncNpcProxies(proxies);
  }

  setNpcCollisionHandler(
    cb: ((npcId: number, impulseNs: number, exempt: boolean) => void) | null,
  ): void {
    this.rig.setNpcCollisionHandler(cb);
  }

  dispose(): void {
    this.rig.dispose();
  }
}
