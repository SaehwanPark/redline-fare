import type { ViewPreferences } from './drive-view';
import type { Trophy, TrophySelection } from './trophies';
import type { LicenseStage } from './progression';
import type { TireCue } from './tire-feedback';
/**
 * Coordinate convention (right-handed Y-up, matching Three.js and Rapier 3D):
 * - +Y: up
 * - -Z: vehicle local forward
 * - +X: vehicle local right
 * - +steer / +yaw: left turn (CCW from above)
 * - Braking nose-dive: negative pitch (around local +X)
 * - Left-turn body lean right: negative roll (around local +Z)
 */
import type { ProgressionState } from './progression';
import type { DriverSettings } from './driver-settings';
import type { Phase2HudSnapshot, Phase2SimEvent } from './phase2-types';

export const FIXED_DT = 1 / 120;
/** Last-resort velocity clamp after the rigid-body solve (~245 km/h). */
export const MAX_PHYSICS_SPEED_MS = 68;
export const WHEEL_COUNT = 4;

export type WheelIndex = 0 | 1 | 2 | 3; // 0: FL, 1: FR, 2: RL, 3: RR

export type SurfaceTag = 'asphalt' | 'cobblestone' | 'trolley_rail' | 'kerb' | 'grass' | 'concrete';

export type DrivetrainType = 'FF' | 'FR' | 'AWD' | 'RR' | 'MR';

export type DrivingMode = 'Comfort' | 'Sport' | 'Drift';

export type InputScheme = 'keyboard' | 'mouse_steer' | 'mouse_freelook' | 'gamepad';

export type VehicleId =
  | 'ff_compact'
  | 'ff_exec'
  | 'fr_coupe'
  | 'fr_grand'
  | 'awd_hatch'
  | 'awd_rally'
  | 'rr_targa'
  | 'rr_classic';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface RawInputFrame {
  /** 0..1 forward throttle command. */
  throttle: number;
  /** 0..1 service brake command. */
  brake: number;
  /** -1 (right) .. +1 (left) raw steer command before speed curve. */
  steer: number;
  /** 0..1 handbrake command. */
  handbrake: number;
  /** -1..+1 relative or absolute mouse steering delta/position when scheme is mouse_steer. */
  mouseSteerNorm: number;
  /** Yaw/pitch offsets in radians when scheme is mouse_freelook. */
  freelookYaw: number;
  freelookPitch: number;
  /** True when the active input came from keyboard (enables speed-sensitive steering). */
  isDigitalSteer: boolean;
  /** Keyboard steering rate as a percentage. Omitted by stock v1 replays. */
  keyboardResponse?: number;
  /** Omitted by stock v1 inputs. Shared immutable preference object. */
  assists?: DriverSettings['assists'];
  /** Shift override: 0 = auto, -1 = down, +1 = up. */
  gearShiftRequest: -1 | 0 | 1;
}

export interface ProcessedInputFrame {
  throttle: number;
  brake: number;
  /** Wheel steering angle target in radians (+left, -right). */
  steerAngleRad: number;
  /** Normalized steering command (-1..+1) after curve + countersteer. */
  steerNorm: number;
  handbrake: number;
  absActive: boolean;
  tcsActive: boolean;
  countersteerRad: number;
  freelookYaw: number;
  freelookPitch: number;
}

export type MountainModel = 'gc8' | 'evo6' | 'r32' | 'ae86' | 'nsx';
export interface MountainSpec {
  readonly id: MountainModel;
  readonly version: number;
  readonly physics: number;
  readonly engine: 'boxer4' | 'inline4' | 'inline6' | 'v6';
  readonly position: 'front' | 'mid';
  readonly driven: 'all' | 'rear';
  readonly cylinders: 4 | 6;
  readonly cgHeightM: number;
  readonly frontWeight: number;
  readonly heightM: number;
  readonly tyreWidthM: number;
  readonly frontTyre?: {
    readonly radius: number;
    readonly width: number;
    readonly frontTrack: number;
    readonly rearTrack: number;
  };
}

export interface WheelSnapshot {
  /** Driveline request ahead of the contact patch and tyre limits. */
  driveTorqueNm?: number;
  index: WheelIndex;
  grounded: boolean;
  surface: SurfaceTag;
  compression: number; // 0 (droop) .. 1 (full bump)
  suspensionLength: number; // meters
  worldPos: Vec3;
  steerAngleRad: number;
  spinAngleRad: number;
  angularVelocity: number;
  slipAngleRad: number;
  slipRatio: number;
  /** Normalized combined tire utilization (0..1.5+). Feedback is computed separately. */
  gripUtilization: number;
  normalLoadN: number;
  lateralForceN: number;
  longitudinalForceN: number;
  contactNormal: Vec3;
}

export interface WeightTransferSnapshot {
  /** Physical pitch angle from weight transfer model (rad). */
  pitchRad: number;
  /** Physical roll angle from weight transfer model (rad). */
  rollRad: number;
  /** Visually exaggerated pitch for render mesh only (rad). */
  visualPitchRad: number;
  /** Visually exaggerated roll for render mesh only (rad). */
  visualRollRad: number;
  /** Longitudinal G-force (+accel forward, -braking). */
  longG: number;
  /** Lateral G-force (+left turn acceleration, -right). */
  latG: number;
}

export interface FallenPole {
  readonly id: string;
  readonly at: number;
  readonly dirX: number;
  readonly dirZ: number;
}
export interface PoleSnapshot {
  readonly fallen: readonly FallenPole[];
  readonly revision: number;
  readonly hitAt: number;
  readonly impulse: number;
}

export interface HybridTelemetry {
  engineKW: number;
  crankKW: number;
  frontKW: number;
  generatorKW: number;
  compressorKW: number;
  outputKW: number;
  governor: number;
  ventRad: number;
}

export interface ElectricTelemetry {
  motorRpm: number;
  motorKW: number;
  regenKW: number;
  serviceN: number;
  regenN: number;
  frictionN: number;
  energyKWh: number;
  capacityKWh: number;
  deliveredKWh: number;
  recoveredKWh: number;
  lossesKWh: number;
  opening: number;
  wingRad: number;
}

export interface TrackTelemetry {
  readonly hybrid?: Readonly<HybridTelemetry>;
  readonly electric?: Readonly<ElectricTelemetry>;
  boost: number;
  cylinders: number;
  frontDownN: number;
  rearDownN: number;
  dragN: number;
  axleFrontNm: number;
  axleRearNm: number;
  absMask: number;
  angularLimits: number;
}

export interface PenaltySnapshot {
  penalty?: 'outside' | 'wall' | 'rejoin' | undefined;
  penaltyTicks?: number;
}

export interface ImpactSample {
  vehicle: number;
  wall: number;
  fixture: number;
  cone: number;
}

export interface VehicleSnapshot extends PenaltySnapshot {
  mountain?: Readonly<MountainSpec> | undefined;
  frontTorqueShare?: number;
  track?: Readonly<TrackTelemetry>;
  readonly poles?: PoleSnapshot;
  tick: number;
  simTimeSec: number;
  position: Vec3;
  prevPosition: Vec3;
  rotation: Quat;
  prevRotation: Quat;
  linearVelocity: Vec3;
  angularVelocity: Vec3;
  speedMs: number;
  speedKmh: number;
  forwardSpeedMs: number;
  lateralSpeedMs: number;
  slipAngleDeg: number;
  yawRateRadS: number;
  gear: number; // -1 = R, 0 = N, positive = forward
  engineRpm: number;
  engineLoad: number; // 0..1
  /** Available forward pedal at the current torque, gearing and wheel loads. */
  tractionThrottle: number;
  /** Pedal limit before TCS at the most constrained driven tire, including the surface ahead. May exceed 1. */
  wheelThrottleLimit: number;
  maxRpm: number;
  drivetrain: DrivetrainType;
  drivingMode: DrivingMode;
  presetId: VehicleId;
  dominantSurface: SurfaceTag;
  tireCue: TireCue;
  maxGripUtilization: number; // 0..1.5+
  absActive: boolean;
  tcsActive: boolean;
  handbrakeActive: boolean;
  brakingLightsOn: boolean;
  reverseLightsOn: boolean;
  hazardLightsOn: boolean;
  autoStopActive: boolean;
  groundedWheels: number;
  uprightDot: number; // dot(chassisUp, worldUp): 1 = upright, <= 0 = inverted
  antiFlipTorqueActive: boolean;
  /** Per-pair peak impulse this tick, in N·s, before contact cooldowns. */
  readonly impact: ImpactSample;
  lastImpulseNs: number;
  totalCollisions: number;
  destructiblesHit: number;
  potholesHit: number;
  currentChunkCx: number;
  currentChunkCz: number;
  activeChunkCount: number;
  totalChunkCount: number;
  activeStaticColliders: number;
  totalStaticColliders: number;
  weightTransfer: WeightTransferSnapshot;
  steeringAngleRad: number;
  countersteerRad: number;
  freelookYaw: number;
  freelookPitch: number;
  /** Physical box position for Phase 0 stability verification. */
  testBoxPosition: Vec3;
  testBoxRotation: Quat;
  wheels: [WheelSnapshot, WheelSnapshot, WheelSnapshot, WheelSnapshot];
}

export interface CollisionEvent {
  readonly type: 'collision';
  tick: number;
  simTimeSec: number;
  impulseNs: number;
  worldPos: Vec3;
  targetId?: string | null;
  targetKind: 'wall' | 'curb' | 'cone' | 'ground' | 'npc';
  surface: SurfaceTag;
}

export interface SurfaceChangeEvent {
  readonly type: 'surface_change';
  tick: number;
  simTimeSec: number;
  previous: SurfaceTag;
  current: SurfaceTag;
}

export interface ShiftEvent {
  readonly type: 'shift';
  tick: number;
  simTimeSec: number;
  previousGear: number;
  currentGear: number;
}

export interface ResetEvent {
  readonly type: 'reset';
  tick: number;
  simTimeSec: number;
  reason: 'manual' | 'preset_change' | 'api_reset';
}

export type SimEvent =
  CollisionEvent | SurfaceChangeEvent | ShiftEvent | ResetEvent | Phase2SimEvent;

export interface RenderPerfStats {
  fps: number;
  frameMs: number;
  physicsMs: number;
  drawCalls: number;
  triangles: number;
  drsScale: number;
  backendName: string;
  jsHeapMb: number | null;
}

export interface HudSnapshot extends PenaltySnapshot {
  license: LicenseStage;
  onTitle: boolean;
  titleEntry: 'city' | 'track' | 'pass' | 'center' | 'drive' | 'garage';
  trophySelection: TrophySelection | null;
  collection: {
    readonly items: readonly Trophy[];
    readonly unavailable: boolean;
    readonly damaged: number;
  };
  mousePosition: number;
  frontWheelRad: number;
  speedKmh: number;
  gear: number;
  engineRpm: number;
  maxRpm: number;
  drivetrain: DrivetrainType;
  drivingMode: DrivingMode;
  presetId: VehicleId;
  presetName: string;
  surface: SurfaceTag;
  surfaceLabel: string;
  surfaceGrip: number;
  longG: number;
  latG: number;
  slipAngleDeg: number;
  tireCue: TireCue;
  maxGripUtilization: number;
  absActive: boolean;
  tcsActive: boolean;
  handbrakeActive: boolean;
  panel: 'garage' | 'pause' | 'settings' | 'backup' | 'credits' | 'trophies' | null;
  backup: {
    readonly current: Readonly<ProgressionState>;
    readonly previous: Readonly<ProgressionState> | null;
  } | null;
  unreadableSave: boolean;
  pointerLockLost: boolean;
  view: ViewPreferences;
  settings: DriverSettings;
  settingsTemporary: boolean;
  collisions: number;
  destructiblesHit: number;
  perf: RenderPerfStats;
  phase2?: Phase2HudSnapshot;
}
