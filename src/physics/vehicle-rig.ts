import { TrackDynamics, aerodynamicLoads, bumpForce } from './track-dynamics';
import { inRoad } from '../shared/street-border';
import { DrivingPenalty } from './driving-penalty';
import { MasonryContact } from './masonry-contact';
import { CircuitGrip } from './circuit-grip';
import { CircuitTerrain } from './circuit-terrain';
import { trackRotation, type Station } from '../shared/circuit/track';
import { driveLoadBlend, rollingGrip, tireCue } from '../shared/tire-feedback';
import {
  cornerSupport,
  rollingDemand,
  rollingSteer,
  rollingYawAcceleration,
  constrainRollingAxle,
  reverseSteer,
} from './rolling-grip';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  clamp,
  isFiniteNumber,
  lerp,
  radToDeg,
  sign,
  smoothstep,
  yawFromQuat,
  wrapAngleRad,
} from '../shared/math';
import {
  DRIVING_MODES,
  cloneVehiclePreset,
  wheelRadius,
  wheelHalfTrack,
  wheelMount,
  type DrivingMode,
  type VehiclePreset,
} from '../shared/presets';
import { SURFACES } from '../shared/surfaces';
import {
  FIXED_DT,
  MAX_PHYSICS_SPEED_MS,
  WHEEL_COUNT,
  type ProcessedInputFrame,
  type Quat,
  type RawInputFrame,
  type SurfaceTag,
  type Vec3,
  type VehicleSnapshot,
  type WheelIndex,
  type WheelSnapshot,
} from '../shared/types';
import { overlapsNpc } from '../shared/vehicle-clearance';
import type { WallDef, WorldLayout } from '../shared/world-layout';
import type { SimEventBus } from '../shared/events';
import { MAX_NPC_SLOTS, type NpcProxyTransform } from '../shared/phase2-types';
import {
  createDrivetrainState,
  availableDriveForce,
  stepDrivetrain,
  vectorRear,
  type DrivetrainOutput,
  type DrivetrainState,
} from './drivetrain';
import {
  createInputAssistState,
  stepInputAssist,
  straightStability,
  type InputAssistState,
} from './input-assist';
import {
  computeAntiRollForce,
  computeSuspensionForce,
  nextDriveLoad,
  stepWeightTransfer,
  type SuspensionForceResult,
  type WeightTransferState,
} from './suspension';
import { computeTireForces, type TireForceOutput } from './tire-model';
import { stepRigidWorld } from './rigid-step';
import { fixture } from '../shared/street-layout';
import { PoleContact, StreetContacts } from './street-contacts';
import { ChunkColliderManager } from './chunk-collider-manager';

const NEUTRAL_INPUT: Readonly<ProcessedInputFrame> = {
  throttle: 0,
  brake: 0,
  steerAngleRad: 0,
  steerNorm: 0,
  handbrake: 0,
  absActive: false,
  tcsActive: false,
  countersteerRad: 0,
  freelookYaw: 0,
  freelookPitch: 0,
};
const ZERO_VELOCITY = { x: 0, y: 0, z: 0 };
const AIR_DENSITY = 1.225;
const GRAVITY = 9.81;

interface ConeBodyEntry {
  body: RAPIER.RigidBody;
  colliderHandle: number;
  spawnX: number;
  spawnZ: number;
  hitCounted: boolean;
}

interface ColliderMeta {
  kind: 'ground' | 'wall' | 'curb' | 'cone' | 'chassis' | 'test_box' | 'npc';
  surface: SurfaceTag;
  npcSlot?: number;
  entrant?: number;
  pole?: PoleContact;
  prop?: WallDef;
}

interface NpcProxyBody {
  readonly targetRotation: Quat;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  npcId: number;
  mode: 'inactive' | 'kinematic' | 'dynamic';
}

// q and -q describe one pose, but a sign flip across a lane's yaw seam can
// make Rapier infer a violent kinematic spin. Keep the nearer representative.
// The previous target can alias out. A new occupant starts without history.
function writeYaw(out: Quat, yawRad: number, previous?: Readonly<Quat>): void {
  const y = Math.sin(yawRad * 0.5);
  const w = Math.cos(yawRad * 0.5);
  const flip = previous && y * previous.y + w * previous.w < 0;
  out.x = 0;
  out.y = flip ? -y : y;
  out.z = 0;
  out.w = flip ? -w : w;
}

function createZeroWheelSnapshot(index: WheelIndex): WheelSnapshot {
  return {
    index,
    grounded: false,
    surface: 'asphalt',
    compression: 0,
    suspensionLength: 0.4,
    worldPos: { x: 0, y: 0, z: 0 },
    steerAngleRad: 0,
    spinAngleRad: 0,
    angularVelocity: 0,
    slipAngleRad: 0,
    slipRatio: 0,
    gripUtilization: 0,
    driveTorqueNm: 0,
    normalLoadN: 0,
    lateralForceN: 0,
    longitudinalForceN: 0,
    contactNormal: { x: 0, y: 1, z: 0 },
  };
}

/**
 * Single-threaded Rapier WASM 4-wheel raycast vehicle physics rig.
 * Owns its Rapier world, colliders, destructible cones, and Phase 0 test box.
 * All per-tick vectors and outputs are pre-allocated to keep the 120Hz loop allocation-free.
 */
export class VehiclePhysicsRig {
  private readonly masonry?: MasonryContact;
  private dynamics: TrackDynamics | undefined;
  private readonly terrain?: CircuitTerrain;
  private readonly penalty?: DrivingPenalty;
  private readonly circuitGrip?: CircuitGrip;
  readonly limits = { speed: 0, vertical: 0, legacySpeed: 0, legacyVertical: 0 };
  private readonly world: RAPIER.World;
  private readonly eventQueue: RAPIER.EventQueue;
  private readonly layout: WorldLayout;
  private readonly eventBus: SimEventBus;
  private readonly colliderMeta: Map<number, ColliderMeta>;
  private readonly field: VehiclePhysicsRig[];
  readonly racingContact = { mask: 0, began: 0, impacts: 0 };
  private readonly lastContact = new Int32Array(8).fill(-100);
  private readonly cones: ConeBodyEntry[] = [];
  private readonly coneByCollider = new Map<number, ConeBodyEntry>();
  private readonly npcProxies: NpcProxyBody[] = [];
  private readonly streetContacts: StreetContacts;
  private readonly poleList: PoleContact[] = [];
  private breakLoss = 0;
  private solidImpact = false;
  private readonly chunkManager: ChunkColliderManager;
  private readonly potholeCooldowns: Float64Array;
  private potholesHit = 0;
  private wetRailGripMult = 1.0;
  private onNpcCollisionCb: ((npcId: number, impulseNs: number, exempt: boolean) => void) | null =
    null;
  private kinematicOverride = false;
  private curbStartSec = 0;
  private readonly curbInput: RawInputFrame = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: true,
    gearShiftRequest: 0,
  };
  private releasedSinceSnapshot = false;
  private hazardLightsOn = false;
  private autoStopActive = false;

  private chassisBody: RAPIER.RigidBody;
  private chassisCollider: RAPIER.Collider;
  private testBoxBody: RAPIER.RigidBody;
  private preset: VehiclePreset;
  private drivingMode: DrivingMode = 'Comfort';

  private drivetrainState: DrivetrainState;
  private inputAssistState: InputAssistState;
  private readonly weightState: WeightTransferState = {
    pitchRad: 0,
    rollRad: 0,
    visualPitchRad: 0,
    visualRollRad: 0,
    longG: 0,
    latG: 0,
  };

  // Wheel state and scratch buffers are reused across physics ticks.
  private readonly wheelPrevLengths = new Float64Array(WHEEL_COUNT);
  private readonly wheelCurrLengths = new Float64Array(WHEEL_COUNT);
  private readonly wheelCompressions = new Float64Array(WHEEL_COUNT);
  private readonly wheelGrounded = new Uint8Array(WHEEL_COUNT);
  private readonly wheelSpringForces = new Float64Array(WHEEL_COUNT);
  private readonly wheelDriveLoads = new Float64Array(WHEEL_COUNT);
  private readonly wheelSlipRatios = new Float64Array(WHEEL_COUNT);
  private readonly wheelSpinAngles = new Float64Array(WHEEL_COUNT);
  private readonly wheelAngularVels = new Float64Array(WHEEL_COUNT);
  private readonly wheelLocalX = new Float64Array(WHEEL_COUNT);
  private readonly wheelLocalZ = new Float64Array(WHEEL_COUNT);
  private readonly wheelAttachWorld: [Vec3, Vec3, Vec3, Vec3] = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  ];
  private readonly wheelContactPos: [Vec3, Vec3, Vec3, Vec3] = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  ];
  private readonly wheelContactNormal: [Vec3, Vec3, Vec3, Vec3] = [
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
  ];
  private readonly wheelSurfaces: [SurfaceTag, SurfaceTag, SurfaceTag, SurfaceTag] = [
    'asphalt',
    'asphalt',
    'asphalt',
    'asphalt',
  ];

  private readonly scratchRay: RAPIER.Ray;
  private readonly scratchProcessedInput: ProcessedInputFrame = { ...NEUTRAL_INPUT };
  private readonly scratchDriveOut: DrivetrainOutput = {
    frontLeftTorqueNm: 0,
    frontRightTorqueNm: 0,
    rearLeftTorqueNm: 0,
    rearRightTorqueNm: 0,
    engineBrakeRearExtraN: 0,
    tcsActive: false,
    shiftedFrom: 1,
    shiftedTo: 1,
  };
  private readonly scratchSuspOut: SuspensionForceResult = {
    springForceN: 0,
    compression: 0,
  };
  private readonly scratchTireOut: TireForceOutput = {
    lateralForceN: 0,
    longitudinalForceN: 0,
    gripUtilization: 0,
    effectiveMu: 1,
  };
  private readonly scratchVecA = { x: 0, y: 0, z: 0 };
  private readonly scratchVecB = { x: 0, y: 0, z: 0 };
  private readonly scratchRight = { x: 1, y: 0, z: 0 };
  private readonly scratchUp = { x: 0, y: 1, z: 0 };
  private readonly scratchForward = { x: 0, y: 0, z: -1 };
  private readonly scratchPrevLinVel = { x: 0, y: 0, z: 0 };
  private readonly scratchPointVel = { x: 0, y: 0, z: 0 };
  private readonly scratchImpulse = { x: 0, y: 0, z: 0 };
  private yawInertia = 0;
  private readonly rollingCorrection = { yaw: 0, side: 0 };
  private readonly scratchTorqueImpulse = { x: 0, y: 0, z: 0 };
  private readonly scratchWheelFwd = { x: 0, y: 0, z: -1 };
  private readonly scratchWheelRight = { x: 1, y: 0, z: 0 };
  private readonly scratchComWorld = { x: 0, y: 0, z: 0 };
  private readonly scratchRotQuat = { x: 0, y: 0, z: 0, w: 1 };
  private readonly scratchIdentityQuat = { x: 0, y: 0, z: 0, w: 1 };

  private lastDominantSurface: SurfaceTag = 'asphalt';
  private lastImpulseNs = 0;
  private totalCollisions = 0;
  private destructiblesHit = 0;
  private avgDrivenSlipRatio = 0;
  private maxLockSlipRatio = 0;
  private antiFlipActive = false;
  private distanceTraveledM = 0;
  private collisionCooldownSec = 0;
  private tick = 0;
  private simTimeSec = 0;

  readonly snapshot: VehicleSnapshot;

  constructor(
    layout: WorldLayout,
    preset: VehiclePreset,
    eventBus: SimEventBus,
    shared?: VehiclePhysicsRig,
  ) {
    if ((preset.track || preset.mountain) && !layout.circuit)
      throw new Error('Track specification requires a circuit');
    this.layout = layout;
    this.preset = cloneVehiclePreset(preset);
    this.eventBus = eventBus;
    if (
      shared &&
      (!layout.circuit || layout.circuit !== shared.layout.circuit || shared.field.length >= 8)
    )
      throw Error('Incompatible circuit grid');
    this.colliderMeta = shared?.colliderMeta ?? new Map();
    this.field = shared?.field ?? [];
    this.field.push(this);
    this.world = shared?.world ?? new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    this.world.timestep = FIXED_DT;
    if (layout.drivingRoads) this.penalty = new DrivingPenalty('city');
    if (layout.street) this.masonry = new MasonryContact(layout.walls, this.world);
    this.eventQueue = shared?.eventQueue ?? new RAPIER.EventQueue(true);
    this.scratchRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

    this.drivetrainState = createDrivetrainState(this.preset.drivetrain);
    this.inputAssistState = createInputAssistState();

    const staticBodies = this.buildStaticWorld();
    this.chunkManager = new ChunkColliderManager(
      layout.halfExtentM,
      layout.chunkSizeM,
      layout.gridCount,
      layout.chunks,
      staticBodies,
    );
    this.streetContacts = new StreetContacts(this.chunkManager, this.poleList);
    this.chunkManager.update(layout.spawnPos.x, layout.spawnPos.z, true);
    this.potholeCooldowns = new Float64Array(layout.potholes?.length ?? 0);
    if (layout.circuit) {
      this.circuitGrip = new CircuitGrip();
      this.penalty = new DrivingPenalty();
      this.terrain = new CircuitTerrain(
        this.world,
        layout.circuit,
        (handle, kind) => this.colliderMeta.set(handle, { kind, surface: 'asphalt' }),
        shared?.terrain,
      );
      this.terrain.center.index = layout.circuit.points.indexOf(layout.spawnPos as Station);
      this.terrain.update(layout.spawnPos.x, layout.spawnPos.z);
    } else this.createNpcProxyPool();
    this.syncRapierQueries();
    this.testBoxBody = this.createTestBox();
    if (this.terrain) this.testBoxBody.setEnabled(false);
    const { body, collider } = this.createChassisBody();
    this.chassisBody = body;
    this.chassisCollider = collider;
    this.updateWheelAnchorCoords();
    this.resetWheelBuffers();
    this.world.propagateModifiedBodyPositionsToColliders();
    this.syncRapierQueries();

    this.snapshot = this.createInitialSnapshot();
    this.syncSnapshot(FIXED_DT);
    this.snapshot.prevPosition.x = this.snapshot.position.x;
    this.snapshot.prevPosition.y = this.snapshot.position.y;
    this.snapshot.prevPosition.z = this.snapshot.position.z;
    this.snapshot.prevRotation.x = this.snapshot.rotation.x;
    this.snapshot.prevRotation.y = this.snapshot.rotation.y;
    this.snapshot.prevRotation.z = this.snapshot.rotation.z;
    this.snapshot.prevRotation.w = this.snapshot.rotation.w;
  }

  getPreset(): Readonly<VehiclePreset> {
    return this.preset;
  }

  getDrivingMode(): DrivingMode {
    return this.drivingMode;
  }

  setDrivingMode(mode: DrivingMode): void {
    this.drivingMode = mode;
  }

  applyPreset(preset: VehiclePreset, resetPose: boolean): void {
    if ((preset.track || preset.mountain) && !this.terrain)
      throw new Error('Track specification requires a circuit');
    this.preset = cloneVehiclePreset(preset);
    if (!resetPose || !preset.track)
      this.dynamics = preset.track ? new TrackDynamics(preset.track) : undefined;
    this.drivetrainState = createDrivetrainState(this.preset.drivetrain);
    this.updateWheelAnchorCoords();
    this.applyChassisMassAndCollider();
    // Tyre and steering impulses run before the next world step. A new
    // car must already have its own inertia. Circuit resets step at dt=0.
    if (!this.terrain) this.chassisBody.recomputeMassPropertiesFromColliders();
    if (resetPose) {
      this.reset('preset_change');
    } else {
      this.syncSnapshot(FIXED_DT);
    }
  }

  setHazardLights(on: boolean): void {
    this.hazardLightsOn = on;
  }

  setAutoStopActive(active: boolean): void {
    this.autoStopActive = active;
    this.snapshot.autoStopActive = active;
  }

  /** Applies tire compound wet/trolley-rail grip penalty multiplier (1.0 = all-season baseline). */
  setWetRailGripMult(mult: number): void {
    this.wetRailGripMult = clamp(mult, 0.5, 1.25);
  }

  setNpcCollisionHandler(
    cb: ((npcId: number, impulseNs: number, exempt: boolean) => void) | null,
  ): void {
    this.onNpcCollisionCb = cb;
  }

  /** Transitions chassis to Kinematic pose control for automated curb-stop alignment. */
  beginKinematicPose(x: number, y: number, z: number, yawRad: number): void {
    this.penalty?.reset();
    this.kinematicOverride = true;
    this.curbStartSec = this.simTimeSec;
    this.autoStopActive = true;
    this.hazardLightsOn = true;
    this.chassisBody.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.chassisBody.setLinvel(ZERO_VELOCITY, true);
    this.chassisBody.setAngvel(ZERO_VELOCITY, true);
    this.setKinematicPose(x, y, z, yawRad);
  }

  setKinematicPose(x: number, y: number, z: number, yawRad: number): void {
    if (!this.kinematicOverride) return;
    writeYaw(this.scratchRotQuat, yawRad, this.snapshot.rotation);
    // Settle the suspension before control returns to the driver.
    this.scratchVecA.x = x;
    this.scratchVecA.y = lerp(
      y,
      this.computeEquilibriumChassisY(),
      smoothstep(0, 0.5, this.simTimeSec - this.curbStartSec),
    );
    this.scratchVecA.z = z;
    this.chassisBody.setNextKinematicTranslation(this.scratchVecA);
    this.chassisBody.setNextKinematicRotation(this.scratchRotQuat);
  }

  endKinematicPose(): void {
    if (!this.kinematicOverride) return;
    this.kinematicOverride = false;
    this.autoStopActive = false;
    const eqY = this.computeEquilibriumChassisY();
    const pos = this.chassisBody.translation();
    this.chassisBody.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    pos.y = eqY;
    this.chassisBody.setTranslation(pos, true);
    this.chassisBody.setLinvel(ZERO_VELOCITY, true);
    this.chassisBody.setAngvel(ZERO_VELOCITY, true);
    this.chassisBody.resetForces(true);
    this.chassisBody.resetTorques(true);
    this.scratchPrevLinVel.x = 0;
    this.scratchPrevLinVel.y = 0;
    this.scratchPrevLinVel.z = 0;
    this.resetWheelBuffers(true);
    this.chassisBody.wakeUp();
    this.releasedSinceSnapshot = true;
  }

  /** Cleanly repositions the vehicle upright at equilibrium height with zero residual velocity. */
  teleportToPose(x: number, z: number, yawRad: number, station?: Station): void {
    this.kinematicOverride = false;
    this.autoStopActive = false;
    this.hazardLightsOn = false;
    const eqY = this.computeEquilibriumChassisY() + (station?.y ?? 0);
    if (station && this.terrain) {
      this.terrain.center.index = this.terrain.center.track.points.indexOf(station);
      this.terrain.update(x, z);
      Object.assign(this.scratchRotQuat, trackRotation(station));
    } else writeYaw(this.scratchRotQuat, yawRad);
    this.chassisBody.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.chassisBody.setTranslation({ x, y: eqY, z }, true);
    this.chassisBody.setRotation(this.scratchRotQuat, true);
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.resetForces(true);
    this.chassisBody.resetTorques(true);
    this.drivetrainState = createDrivetrainState(this.preset.drivetrain);
    this.inputAssistState = createInputAssistState();
    this.weightState.pitchRad = 0;
    this.weightState.rollRad = 0;
    this.weightState.visualPitchRad = 0;
    this.weightState.visualRollRad = 0;
    this.weightState.longG = 0;
    this.weightState.latG = 0;
    this.scratchPrevLinVel.x = 0;
    this.scratchPrevLinVel.y = 0;
    this.scratchPrevLinVel.z = 0;
    this.resetWheelBuffers();
    if (station || !this.terrain) {
      this.clearImpacts();
      this.collisionCooldownSec = 0;
      this.clearContactState();
    }
    // The road vibration phase and pothole cooldowns belong to the previous run.
    this.distanceTraveledM = 0;
    this.potholeCooldowns.fill(0);
    this.chunkManager.update(x, z, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    this.syncRapierQueries();
    this.syncSnapshot(FIXED_DT);
    this.snapshot.prevPosition.x = this.snapshot.position.x;
    this.snapshot.prevPosition.y = this.snapshot.position.y;
    this.snapshot.prevPosition.z = this.snapshot.position.z;
    this.snapshot.prevRotation.x = this.snapshot.rotation.x;
    this.snapshot.prevRotation.y = this.snapshot.rotation.y;
    this.snapshot.prevRotation.z = this.snapshot.rotation.z;
    this.snapshot.prevRotation.w = this.snapshot.rotation.w;
  }

  /**
   * Synchronizes the pre-allocated pool of hybrid NPC colliders (<=15m Kinematic, collided Dynamic).
   * Writes back dynamic poses directly into the proxy transforms so Traffic can stay decoupled from Rapier.
   */
  syncNpcProxies(proxies: readonly NpcProxyTransform[]): void {
    this.streetContacts.traffic = proxies;
    const count = Math.min(proxies.length, this.npcProxies.length);
    for (let i = 0; i < count; i += 1) {
      const p = proxies[i]!;
      const slot = this.npcProxies[i]!;
      if (!p.active || p.mode === 'math') {
        if (slot.mode !== 'inactive') {
          slot.mode = 'inactive';
          slot.npcId = -1;
          slot.body.setEnabled(false);
        }
        continue;
      }

      if (slot.npcId !== p.id || slot.mode !== p.mode) {
        // A respawn can place the two cars on top of each other. Wait
        // for actual clearance only when first enabling this proxy.
        const { position, rotation } = this.snapshot;
        if (
          p.mode === 'kinematic' &&
          overlapsNpc(position.x, position.z, yawFromQuat(rotation), this.preset, p, 0.02)
        ) {
          slot.body.setEnabled(false);
          slot.mode = 'inactive';
          slot.npcId = -1;
          continue;
        }
        slot.npcId = p.id;
        slot.body.setEnabled(true);
        slot.collider.setHalfExtents({ x: p.halfWidthM, y: p.halfHeightM, z: p.halfLengthM });
        writeYaw(slot.targetRotation, p.yawRad);
        slot.body.setBodyType(
          p.mode === 'dynamic'
            ? RAPIER.RigidBodyType.Dynamic
            : RAPIER.RigidBodyType.KinematicPositionBased,
          true,
        );
        slot.body.setTranslation(p, true);
        slot.body.setRotation(slot.targetRotation, true);
        slot.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        slot.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        slot.mode = p.mode === 'dynamic' ? 'dynamic' : 'kinematic';
        continue;
      }

      if (slot.mode === 'kinematic' && p.mode === 'kinematic') {
        writeYaw(slot.targetRotation, p.yawRad, slot.targetRotation);
        slot.body.setNextKinematicTranslation(p);
        slot.body.setNextKinematicRotation(slot.targetRotation);
      } else if (slot.mode === 'dynamic') {
        const pos = slot.body.translation();
        const rot = slot.body.rotation();
        const siny = 2 * (rot.w * rot.y + rot.z * rot.x);
        const cosy = 1 - 2 * (rot.y * rot.y + rot.x * rot.x);
        p.x = pos.x;
        p.y = pos.y;
        p.z = pos.z;
        p.yawRad = Math.atan2(siny, cosy);
      }
    }
    for (let i = count; i < this.npcProxies.length; i += 1) {
      const slot = this.npcProxies[i]!;
      if (slot.mode !== 'inactive') {
        slot.mode = 'inactive';
        slot.npcId = -1;
        slot.body.setEnabled(false);
      }
    }
  }

  /** Promotes a hybrid NPC proxy from Kinematic to Dynamic on collision and nudges it clear. */
  promoteNpcProxyToDynamic(npcId: number, pushX: number, pushZ: number): void {
    const playerPos = this.chassisBody.translation();
    for (let i = 0; i < this.npcProxies.length; i += 1) {
      const slot = this.npcProxies[i]!;
      if (slot.npcId === npcId && slot.mode === 'kinematic') {
        slot.mode = 'dynamic';
        const np = slot.body.translation();
        const dx = np.x - playerPos.x;
        const dz = np.z - playerPos.z;
        const len = Math.max(0.1, Math.hypot(dx, dz));
        slot.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
        slot.body.setTranslation(
          { x: np.x + (dx / len) * 0.25, y: np.y, z: np.z + (dz / len) * 0.25 },
          true,
        );
        slot.body.setLinvel(
          {
            x: clamp(pushX + (dx / len) * 1.8, -14, 14),
            y: 0.25,
            z: clamp(pushZ + (dz / len) * 1.8, -14, 14),
          },
          true,
        );
        slot.body.wakeUp();
        break;
      }
    }
  }

  reset(reason: 'manual' | 'preset_change' | 'api_reset' = 'manual'): void {
    this.kinematicOverride = false;
    this.autoStopActive = false;
    this.hazardLightsOn = false;
    this.chassisBody.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    for (const slot of this.npcProxies) {
      slot.mode = 'inactive';
      slot.npcId = -1;
      slot.body.setEnabled(false);
    }
    const { spawnPos, spawnYawRad, testBoxSpawnPos } = this.layout;
    if (this.terrain) {
      if (reason !== 'api_reset') Object.assign(this.scratchProcessedInput, NEUTRAL_INPUT);
      const start = spawnPos as Station;
      this.terrain.center.index = this.terrain.center.track.points.indexOf(start);
      this.terrain.update(start.x, start.z);
      Object.assign(this.scratchRotQuat, trackRotation(start));
    } else writeYaw(this.scratchRotQuat, spawnYawRad);

    const eqY = this.computeEquilibriumChassisY() + (this.terrain ? spawnPos.y : 0);
    this.chassisBody.setTranslation({ x: spawnPos.x, y: eqY, z: spawnPos.z }, true);
    this.chassisBody.setRotation(this.scratchRotQuat, true);
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.resetForces(true);
    this.chassisBody.resetTorques(true);

    this.testBoxBody.setTranslation(testBoxSpawnPos, true);
    this.testBoxBody.setRotation(this.scratchIdentityQuat, true);
    this.testBoxBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.testBoxBody.setAngvel({ x: 0, y: 0, z: 0 }, true);

    for (let i = 0; i < this.cones.length; i += 1) {
      const cone = this.cones[i];
      if (!cone) continue;
      cone.body.setTranslation({ x: cone.spawnX, y: 0.36, z: cone.spawnZ }, true);
      cone.body.setRotation(this.scratchIdentityQuat, true);
      cone.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      cone.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      cone.hitCounted = false;
    }

    this.drivetrainState = createDrivetrainState(this.preset.drivetrain);
    this.inputAssistState = createInputAssistState();
    this.weightState.pitchRad = 0;
    this.weightState.rollRad = 0;
    this.weightState.visualPitchRad = 0;
    this.weightState.visualRollRad = 0;
    this.weightState.longG = 0;
    this.weightState.latG = 0;

    this.resetWheelBuffers();

    this.scratchPrevLinVel.x = 0;
    this.scratchPrevLinVel.y = 0;
    this.scratchPrevLinVel.z = 0;
    this.lastDominantSurface = this.layout.baseSurface;
    this.clearImpacts();
    this.totalCollisions = 0;
    this.destructiblesHit = 0;
    this.streetContacts.reset();
    this.potholesHit = 0;
    this.potholeCooldowns.fill(0);
    this.antiFlipActive = false;
    this.distanceTraveledM = 0;
    this.collisionCooldownSec = 0;
    this.chunkManager.update(spawnPos.x, spawnPos.z, true);
    if (!this.terrain || reason === 'api_reset') this.clearContactState();
    if (reason === 'api_reset') {
      if (this.terrain) this.syncRapierQueries();
      this.tick = 0;
      this.simTimeSec = 0;
    }
    this.world.propagateModifiedBodyPositionsToColliders();
    // Complete broad-phase updates before the first suspension query of a retry.
    if (this.terrain && reason === 'api_reset') this.syncRapierQueries();
    this.syncSnapshot(FIXED_DT);
    this.snapshot.prevPosition.x = this.snapshot.position.x;
    this.snapshot.prevPosition.y = this.snapshot.position.y;
    this.snapshot.prevPosition.z = this.snapshot.position.z;
    this.snapshot.prevRotation.x = this.snapshot.rotation.x;
    this.snapshot.prevRotation.y = this.snapshot.rotation.y;
    this.snapshot.prevRotation.z = this.snapshot.rotation.z;
    this.snapshot.prevRotation.w = this.snapshot.rotation.w;
    this.eventBus.emitReset(this.tick, this.simTimeSec, reason);
  }

  /** Advances one 120 Hz tick. Rapier queries can still allocate JS wrappers. */
  step(rawInput: Readonly<RawInputFrame>, dt = FIXED_DT): void {
    this.prepare(rawInput, dt);
    if (this.kinematicOverride) return;
    stepRigidWorld(this.world, this.eventQueue);
    this.drainCollisionEvents();
    this.finish(dt);
  }

  // A staggered launch holds the second entrant off the live grid until
  // its own starting tick. Neither controller can move a running chassis.
  setOnGrid(enabled: boolean) {
    this.chassisBody.setEnabled(enabled);
  }

  // Each chassis samples the same pre-step scene. Integrate once for the field.
  stepField(inputs: readonly Readonly<RawInputFrame>[], waiting = -1) {
    const cars = this.field;
    if (cars.length !== inputs.length || !this.terrain) throw Error('Missing grid input');
    for (let i = 0; i < cars.length; i++) {
      if (i === waiting) continue;
      const car = cars[i]!;
      car.clearImpacts();
      car.racingContact.mask = car.racingContact.began = 0;
      car.prepare(inputs[i]!, FIXED_DT);
    }
    stepRigidWorld(this.world, this.eventQueue);
    this.eventQueue.drainContactForceEvents(this.fieldContact);
    for (let i = 0; i < cars.length; i++) if (i !== waiting) cars[i]!.finish(FIXED_DT);
  }

  private readonly fieldContact = (ev: RAPIER.TempContactForceEvent) => {
    const a = this.colliderMeta.get(ev.collider1())?.entrant;
    const b = this.colliderMeta.get(ev.collider2())?.entrant;
    if (a !== undefined && b !== undefined) {
      const impulse = ev.totalForceMagnitude() * FIXED_DT;
      this.field[a]!.touchCar(b, impulse);
      this.field[b]!.touchCar(a, impulse);
    } else if (a !== undefined) this.field[a]!.handleContactForce(ev);
    else if (b !== undefined) this.field[b]!.handleContactForce(ev);
  };

  private touchCar(other: number, impulse: number) {
    const impact = this.snapshot.impact;
    impact.vehicle = Math.max(impact.vehicle, impulse);
    const state = this.racingContact;
    state.mask |= 1 << other;
    const first = this.tick - this.lastContact[other]! > 8;
    this.lastContact[other] = this.tick;
    if (!first) return;
    state.began |= 1 << other;
    state.impacts++;
    this.totalCollisions++;
    this.lastImpulseNs = Math.max(this.lastImpulseNs, impulse);
    const p = this.snapshot.position;
    this.eventBus.emitCollision(
      this.tick,
      this.simTimeSec,
      impulse,
      p.x,
      p.y,
      p.z,
      'npc',
      this.lastDominantSurface,
    );
  }

  stage(index: number, lateral: number, speed: number, yaw = 0) {
    const point = this.layout.circuit?.points[index];
    if (!point || !this.terrain) throw Error('Invalid grid position');
    this.reset('api_reset');
    this.racingContact.began = this.racingContact.mask = this.racingContact.impacts = 0;
    this.lastContact.fill(-100);
    const x = point.x + point.rx * lateral,
      z = point.z + point.rz * lateral;
    this.terrain.center.index = index;
    this.terrain.update(x, z);
    this.chassisBody.setTranslation(
      { x, y: point.y + point.bank * lateral + this.computeEquilibriumChassisY(), z },
      true,
    );
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const rx = point.rx * c + point.rz * s,
      rz = point.rz * c - point.rx * s;
    this.chassisBody.setRotation(trackRotation({ ...point, rx, rz }), true);
    const m = speed / Math.hypot(1, point.grade);
    const velocity = { x: rz * m, y: point.grade * m, z: -rx * m };
    this.chassisBody.setLinvel(velocity, true);
    Object.assign(this.scratchPrevLinVel, velocity);
    for (let i = 0; i < 4; i++) this.wheelAngularVels[i] = speed / wheelRadius(this.preset, i);
    this.world.propagateModifiedBodyPositionsToColliders();
    this.syncRapierQueries();
    this.syncSnapshot(FIXED_DT);
    Object.assign(this.snapshot.prevPosition, this.snapshot.position);
    Object.assign(this.snapshot.prevRotation, this.snapshot.rotation);
  }

  private prepare(rawInput: Readonly<RawInputFrame>, dt: number): void {
    // Store previous pose for smooth render interpolation
    const prevPos = this.snapshot.prevPosition;
    const currPos = this.snapshot.position;
    prevPos.x = currPos.x;
    prevPos.y = currPos.y;
    prevPos.z = currPos.z;
    const prevRot = this.snapshot.prevRotation;
    const currRot = this.snapshot.rotation;
    prevRot.x = currRot.x;
    prevRot.y = currRot.y;
    prevRot.z = currRot.z;
    prevRot.w = currRot.w;

    if (this.collisionCooldownSec > 0) {
      this.collisionCooldownSec = Math.max(0, this.collisionCooldownSec - dt);
    }
    for (let i = 0; i < this.potholeCooldowns.length; i += 1) {
      const rem = this.potholeCooldowns[i] ?? 0;
      if (rem > 0) this.potholeCooldowns[i] = Math.max(0, rem - dt);
    }

    this.masonry?.update(currPos, this.chassisBody, this.world);
    if (this.kinematicOverride) {
      this.coastToIdle(rawInput, dt);
      stepRigidWorld(this.world, this.eventQueue);
      this.drainCollisionEvents();
      this.weightState.longG *= 0.85;
      this.weightState.latG *= 0.85;
      this.weightState.pitchRad *= 0.85;
      this.weightState.rollRad *= 0.85;
      this.weightState.visualPitchRad *= 0.85;
      this.weightState.visualRollRad *= 0.85;
      this.tick += 1;
      this.simTimeSec += dt;
      this.syncSnapshot(dt);
      return;
    }

    // The previous tick already read the four chassis values from WASM.
    // Releasing a curb stop moves the body after that read and zeros both velocities.
    const released = this.releasedSinceSnapshot;
    const pos = released ? this.chassisBody.translation() : currPos;
    const rot = released ? this.chassisBody.rotation() : currRot;
    const linvel = released ? this.chassisBody.linvel() : this.snapshot.linearVelocity;
    const angvel = released ? this.chassisBody.angvel() : this.snapshot.angularVelocity;

    // Zero-alloc 200m x 200m spatial chunk toggle (only switches bodies on boundary crossings)
    const chStats = (this.terrain ?? this.chunkManager).update(pos.x, pos.z);
    if (chStats.changed) {
      this.eventBus.emitChunkTransition(
        this.tick,
        this.simTimeSec,
        chStats.cx,
        chStats.cz,
        chStats.activeChunkCount,
        chStats.activeStaticColliders,
      );
    }

    this.computeChassisBasis(rot);
    const forwardSpeed = dot3(linvel, this.scratchForward);
    const lateralSpeed = dot3(linvel, this.scratchRight);
    const horizSpeed = Math.hypot(forwardSpeed, lateralSpeed);
    const race = this.dynamics;
    // Race tyres transition out of the parking constraint below 40 km/h.
    const grip = race ? 1 - smoothstep(4, 11, horizSpeed) : rollingGrip(horizSpeed);
    const chassisSlipRad = Math.atan2(lateralSpeed, Math.max(Math.abs(forwardSpeed), 1.5));

    this.distanceTraveledM += horizSpeed * dt;

    const modeParams = DRIVING_MODES[this.drivingMode];
    this.circuitGrip?.update(
      modeParams,
      rawInput.brake,
      rawInput.handbrake,
      forwardSpeed,
      this.snapshot.yawRateRadS,
      chassisSlipRad,
      dt,
    );
    const support = race
      ? 0
      : cornerSupport(
          forwardSpeed,
          this.inputAssistState.smoothedSteerNorm,
          rawInput.handbrake,
          chassisSlipRad,
        );
    const steeringGrip = Math.max(grip, support);
    const stiffness = 1 + 1.85 * support;
    const processed = stepInputAssist(
      this.inputAssistState,
      rawInput,
      this.preset.assist,
      modeParams,
      forwardSpeed,
      lateralSpeed,
      chassisSlipRad,
      this.maxLockSlipRatio,
      dt,
      this.scratchProcessedInput,
      (Math.abs(this.snapshot.wheels[0].slipAngleRad) +
        Math.abs(this.snapshot.wheels[1].slipAngleRad)) *
        0.5 *
        stiffness,
      this.snapshot.yawRateRadS,
    );

    this.penalty?.apply(processed, horizSpeed, forwardSpeed);
    const wheelbase = Math.max(this.preset.frontAxleZM + this.preset.rearAxleZM, 1.8);
    if (forwardSpeed < -0.1 && grip > 0) {
      const mu = this.surfaceGrip(this.lastDominantSurface) * this.preset.tire.peakMu;
      const angle = reverseSteer(processed.steerAngleRad, -forwardSpeed, wheelbase, mu);
      processed.steerAngleRad += grip * (angle - processed.steerAngleRad);
    }
    this.streetContacts.update(
      pos.x,
      pos.z,
      this.scratchForward.x,
      this.scratchForward.z,
      processed.freelookYaw,
      this.simTimeSec,
      dt,
    );
    const driveOut = stepDrivetrain(
      this.drivetrainState,
      this.preset.drivetrain,
      modeParams,
      processed.throttle,
      processed.brake,
      forwardSpeed,
      this.preset.wheelRadiusM,
      this.avgDrivenSlipRatio,
      rawInput.gearShiftRequest,
      dt,
      this.scratchDriveOut,
      this.preset.drivetrain.activeCenter
        ? Math.max(this.wheelSlipRatios[2]!, this.wheelSlipRatios[3]!)
        : 0,
    );
    if (race) {
      const input = race.input;
      input.speed = forwardSpeed;
      input.throttle = this.drivetrainState.gear < 0 ? processed.brake : processed.throttle;
      input.rpm = this.drivetrainState.engineRpm;
      input.brake = processed.brake;
      input.lateral = this.snapshot.yawRateRadS * forwardSpeed;
      input.traction = this.drivetrainState.tcsFactor;
      race.drive(this.preset, driveOut, dt);
    }
    if (this.preset.mountain?.id === 'evo6' && !processed.brake)
      vectorRear(
        driveOut,
        forwardSpeed,
        processed.steerAngleRad,
        dot3(angvel, this.scratchUp),
        wheelbase,
      );
    processed.tcsActive = driveOut.tcsActive;

    if (driveOut.shiftedFrom !== driveOut.shiftedTo) {
      this.eventBus.emitShift(this.tick, this.simTimeSec, driveOut.shiftedFrom, driveOut.shiftedTo);
    }

    // Center of mass in world space for lever-arm velocity evaluation
    const com = this.preset.comOffsetZM;
    const comY = this.preset.comOffsetYM;
    this.scratchComWorld.x = pos.x + this.scratchUp.x * comY + this.scratchForward.x * -com;
    this.scratchComWorld.y = pos.y + this.scratchUp.y * comY + this.scratchForward.y * -com;
    this.scratchComWorld.z = pos.z + this.scratchUp.z * comY + this.scratchForward.z * -com;

    // Step 1: Raycast all 4 wheels and compute suspension spring/damper forces
    this.terrain?.center.update(pos);
    this.castSuspensionRays(pos, dt, horizSpeed);

    const yawRate = dot3(angvel, this.scratchUp);
    const correction = this.rollingCorrection;
    correction.yaw = correction.side = 0;
    if (grip > 0.5 && this.wheelGrounded[2] && this.wheelGrounded[3]) {
      this.computePointVelocity(
        linvel,
        angvel,
        this.scratchComWorld,
        this.wheelContactPos[2],
        this.scratchPointVel,
      );
      constrainRollingAxle(
        this.preset,
        dot3(this.scratchPointVel, this.scratchForward) + yawRate * this.preset.halfTrackM,
        dot3(this.scratchPointVel, this.scratchRight),
        yawRate,
        smoothstep(0.5, 1, grip),
        dt,
        correction,
      );
      if (correction.yaw) this.applyYawImpulse(correction.yaw * this.yawInertia);
      if (correction.side) {
        const impulse = correction.side * this.preset.massKg;
        this.scratchImpulse.x = this.scratchRight.x * impulse;
        this.scratchImpulse.y = this.scratchRight.y * impulse;
        this.scratchImpulse.z = this.scratchRight.z * impulse;
        this.chassisBody.applyImpulse(this.scratchImpulse, true);
      }
    }

    // Step 2: Apply anti-roll bars and accumulate final wheel normal loads
    const frontArb = computeAntiRollForce(
      this.preset.suspension.antiRollFrontNm,
      this.wheelCompressions[0] ?? 0,
      this.wheelCompressions[1] ?? 0,
      this.preset.suspension.maxTravelM,
    );
    const rearArb = computeAntiRollForce(
      this.preset.suspension.antiRollRearNm,
      this.wheelCompressions[2] ?? 0,
      this.wheelCompressions[3] ?? 0,
      this.preset.suspension.maxTravelM,
    );

    let groundedCount = 0;
    let frontGripN = 0,
      rearGripN = 0;
    let wheelThrottleLimit = Infinity;
    const loadBlend = processed.brake || processed.handbrake ? 0 : driveLoadBlend(forwardSpeed);
    // Divide out TCS as well as the pedal. A torque cut is not extra grip.
    const drivePedal = processed.throttle * this.drivetrainState.tcsFactor;
    let drivenSlipAccum = 0;
    let drivenCount = 0;
    let maxLockSlip = 0;
    let rearSlip = 0;

    for (let i = 0; i < WHEEL_COUNT; i += 1) {
      const idx = i as WheelIndex;
      const wheelSnap = this.snapshot.wheels[idx];
      const wheelTorqueNm =
        i === 0
          ? driveOut.frontLeftTorqueNm
          : i === 1
            ? driveOut.frontRightTorqueNm
            : i === 2
              ? driveOut.rearLeftTorqueNm
              : driveOut.rearRightTorqueNm;

      wheelSnap.driveTorqueNm = wheelTorqueNm;
      if ((this.wheelGrounded[idx] ?? 0) === 0) {
        this.wheelDriveLoads[idx] = 0;
        wheelSnap.grounded = false;
        wheelSnap.compression = 0;
        wheelSnap.suspensionLength = this.preset.suspension.restLengthM;
        wheelSnap.normalLoadN = 0;
        wheelSnap.lateralForceN = 0;
        wheelSnap.longitudinalForceN = 0;
        wheelSnap.gripUtilization = 0;
        wheelSnap.slipAngleRad = 0;
        wheelSnap.slipRatio = 0;
        wheelSnap.steerAngleRad = i < 2 ? processed.steerAngleRad : 0;
        continue;
      }

      groundedCount += 1;
      const isFront = i < 2;
      const arbDelta = i === 0 ? frontArb : i === 1 ? -frontArb : i === 2 ? rearArb : -rearArb;
      // Analytical dynamic weight transfer keeps suspension springs calm while feeding authentic
      // dive/squat/body-roll grip balance directly into the Wide Slip Plateau tire model.
      const trackWidth = Math.max(this.preset.halfTrackM * 2, 1.2);
      const cgHeightM = race?.spec.cgHeightM ?? this.preset.mountain?.cgHeightM ?? 0.56;
      const longTransferN =
        ((this.preset.massKg * (this.weightState.longG * GRAVITY) * cgHeightM) / wheelbase) * 0.5;
      const latTransferN =
        ((this.preset.massKg * (this.weightState.latG * GRAVITY) * cgHeightM) / trackWidth) * 0.5;
      const isLeft = i === 0 || i === 2;
      // Left turn gives negative centripetal latG -> weight transfers to RIGHT wheels (+latTransferN sign).
      const wheelLongDelta = isFront ? -longTransferN : longTransferN;
      const wheelLatDelta = isLeft ? latTransferN : -latTransferN;
      const staticSuspN = Math.max(0, (this.wheelSpringForces[idx] ?? 0) + arbDelta);
      const tireNormalLoadN = clamp(
        staticSuspN + wheelLongDelta + wheelLatDelta,
        staticSuspN * 0.35,
        staticSuspN * 1.75,
      );

      const attach = this.wheelAttachWorld[idx];
      const contactNormal = this.wheelContactNormal[idx];
      // Push chassis upward along world/contact normal blend to stay crisp over curbs
      this.scratchImpulse.x = (contactNormal.x * 0.4 + this.scratchUp.x * 0.6) * staticSuspN * dt;
      this.scratchImpulse.y = (contactNormal.y * 0.4 + this.scratchUp.y * 0.6) * staticSuspN * dt;
      this.scratchImpulse.z = (contactNormal.z * 0.4 + this.scratchUp.z * 0.6) * staticSuspN * dt;
      this.chassisBody.applyImpulseAtPoint(this.scratchImpulse, attach, true);

      // Step 3: Compute wheel contact velocity & tire slip forces
      const contact = this.wheelContactPos[idx];
      this.computePointVelocity(
        linvel,
        angvel,
        this.scratchComWorld,
        contact,
        this.scratchPointVel,
      );

      // The cached chassis velocities predate the rolling impulses.
      if (correction.yaw || correction.side) {
        const side = correction.side + correction.yaw * (this.wheelLocalZ[idx]! - com);
        const along = correction.yaw * this.wheelLocalX[idx]!;
        this.scratchPointVel.x += side * this.scratchRight.x + along * this.scratchForward.x;
        this.scratchPointVel.y += side * this.scratchRight.y + along * this.scratchForward.y;
        this.scratchPointVel.z += side * this.scratchRight.z + along * this.scratchForward.z;
      }

      let wheelSteer = isFront ? processed.steerAngleRad : 0;
      if (isFront && steeringGrip > 0) {
        wheelSteer = rollingSteer(
          wheelSteer,
          dot3(this.scratchPointVel, this.scratchForward),
          dot3(this.scratchPointVel, this.scratchRight),
          this.preset.tire,
          steeringGrip,
          stiffness,
        );
      }
      const cosD = Math.cos(wheelSteer);
      const sinD = Math.sin(wheelSteer);
      // Wheel forward rotates chassis forward (-Z) CCW toward left (-X) when wheelSteer > 0
      this.scratchWheelFwd.x = this.scratchForward.x * cosD - this.scratchRight.x * sinD;
      this.scratchWheelFwd.y = this.scratchForward.y * cosD - this.scratchRight.y * sinD;
      this.scratchWheelFwd.z = this.scratchForward.z * cosD - this.scratchRight.z * sinD;
      normalize3(this.scratchWheelFwd);

      this.scratchWheelRight.x = this.scratchRight.x * cosD + this.scratchForward.x * sinD;
      this.scratchWheelRight.y = this.scratchRight.y * cosD + this.scratchForward.y * sinD;
      this.scratchWheelRight.z = this.scratchRight.z * cosD + this.scratchForward.z * sinD;
      normalize3(this.scratchWheelRight);

      if (this.terrain) {
        const f = this.scratchWheelFwd,
          r = this.scratchWheelRight,
          n = contactNormal;
        const lift = dot3(f, n);
        f.x -= lift * n.x;
        f.y -= lift * n.y;
        f.z -= lift * n.z;
        normalize3(f);
        r.x = f.y * n.z - f.z * n.y;
        r.y = f.z * n.x - f.x * n.z;
        r.z = f.x * n.y - f.y * n.x;
      }
      const vLong = dot3(this.scratchPointVel, this.scratchWheelFwd);
      const vLat = dot3(this.scratchPointVel, this.scratchWheelRight);
      const slipAngleRad = Math.atan2(vLat, Math.max(Math.abs(vLong), 1.35));

      if (!isFront && Math.abs(slipAngleRad) > Math.abs(rearSlip)) rearSlip = slipAngleRad;
      const surface = this.wheelSurfaces[idx];
      const surfaceDef = SURFACES[surface];
      const effSurfaceGrip = this.surfaceGrip(surface);
      // Only the estimate of powered slip needs a short load history.
      // Surface grip changes immediately. Tire forces below still use
      // this tick's actual load, even on the first bump after a landing.
      const load = nextDriveLoad(this.wheelDriveLoads[idx] ?? 0, tireNormalLoadN);
      this.wheelDriveLoads[idx] = load;
      const driveLoad =
        wheelTorqueNm > 0 && surfaceDef.bumpAmplitudeM > 0.003
          ? lerp(tireNormalLoadN, load, loadBlend)
          : tireNormalLoadN;
      const peakAvailableN = Math.max(driveLoad * this.preset.tire.peakMu * effSurfaceGrip, 250);
      const radius = wheelRadius(this.preset, i);
      const requested = wheelTorqueNm / Math.max(radius, 0.1);
      if (requested > 0) {
        let limit = (drivePedal * peakAvailableN) / requested;
        // The front tire encounters a slippery strip one wheelbase earlier.
        // Anticipate it in the pedal only. Wait for the rear to clear it
        // before adding power, even if the front is back on dry pavement.
        if (!isFront && loadBlend > 0) {
          const ahead = i === 2 ? 0 : 1;
          const nextSurface = this.wheelSurfaces[ahead];
          if (this.wheelGrounded[ahead] && nextSurface !== surface)
            limit *= Math.min(1, this.surfaceGrip(nextSurface) / effSurfaceGrip);
        }
        wheelThrottleLimit = Math.min(wheelThrottleLimit, limit);
      }
      if (isFront) frontGripN += peakAvailableN;
      else rearGripN += peakAvailableN;
      // Reserve torque for the requested turn, even where a rolling tire
      // must steer less to stay on the road.
      const driveForceN = availableDriveForce(
        requested,
        peakAvailableN,
        processed.steerNorm,
        isFront
          ? slipAngleRad * stiffness + (processed.steerAngleRad - wheelSteer) * sign(vLong)
          : slipAngleRad * stiffness,
        modeParams,
      );
      if (requested - driveForceN > peakAvailableN * 0.02) processed.tcsActive = true;
      const brakeBias = isFront ? this.preset.frontBrakeBias : 1.0 - this.preset.frontBrakeBias;
      const serviceBrakeN =
        this.drivetrainState.gear === -1
          ? processed.throttle * this.preset.brakeForceMaxN * brakeBias * 0.5
          : processed.brake * this.preset.brakeForceMaxN * brakeBias * 0.5;
      const handbrakeN = !isFront ? processed.handbrake * this.preset.handbrakeForceN * 0.5 : 0;
      const engineBrakeN = !isFront ? driveOut.engineBrakeRearExtraN * 0.5 : 0;
      const totalBrakeMag = serviceBrakeN + handbrakeN + engineBrakeN;

      // Low-speed smooth brake clamp prevents reverse overshoot when stopping
      const maxStopForce = (Math.abs(vLong) * (this.preset.massKg * 0.25)) / Math.max(dt, 1e-4);
      const appliedBrakeSign = Math.abs(vLong) > 0.08 ? -sign(vLong) : 0;
      const effectiveBrakeForce = appliedBrakeSign * Math.min(totalBrakeMag, maxStopForce * 1.15);
      const rollingRes =
        Math.abs(vLong) > 0.1
          ? -sign(vLong) * this.preset.rollingResistanceN * 0.25 * surfaceDef.rollingResistance
          : 0;
      const requestLongN = driveForceN + effectiveBrakeForce + rollingRes;
      let demandLongN = rollingDemand(requestLongN, peakAvailableN, grip);
      if (race) {
        demandLongN = race.limit(
          i,
          this.preset,
          tireNormalLoadN,
          effSurfaceGrip,
          slipAngleRad,
          requestLongN,
          serviceBrakeN,
          vLong,
          dt,
        );
      } else if (this.circuitGrip && this.drivetrainState.gear !== -1 && vLong > 0)
        demandLongN = this.circuitGrip.limit(
          demandLongN,
          peakAvailableN,
          serviceBrakeN,
          driveForceN,
        );
      if (Math.abs(requestLongN - demandLongN) > peakAvailableN * 0.02) {
        if (Math.abs(effectiveBrakeForce) > Math.abs(driveForceN)) processed.absActive = true;
        else processed.tcsActive = true;
      }

      const demandRatio = demandLongN / peakAvailableN;
      const absDemand = Math.abs(demandRatio);
      const plateauStart = this.preset.tire.slipRatioPlateauStart;
      // Below ~95% of peak available friction, slip stays in elastic grip range without false wheelspin.
      const slipRatio =
        absDemand <= 0.95
          ? demandRatio * (plateauStart / 0.95)
          : sign(demandRatio) * clamp(plateauStart + (absDemand - 0.95) * 0.72, 0, 1.2);
      this.wheelSlipRatios[idx] = slipRatio;

      // Restore the handbrake slide progressively outside the skills speed range.
      const handbrakeMuMult = !isFront && processed.handbrake > 0.25 ? 0.52 + 0.48 * grip : 1;
      const tireOut = computeTireForces(
        this.preset.tire,
        effSurfaceGrip * handbrakeMuMult,
        tireNormalLoadN,
        slipAngleRad,
        slipRatio,
        isFront,
        this.scratchTireOut,
        stiffness,
      );

      // Blend final longitudinal force with physical zero-velocity damping when stopped on brakes
      const stopClamp = Math.min(
        Math.abs(tireOut.longitudinalForceN),
        Math.abs(demandLongN) * 1.05,
      );
      let finalLongN =
        Math.abs(demandLongN) < Math.abs(tireOut.longitudinalForceN)
          ? demandLongN
          : sign(demandLongN) * stopClamp;

      // Prevent jittery braking crawl at very low speed
      if (
        this.drivetrainState.gear !== -1 &&
        processed.throttle < 0.02 &&
        (processed.brake > 0.1 || processed.handbrake > 0.1) &&
        Math.abs(vLong) < 0.25
      ) {
        finalLongN = ((-vLong * (this.preset.massKg * 0.25)) / Math.max(dt, 1e-4)) * 0.5;
      }

      if (race?.electric && serviceBrakeN > 0) {
        const service = Math.min(
          serviceBrakeN,
          Math.max(0, -sign(vLong) * (finalLongN - rollingRes) - handbrakeN - engineBrakeN),
        );
        const motor = this.preset.drivetrain;
        const split = isFront ? motor.frontTorqueSplit : 1 - motor.frontTorqueSplit;
        const limit =
          (motor.peakTorqueNm * motor.finalDriveRatio * split) / (2 * this.preset.wheelRadiusM);
        const hybrid = race.spec.hybrid;
        const regen = hybrid
          ? isFront
            ? (hybrid.frontTorqueNm * hybrid.frontRatio) / (2 * this.preset.wheelRadiusM)
            : 0
          : limit;
        race.electric.blend(service, vLong, dt, regen);
      }

      // Scale lateral force cleanly near standstill so parked cars don't buzz laterally
      const lowSpeedLatScale =
        Math.abs(vLong) >= 1.1 || Math.abs(vLat) >= 1.1
          ? 1
          : clamp(Math.hypot(vLong, vLat) / 1.1, 0, 1);
      const finalLatN = tireOut.lateralForceN * lowSpeedLatScale;

      this.scratchImpulse.x =
        (this.scratchWheelRight.x * finalLatN + this.scratchWheelFwd.x * finalLongN) * dt;
      this.scratchImpulse.y =
        (this.scratchWheelRight.y * finalLatN + this.scratchWheelFwd.y * finalLongN) * dt;
      this.scratchImpulse.z =
        (this.scratchWheelRight.z * finalLatN + this.scratchWheelFwd.z * finalLongN) * dt;

      // Apply lateral/longitudinal grip slightly above contact point (roll-center tuned for stable feel)
      this.scratchVecA.x = contact.x;
      this.scratchVecA.y = this.scratchComWorld.y + 0.04;
      this.scratchVecA.z = contact.z;
      this.chassisBody.applyImpulseAtPoint(this.scratchImpulse, this.scratchVecA, true);

      // Update wheel visual spin
      const spinOmega = vLong / Math.max(radius, 0.1);
      const extraSpin =
        driveForceN * slipRatio > 0
          ? sign(driveForceN) * 8 * Math.max(0, Math.abs(slipRatio) - plateauStart)
          : 0;
      const wheelOmega =
        !isFront && processed.handbrake > 0.5
          ? spinOmega * grip
          : spinOmega + extraSpin * (1 - grip);
      this.wheelAngularVels[idx] = wheelOmega;
      this.wheelSpinAngles[idx] = (this.wheelSpinAngles[idx] ?? 0) + wheelOmega * dt;

      // Track TCS & ABS feedback ratios
      const isDriven =
        (this.drivetrainState.frontShare > 0.05 && isFront) ||
        (this.drivetrainState.frontShare < 0.95 && !isFront);
      if (isDriven && slipRatio > 0) {
        drivenSlipAccum += slipRatio;
        drivenCount += 1;
      }
      if (slipRatio < 0 && -slipRatio > maxLockSlip) {
        maxLockSlip = -slipRatio;
      }

      // Write wheel telemetry directly into pre-allocated snapshot slot
      wheelSnap.grounded = true;
      wheelSnap.surface = this.wheelSurfaces[idx];
      wheelSnap.compression = this.wheelCompressions[idx] ?? 0;
      wheelSnap.suspensionLength = this.wheelCurrLengths[idx] ?? this.preset.suspension.restLengthM;
      wheelSnap.worldPos.x = contact.x;
      wheelSnap.worldPos.y = contact.y + radius;
      wheelSnap.worldPos.z = contact.z;
      wheelSnap.steerAngleRad = wheelSteer;
      wheelSnap.spinAngleRad = this.wheelSpinAngles[idx] ?? 0;
      wheelSnap.angularVelocity = wheelOmega;
      wheelSnap.slipAngleRad = slipAngleRad;
      wheelSnap.slipRatio = slipRatio;
      wheelSnap.gripUtilization = tireOut.gripUtilization;
      wheelSnap.normalLoadN = tireNormalLoadN;
      wheelSnap.lateralForceN = finalLatN;
      wheelSnap.longitudinalForceN = finalLongN;
      wheelSnap.contactNormal.x = contactNormal.x;
      wheelSnap.contactNormal.y = contactNormal.y;
      wheelSnap.contactNormal.z = contactNormal.z;
    }

    // Torque is split equally across each axle. Estimate its pedal budget
    // from both loads so unloading an inside wheel cannot cut all power.
    const perWheel = drivePedal * this.preset.wheelRadiusM * 0.94 * 0.5;
    this.snapshot.tractionThrottle = Math.min(
      1,
      driveOut.frontLeftTorqueNm > 0 ? (perWheel * frontGripN) / driveOut.frontLeftTorqueNm : 1,
      driveOut.rearLeftTorqueNm > 0 ? (perWheel * rearGripN) / driveOut.rearLeftTorqueNm : 1,
    );
    this.snapshot.wheelThrottleLimit = Number.isFinite(wheelThrottleLimit) ? wheelThrottleLimit : 1;
    this.avgDrivenSlipRatio = drivenCount > 0 ? drivenSlipAccum / drivenCount : 0;
    this.maxLockSlipRatio = maxLockSlip;

    // Step 4: Aerodynamic drag + subtle downforce
    const speedSq = linvel.x * linvel.x + linvel.y * linvel.y + linvel.z * linvel.z;
    const speedMag = Math.sqrt(speedSq);
    if (race) {
      aerodynamicLoads(race.spec, this.preset.dragAreaCdA, speedSq, race);
      this.applyAxleLoad(pos, this.preset.frontAxleZM, race.frontDownN * dt);
      this.applyAxleLoad(pos, -this.preset.rearAxleZM, race.rearDownN * dt);
    }
    if (speedMag > 0.1) {
      const dragN = race?.dragN ?? 0.5 * AIR_DENSITY * this.preset.dragAreaCdA * speedSq;
      const dragScale = (-dragN * dt) / speedMag;
      this.scratchImpulse.x = linvel.x * dragScale;
      this.scratchImpulse.y = linvel.y * dragScale;
      this.scratchImpulse.z = linvel.z * dragScale;
      this.chassisBody.applyImpulse(this.scratchImpulse, true);
    }
    if (!race && groundedCount >= 2 && horizSpeed > 5) {
      const downforceN = 0.18 * speedSq;
      this.scratchImpulse.x = 0;
      this.scratchImpulse.y = -downforceN * dt;
      this.scratchImpulse.z = 0;
      this.chassisBody.applyImpulse(this.scratchImpulse, true);
    }

    // Step 5: Driving mode yaw stability damping + lift-off oversteer cue
    if (groundedCount >= 2 && forwardSpeed > 3.5) {
      // Damp large digital slides, intervening earlier once the driver centres the wheel.
      const recoveryAssist =
        rawInput.isDigitalSteer && !rawInput.handbrake
          ? Math.max(
              rawInput.steer === 0 ? smoothstep(0.12, 0.35, Math.abs(chassisSlipRad)) : 0,
              smoothstep(0.28, 0.57, Math.abs(chassisSlipRad)),
            )
          : 0;
      const sliding = Math.abs(chassisSlipRad) > 0.04 || Math.abs(yawRate) > 0.8;
      let stability = 0;
      if (sliding) stability = Math.max(modeParams.stabilityStrength, recoveryAssist * 1.6);
      else if (grip < 1 && !rawInput.steer && !rawInput.handbrake && !rawInput.brake)
        stability = straightStability(processed.steerAngleRad, chassisSlipRad, yawRate, grip);
      const stabil = stability * ((rawInput.assists?.stability ?? 100) / 100);
      if (stabil > 0.01) {
        // When velocity points right of nose (+lateralSpeed), rear is sliding right (oversteer left),
        // so apply a restoring negative yaw torque (right) to realign the nose with travel.
        const yawCorrection =
          -sign(lateralSpeed) * Math.min(Math.abs(chassisSlipRad), 0.9) * stabil * 5200;
        const recovery =
          smoothstep(14, 23, forwardSpeed) *
          (1 - smoothstep(0, 0.03, yawRate * processed.steerAngleRad)) *
          6500;
        // Settle the small alternating yaw impulses from uneven wheel
        // loads while driving straight over a rough surface.
        const rough = sliding
          ? 0
          : smoothstep(0.002, 0.022, SURFACES[this.lastDominantSurface].bumpAmplitudeM);
        const rateDamp = -yawRate * stabil * (1350 + recovery + rough * this.yawInertia * 28);
        const totalYawTorque = clamp(yawCorrection + rateDamp, -6200, 6200);
        this.applyYawImpulse(totalYawTorque * dt);
      }
      // Subtle lift-off rotation for RR classic personality when turning off-throttle
      if (
        this.preset.mountain?.position !== 'mid' &&
        this.preset.drivetrain.liftOffOversteerFactor > 0.35 &&
        processed.throttle < 0.08 &&
        Math.abs(processed.steerAngleRad) > 0.03 &&
        forwardSpeed > 10
      ) {
        const liftTorque =
          sign(processed.steerAngleRad) *
          this.preset.drivetrain.liftOffOversteerFactor *
          Math.min((forwardSpeed - 10) / 18, 1) *
          1150;
        this.applyYawImpulse(liftTorque * dt);
      }
    }

    if (steeringGrip > 0 && groundedCount >= 2) {
      const acceleration = rollingYawAcceleration(
        forwardSpeed,
        lateralSpeed,
        processed.steerAngleRad,
        wheelbase,
        yawRate,
        rearSlip,
        grip,
        support,
      );
      if (acceleration) this.applyYawImpulse(acceleration * this.yawInertia * dt);
    }

    // Step 6: Anti-flip pitch/roll damping & restoring torque (prevents unfair curb flips)
    this.applyAntiFlipDamping(angvel, dt);
  }

  private finish(dt: number) {
    const race = this.dynamics;

    // Post-step hard safety clamps guard against Rapier depenetration spikes from dynamic collisions
    let postLinvel = this.chassisBody.linvel();
    if (this.penalty) {
      const roads = this.layout.drivingRoads;
      let inside = 0;
      for (let i = 0; i < 4; i++) {
        const w = this.snapshot.wheels[i]!;
        if (!w.grounded) continue;
        if (
          roads
            ? inRoad(roads, w.worldPos.x, w.worldPos.z, 0.35)
            : w.surface === 'asphalt' || w.surface === 'concrete'
        )
          inside++;
        if (inside >= (this.penalty.slowing ? 3 : 1)) break;
      }
      const retained = this.penalty.advance(
        inside,
        this.snapshot.speedMs,
        this.scratchProcessedInput.throttle > 0 ||
          Math.abs(this.scratchProcessedInput.steerNorm) > 0.05,
      );
      if (retained < 1) {
        postLinvel.x *= retained;
        postLinvel.z *= retained;
        this.chassisBody.setLinvel(postLinvel, true);
      }
    }
    let postSpeedMag = Math.hypot(postLinvel.x, postLinvel.y, postLinvel.z);
    // Pileups can launch a chassis vertically at less than the horizontal cap.
    const cap = race ? 135 : this.terrain ? 96 : MAX_PHYSICS_SPEED_MS;
    // Protect vertical velocity relative to the local tangent, including a crest launch.
    let slope = 0;
    if (this.terrain) {
      const center = this.terrain.center,
        p = center.track.points[center.index]!;
      slope =
        p.grade * (p.rz * postLinvel.x - p.rx * postLinvel.z) +
        p.bank * (p.rx * postLinvel.x + p.rz * postLinvel.z);
      if (postSpeedMag > MAX_PHYSICS_SPEED_MS) this.limits.legacySpeed++;
      if (postLinvel.y < -12 || postLinvel.y > 8) this.limits.legacyVertical++;
    }
    if (postSpeedMag > cap || postLinvel.y < slope - 12 || postLinvel.y > slope + 8) {
      if (postSpeedMag > cap) this.limits.speed++;
      if (postLinvel.y < slope - 12 || postLinvel.y > slope + 8) this.limits.vertical++;
      const s = postSpeedMag > cap ? cap / postSpeedMag : 1;
      this.scratchVecB.x = postLinvel.x * s;
      this.scratchVecB.y = clamp(postLinvel.y * s, slope * s - 12, slope * s + 8);
      this.scratchVecB.z = postLinvel.z * s;
      this.chassisBody.setLinvel(this.scratchVecB, true);
      postLinvel = this.chassisBody.linvel();
      postSpeedMag = Math.hypot(postLinvel.x, postLinvel.y, postLinvel.z);
    }
    let postAngvel = this.chassisBody.angvel();
    const postAngMag = Math.hypot(postAngvel.x, postAngvel.y, postAngvel.z);
    if (postAngMag > this.preset.maxAngularSpeedRadS) {
      if (race) race.angularLimits++;
      const s = this.preset.maxAngularSpeedRadS / postAngMag;
      this.scratchVecB.x = postAngvel.x * s;
      this.scratchVecB.y = postAngvel.y * s;
      this.scratchVecB.z = postAngvel.z * s;
      this.chassisBody.setAngvel(this.scratchVecB, true);
      postAngvel = this.chassisBody.angvel();
    }

    // Update accelerations & smoothed weight-transfer state
    const accelX = (postLinvel.x - this.scratchPrevLinVel.x) / Math.max(dt, 1e-4);
    const accelY = (postLinvel.y - this.scratchPrevLinVel.y) / Math.max(dt, 1e-4);
    const accelZ = (postLinvel.z - this.scratchPrevLinVel.z) / Math.max(dt, 1e-4);
    this.scratchPrevLinVel.x = postLinvel.x;
    this.scratchPrevLinVel.y = postLinvel.y;
    this.scratchPrevLinVel.z = postLinvel.z;

    const longAccel =
      accelX * this.scratchForward.x +
      accelY * this.scratchForward.y +
      accelZ * this.scratchForward.z;
    const latAccel =
      accelX * this.scratchRight.x + accelY * this.scratchRight.y + accelZ * this.scratchRight.z;
    stepWeightTransfer(this.weightState, this.preset.suspension, longAccel, latAccel, dt);

    this.tick += 1;
    this.simTimeSec += dt;
    this.syncSnapshot(dt, postLinvel, postAngvel, postSpeedMag);
  }

  dispose(): void {
    this.eventQueue.free();
    this.world.free();
  }

  // The curb manoeuvre owns the wheels. Let the drivetrain, steering and
  // camera settle under a released pedal instead of holding the last input.
  private coastToIdle(input: Readonly<RawInputFrame>, dt: number) {
    const mode = DRIVING_MODES[this.drivingMode];
    const speed = this.snapshot.forwardSpeedMs;
    this.curbInput.freelookYaw = input.freelookYaw;
    this.curbInput.freelookPitch = input.freelookPitch;
    stepInputAssist(
      this.inputAssistState,
      this.curbInput,
      this.preset.assist,
      mode,
      speed,
      0,
      0,
      0,
      dt,
      this.scratchProcessedInput,
    );
    stepDrivetrain(
      this.drivetrainState,
      this.preset.drivetrain,
      mode,
      0,
      0,
      speed,
      this.preset.wheelRadiusM,
      0,
      0,
      dt,
      this.scratchDriveOut,
    );
  }

  private syncKinematicWheels(pos: Readonly<Vec3>, rot: Readonly<Quat>, speed: number, dt: number) {
    const yaw = wrapAngleRad(yawFromQuat(rot) - yawFromQuat(this.snapshot.rotation));
    for (let i = 0; i < WHEEL_COUNT; i += 1) {
      const idx = i as WheelIndex;
      const wSnap = this.snapshot.wheels[idx];
      const lx = this.wheelLocalX[idx] ?? 0;
      const lz = this.wheelLocalZ[idx] ?? 0;
      wSnap.grounded = true;
      wSnap.worldPos.x = pos.x + this.scratchRight.x * lx + this.scratchForward.x * -lz;
      wSnap.worldPos.y = this.preset.wheelRadiusM;
      wSnap.worldPos.z = pos.z + this.scratchRight.z * lx + this.scratchForward.z * -lz;
      // Use the motion Rapier actually applied, including a blocked stop.
      // During a turn the outside wheel travels farther than the inside one.
      const omega = (speed + (yaw * lx) / dt) / this.preset.wheelRadiusM;
      this.wheelAngularVels[idx] = omega;
      wSnap.spinAngleRad += omega * dt;
      this.wheelSpinAngles[idx] = wSnap.spinAngleRad;
      wSnap.angularVelocity = omega;
      wSnap.steerAngleRad = i < 2 ? this.scratchProcessedInput.steerAngleRad : 0;
      wSnap.slipAngleRad = wSnap.slipRatio = 0;
      wSnap.longitudinalForceN = wSnap.lateralForceN = 0;
      wSnap.contactNormal.x = wSnap.contactNormal.z = 0;
      wSnap.contactNormal.y = 1;
      wSnap.gripUtilization = 0;
    }
  }

  private castSuspensionRays(
    pos: { x: number; y: number; z: number },
    dt: number,
    speed: number,
  ): void {
    const susp = this.preset.suspension;
    const track = this.preset.track;
    const rayDirX = -this.scratchUp.x;
    const rayDirY = -this.scratchUp.y;
    const rayDirZ = -this.scratchUp.z;

    this.scratchRay.dir.x = rayDirX;
    this.scratchRay.dir.y = rayDirY;
    this.scratchRay.dir.z = rayDirZ;

    for (let i = 0; i < WHEEL_COUNT; i += 1) {
      const idx = i as WheelIndex;
      const lx = this.wheelLocalX[idx] ?? 0;
      const lz = this.wheelLocalZ[idx] ?? 0;
      const radius = wheelRadius(this.preset, i);
      const maxRayLen = susp.restLengthM + radius;
      const ly = wheelMount(this.preset, i);

      const ax =
        pos.x + this.scratchRight.x * lx + this.scratchUp.x * ly + this.scratchForward.x * -lz;
      const ay =
        pos.y + this.scratchRight.y * lx + this.scratchUp.y * ly + this.scratchForward.y * -lz;
      const az =
        pos.z + this.scratchRight.z * lx + this.scratchUp.z * ly + this.scratchForward.z * -lz;

      const attach = this.wheelAttachWorld[idx];
      attach.x = ax;
      attach.y = ay;
      attach.z = az;

      this.scratchRay.origin.x = ax;
      this.scratchRay.origin.y = ay;
      this.scratchRay.origin.z = az;

      const hit = this.world.castRayAndGetNormal(
        this.scratchRay,
        maxRayLen,
        true,
        // Only the street and other static obstacles can support a wheel.
        // A kinematic car entering from the side must not act as a ramp.
        RAPIER.QueryFilterFlags.ONLY_FIXED,
        undefined,
        this.chassisCollider,
        this.chassisBody,
      );

      if (!hit) {
        this.wheelGrounded[idx] = 0;
        this.wheelPrevLengths[idx] = susp.restLengthM;
        this.wheelCurrLengths[idx] = susp.restLengthM;
        this.wheelCompressions[idx] = 0;
        this.wheelSpringForces[idx] = 0;
        continue;
      }

      const suspLen = Math.max(0.02, hit.timeOfImpact - radius);
      const prevLen = this.wheelPrevLengths[idx] ?? susp.restLengthM;
      this.wheelCurrLengths[idx] = suspLen;

      const cx = ax + rayDirX * hit.timeOfImpact;
      const cy = ay + rayDirY * hit.timeOfImpact;
      const cz = az + rayDirZ * hit.timeOfImpact;

      const contact = this.wheelContactPos[idx];
      contact.x = cx;
      contact.y = cy;
      contact.z = cz;

      const normal = this.wheelContactNormal[idx];
      normal.x = hit.normal.x;
      normal.y = hit.normal.y;
      normal.z = hit.normal.z;

      const surface = this.terrain?.surface(contact) ?? this.querySurfaceAt(cx, cz);
      this.wheelSurfaces[idx] = surface;
      const surfDef = SURFACES[surface];
      // Deterministic procedural micro-bump excitation for cobblestone/rail feel + chunked potholes
      let bump =
        Math.sin((cx + cz) * surfDef.bumpSpatialFreq * Math.PI * 2) *
        Math.cos(cx * surfDef.bumpSpatialFreq * 1.7 + this.distanceTraveledM * 0.5) *
        surfDef.bumpAmplitudeM;
      // Blend in the procedural vibration as the tire starts rolling.
      if (surfDef.bumpAmplitudeM > 0.003) bump *= smoothstep(0, 2, speed);
      bump += this.evaluatePotholeBump(cx, cy, cz);

      const suspOut = computeSuspensionForce(susp, suspLen, prevLen, dt, bump, this.scratchSuspOut);

      this.wheelGrounded[idx] = 1;
      this.wheelPrevLengths[idx] = suspLen;
      this.wheelCompressions[idx] = suspOut.compression;
      this.wheelSpringForces[idx] =
        suspOut.springForceN +
        (track ? bumpForce(suspOut.compression, susp.maxTravelM, track.bumpStopRate) : 0);
    }
  }

  private applyAxleLoad(pos: Readonly<Vec3>, arm: number, impulse: number) {
    const at = this.scratchVecA,
      force = this.scratchImpulse;
    at.x = pos.x + this.scratchForward.x * arm;
    at.y = pos.y + this.scratchForward.y * arm;
    at.z = pos.z + this.scratchForward.z * arm;
    force.x = -this.scratchUp.x * impulse;
    force.y = -this.scratchUp.y * impulse;
    force.z = -this.scratchUp.z * impulse;
    this.chassisBody.applyImpulseAtPoint(force, at, true);
  }

  private applyYawImpulse(impulse: number): void {
    this.scratchTorqueImpulse.x = this.scratchUp.x * impulse;
    this.scratchTorqueImpulse.y = this.scratchUp.y * impulse;
    this.scratchTorqueImpulse.z = this.scratchUp.z * impulse;
    this.chassisBody.applyTorqueImpulse(this.scratchTorqueImpulse, true);
  }

  private applyAntiFlipDamping(angvel: { x: number; y: number; z: number }, dt: number): void {
    const uprightDot = this.scratchUp.y;
    const rollRate = dot3(angvel, this.scratchForward);
    const pitchRate = dot3(angvel, this.scratchRight);
    const maxAng = this.preset.maxAngularSpeedRadS;

    // Cross(chassisUp, worldUp) = (-up.z, 0, +up.x) torques chassis back toward +Y upright.
    const axisX = -this.scratchUp.z;
    const axisZ = this.scratchUp.x;
    const tiltMag = Math.hypot(axisX, axisZ);

    this.antiFlipActive = false;
    let torqueX = 0;
    let torqueY = 0;
    let torqueZ = 0;

    if (uprightDot < 0.9 || Math.abs(rollRate) > 1.8 || Math.abs(pitchRate) > 1.8) {
      this.antiFlipActive = uprightDot < 0.85;
      const restore =
        this.preset.antiFlipStrength * this.preset.massKg * (uprightDot < 0.5 ? 2.4 : 1.0);
      torqueX += axisX * restore;
      torqueZ += axisZ * restore;
    }

    // Damp extreme roll/pitch angular velocity from curbs or wall glances
    const dampCoeff = this.preset.massKg * 1.65;
    if (Math.abs(rollRate) > 0.35 || tiltMag > 0.14) {
      torqueX += -this.scratchForward.x * rollRate * dampCoeff;
      torqueY += -this.scratchForward.y * rollRate * dampCoeff;
      torqueZ += -this.scratchForward.z * rollRate * dampCoeff;
    }
    if (Math.abs(pitchRate) > 0.35 || tiltMag > 0.18) {
      torqueX += -this.scratchRight.x * pitchRate * dampCoeff;
      torqueY += -this.scratchRight.y * pitchRate * dampCoeff;
      torqueZ += -this.scratchRight.z * pitchRate * dampCoeff;
    }

    if (torqueX !== 0 || torqueY !== 0 || torqueZ !== 0) {
      this.scratchTorqueImpulse.x = torqueX * dt;
      this.scratchTorqueImpulse.y = torqueY * dt;
      this.scratchTorqueImpulse.z = torqueZ * dt;
      this.chassisBody.applyTorqueImpulse(this.scratchTorqueImpulse, true);
    }

    // Hard safety cap prevents numerical angular blow-up after violent wall contacts
    const angSpeed = Math.hypot(angvel.x, angvel.y, angvel.z);
    if (angSpeed > maxAng) {
      if (this.dynamics) this.dynamics.angularLimits++;
      const s = maxAng / angSpeed;
      this.scratchVecB.x = angvel.x * s;
      this.scratchVecB.y = angvel.y * s;
      this.scratchVecB.z = angvel.z * s;
      this.chassisBody.setAngvel(this.scratchVecB, true);
    }
  }

  private clearImpacts() {
    this.lastImpulseNs = 0;
    const h = this.snapshot.impact;
    h.vehicle = h.wall = h.fixture = h.cone = 0;
  }

  private drainCollisionEvents(): void {
    this.clearImpacts();
    this.breakLoss = 0;
    this.solidImpact = false;
    this.eventQueue.drainContactForceEvents(this.handleContactForce);
    // Rapier solved a rigid stop. A sheared mast absorbs only a fraction of
    // that momentum. Keep the pre-impact heading and suspension motion.
    if (this.breakLoss > 0 && !this.solidImpact) {
      const v = this.snapshot.linearVelocity;
      const retained = Math.max(
        0,
        1 - this.breakLoss / (this.preset.massKg * Math.max(1, this.snapshot.speedMs)),
      );
      this.scratchVecB.x = v.x * retained;
      this.scratchVecB.y = v.y;
      this.scratchVecB.z = v.z * retained;
      this.chassisBody.setLinvel(this.scratchVecB, true);
      this.chassisBody.setAngvel(this.snapshot.angularVelocity, true);
    }
  }

  private readonly handleContactForce = (ev: RAPIER.TempContactForceEvent): void => {
    const chassisHandle = this.chassisCollider.handle;
    const h1 = ev.collider1();
    const h2 = ev.collider2();
    if (h1 !== chassisHandle && h2 !== chassisHandle) return;
    const otherHandle = h1 === chassisHandle ? h2 : h1;
    const meta = this.colliderMeta.get(otherHandle);
    if (!meta || meta.kind === 'ground') return;

    const impulse = ev.totalForceMagnitude() * FIXED_DT;
    const impact = this.snapshot.impact;
    if (meta.kind === 'npc' || meta.kind === 'chassis')
      impact.vehicle = Math.max(impact.vehicle, impulse);
    else if (meta.kind === 'cone') impact.cone = Math.max(impact.cone, impulse);
    else if (meta.prop || meta.pole || meta.kind === 'test_box')
      impact.fixture = Math.max(impact.fixture, impulse);
    else if (meta.kind === 'wall') impact.wall = Math.max(impact.wall, impulse);
    if (
      impulse > 220 &&
      !meta.pole &&
      (meta.kind === 'wall' || meta.kind === 'npc' || meta.kind === 'test_box')
    )
      this.solidImpact = true;
    if (this.penalty && meta.kind === 'wall' && !meta.pole && !meta.prop) {
      const normal = ev.maxForceDirection();
      const speed = Math.abs(dot3(this.snapshot.linearVelocity, normal));
      this.penalty.contact(Math.min(impulse / this.preset.massKg, speed + 0.01));
    }
    if (meta.pole) {
      const p = meta.pole;
      if (p.at >= 0 || this.kinematicOverride) return;
      if (this.streetContacts.isTouching(p.wall)) {
        if (impulse > 220) this.solidImpact = true;
        return;
      }
      // At the seam between the plinth and shaft the solver can report a
      // vertical or sideways normal first. Use incident radial momentum
      // at the confirmed contact, independent of manifold ordering.
      const v = this.snapshot.linearVelocity;
      const dx = p.wall.centerX - this.snapshot.position.x,
        dz = p.wall.centerZ - this.snapshot.position.z;
      const approach = (dx * v.x + dz * v.z) / Math.max(0.01, Math.hypot(dx, dz));
      const hit = Math.max(0, approach) * this.preset.massKg;
      if (hit < 220) return;
      const broken = this.streetContacts.impact(p, this.simTimeSec, hit, v.x, v.z);
      if (broken) {
        this.destructiblesHit++;
        this.breakLoss += Math.min(hit * 0.32, 7200);
      } else this.solidImpact = true;
      this.totalCollisions++;
      this.lastImpulseNs = Math.max(this.lastImpulseNs, hit);
      this.collisionCooldownSec = 0.08;
      this.eventBus.emitCollision(
        this.tick,
        this.simTimeSec,
        hit,
        p.wall.centerX,
        p.wall.heightM,
        p.wall.centerZ,
        'wall',
        this.lastDominantSurface,
        p.id,
      );
      return;
    }
    if (meta.kind === 'cone') {
      const cone = this.coneByCollider.get(otherHandle);
      if (cone && !cone.hitCounted && impulse > 15) {
        cone.hitCounted = true;
        this.destructiblesHit += 1;
      }
    }
    if (meta.kind === 'npc' && meta.npcSlot !== undefined) {
      const slot = this.npcProxies[meta.npcSlot];
      // Promote each new contact independently, even in a multi-car pileup.
      // A wreck already promoted to dynamic cannot bill the same impact twice.
      if (slot?.mode === 'kinematic' && slot.npcId >= 0 && impulse > 140) {
        const lin = this.chassisBody.linvel();
        const exempt = this.autoStopActive;
        if (!exempt) {
          this.totalCollisions += 1;
          this.lastImpulseNs = Math.max(this.lastImpulseNs, impulse);
          this.promoteNpcProxyToDynamic(slot.npcId, lin.x * 0.45, lin.z * 0.45);
          const pos = this.chassisBody.translation();
          this.eventBus.emitCollision(
            this.tick,
            this.simTimeSec,
            impulse,
            pos.x,
            pos.y,
            pos.z,
            'npc',
            this.lastDominantSurface,
          );
        }
        this.onNpcCollisionCb?.(slot.npcId, impulse, exempt);
      }
      return;
    }
    if (impulse > 220 && (meta.prop || this.collisionCooldownSec <= 0)) {
      if (meta.prop) {
        if (this.streetContacts.isTouching(meta.prop)) return;
        this.streetContacts.hold(meta.prop);
      }
      this.collisionCooldownSec = 0.08;
      this.totalCollisions += 1;
      this.lastImpulseNs = Math.max(this.lastImpulseNs, impulse);
      const pos = this.chassisBody.translation();
      this.eventBus.emitCollision(
        this.tick,
        this.simTimeSec,
        impulse,
        pos.x,
        pos.y,
        pos.z,
        meta.kind === 'wall' ? 'wall' : meta.kind === 'curb' ? 'curb' : 'cone',
        this.lastDominantSurface,
        meta.prop?.id,
      );
    }
  };

  private syncSnapshot(
    dt: number,
    linvel = this.chassisBody.linvel(),
    angvel = this.chassisBody.angvel(),
    speedMs = Math.hypot(linvel.x, linvel.y, linvel.z),
  ): void {
    const pos = this.chassisBody.translation();
    const rot = this.chassisBody.rotation();
    if (this.kinematicOverride && dt > 0) {
      // The offset centre of mass also moves when the body levels out.
      // The dash and traffic need the solved ground travel of the car.
      const from = this.snapshot.position;
      linvel.x = (pos.x - from.x) / dt;
      linvel.y = (pos.y - from.y) / dt;
      linvel.z = (pos.z - from.z) / dt;
      speedMs = Math.hypot(linvel.x, linvel.z);
    }

    // Zero-alloc 200m x 200m spatial chunk toggle (only switches bodies on boundary crossings)
    const chStats = (this.terrain ?? this.chunkManager).update(pos.x, pos.z);
    if (chStats.changed) {
      this.eventBus.emitChunkTransition(
        this.tick,
        this.simTimeSec,
        chStats.cx,
        chStats.cz,
        chStats.activeChunkCount,
        chStats.activeStaticColliders,
      );
    }

    this.computeChassisBasis(rot);
    const forwardSpeed = dot3(linvel, this.scratchForward);
    const lateralSpeed = dot3(linvel, this.scratchRight);
    if (this.kinematicOverride) this.syncKinematicWheels(pos, rot, forwardSpeed, dt);

    let groundedCount = 0;
    let maxGripUtil = 0;
    let special: SurfaceTag | undefined;
    let cobbleCount = 0;
    let railCount = 0;
    for (let i = 0; i < WHEEL_COUNT; i += 1) {
      const w = this.snapshot.wheels[i as WheelIndex];
      if (!w.grounded) continue;
      groundedCount += 1;
      if (w.gripUtilization > maxGripUtil) maxGripUtil = w.gripUtilization;
      if (
        this.terrain &&
        w.surface !== 'asphalt' &&
        (special === undefined ||
          SURFACES[special].gripMultiplier > SURFACES[w.surface].gripMultiplier)
      )
        special = w.surface;
      if (w.surface === 'cobblestone') cobbleCount += 1;
      if (w.surface === 'trolley_rail') railCount += 1;
    }

    const dominantSurface: SurfaceTag =
      special ??
      (railCount >= 2
        ? 'trolley_rail'
        : cobbleCount >= 2
          ? 'cobblestone'
          : railCount === 1 && groundedCount === 1
            ? 'trolley_rail'
            : cobbleCount === 1 && groundedCount === 1
              ? 'cobblestone'
              : this.layout.baseSurface);

    if (dominantSurface !== this.lastDominantSurface) {
      this.eventBus.emitSurfaceChange(
        this.tick,
        this.simTimeSec,
        this.lastDominantSurface,
        dominantSurface,
      );
      this.lastDominantSurface = dominantSurface;
    }

    const snap = this.snapshot;
    if (this.dynamics) snap.track = this.dynamics;
    else if (snap.track) delete snap.track;
    this.releasedSinceSnapshot = false;
    snap.tick = this.tick;
    snap.simTimeSec = this.simTimeSec;
    snap.position.x = isFiniteNumber(pos.x) ? pos.x : 0;
    snap.position.y = isFiniteNumber(pos.y) ? pos.y : 0;
    snap.position.z = isFiniteNumber(pos.z) ? pos.z : 0;
    snap.rotation.x = rot.x;
    snap.rotation.y = rot.y;
    snap.rotation.z = rot.z;
    snap.rotation.w = rot.w;
    snap.linearVelocity.x = linvel.x;
    snap.linearVelocity.y = linvel.y;
    snap.linearVelocity.z = linvel.z;
    snap.angularVelocity.x = angvel.x;
    snap.angularVelocity.y = angvel.y;
    snap.angularVelocity.z = angvel.z;
    snap.speedMs = speedMs;
    snap.speedKmh = speedMs * 3.6;
    snap.forwardSpeedMs = forwardSpeed;
    snap.lateralSpeedMs = lateralSpeed;
    snap.slipAngleDeg =
      Math.abs(forwardSpeed) > 1.2 ? radToDeg(Math.atan2(lateralSpeed, Math.abs(forwardSpeed))) : 0;
    snap.yawRateRadS = dot3(angvel, this.scratchUp);
    snap.gear = this.drivetrainState.gear;
    snap.engineRpm = this.drivetrainState.engineRpm;
    snap.engineLoad =
      this.drivetrainState.gear === -1
        ? this.scratchProcessedInput.brake
        : this.scratchProcessedInput.throttle;
    if (this.kinematicOverride || this.tick === 0) {
      snap.tractionThrottle = 1;
      snap.wheelThrottleLimit = 1;
    }
    snap.maxRpm = this.preset.drivetrain.maxRpm;
    snap.mountain = this.preset.mountain;
    snap.frontTorqueShare = this.drivetrainState.frontShare;
    snap.drivetrain = this.preset.drivetrain.type;
    snap.drivingMode = this.drivingMode;
    snap.presetId = this.preset.id;
    snap.dominantSurface = dominantSurface;
    snap.maxGripUtilization = maxGripUtil;
    snap.absActive = this.scratchProcessedInput.absActive;
    snap.tcsActive = this.scratchProcessedInput.tcsActive;
    snap.handbrakeActive = this.scratchProcessedInput.handbrake > 0.25;
    snap.brakingLightsOn =
      this.kinematicOverride || this.scratchProcessedInput.brake > 0.1 || snap.handbrakeActive;
    snap.reverseLightsOn = this.kinematicOverride
      ? forwardSpeed < -0.05
      : this.drivetrainState.gear === -1;
    snap.hazardLightsOn = this.hazardLightsOn;
    snap.autoStopActive = this.autoStopActive;
    if (this.penalty) {
      const p = this.penalty;
      snap.penalty =
        p.wallLimited && (!p.slowing || p.remaining > 60)
          ? 'wall'
          : p.slowing
            ? 'outside'
            : p.remaining
              ? 'rejoin'
              : undefined;
      snap.penaltyTicks = p.remaining;
    }
    snap.groundedWheels = groundedCount;
    snap.tireCue = tireCue(
      snap,
      this.drivetrainState.frontShare,
      this.preset.tire.slipRatioPlateauStart,
    );
    snap.uprightDot = this.scratchUp.y;
    snap.antiFlipTorqueActive = this.antiFlipActive;
    snap.lastImpulseNs = this.lastImpulseNs;
    snap.totalCollisions = this.totalCollisions;
    snap.destructiblesHit = this.destructiblesHit;
    snap.potholesHit = this.potholesHit;
    snap.currentChunkCx = chStats.cx;
    snap.currentChunkCz = chStats.cz;
    snap.activeChunkCount = chStats.activeChunkCount;
    snap.totalChunkCount = chStats.totalChunkCount;
    snap.activeStaticColliders = chStats.activeStaticColliders;
    snap.totalStaticColliders = chStats.totalStaticColliders;
    snap.weightTransfer.pitchRad = this.weightState.pitchRad;
    snap.weightTransfer.rollRad = this.weightState.rollRad;
    snap.weightTransfer.visualPitchRad = this.weightState.visualPitchRad;
    snap.weightTransfer.visualRollRad = this.weightState.visualRollRad;
    snap.weightTransfer.longG = this.weightState.longG;
    snap.weightTransfer.latG = this.weightState.latG;
    snap.steeringAngleRad = this.scratchProcessedInput.steerAngleRad;
    snap.countersteerRad = this.scratchProcessedInput.countersteerRad;
    snap.freelookYaw = this.scratchProcessedInput.freelookYaw;
    snap.freelookPitch = this.scratchProcessedInput.freelookPitch;

    const boxPos = this.testBoxBody.translation();
    const boxRot = this.testBoxBody.rotation();
    snap.testBoxPosition.x = boxPos.x;
    snap.testBoxPosition.y = boxPos.y;
    snap.testBoxPosition.z = boxPos.z;
    snap.testBoxRotation.x = boxRot.x;
    snap.testBoxRotation.y = boxRot.y;
    snap.testBoxRotation.z = boxRot.z;
    snap.testBoxRotation.w = boxRot.w;

    void dt;
  }

  private evaluatePotholeBump(cx: number, cy: number, cz: number): number {
    const potholes = this.layout.potholes;
    if (!potholes || potholes.length === 0) return 0;
    const chunks = this.layout.chunks;
    if (chunks && chunks.length > 0) {
      const active = this.chunkManager.getActiveChunkIndices();
      for (let i = 0; i < active.length; i += 1) {
        const ch = chunks[active[i]!];
        if (!ch || ch.potholeIndices.length === 0) continue;
        for (let j = 0; j < ch.potholeIndices.length; j += 1) {
          const idx = ch.potholeIndices[j]!;
          const ph = potholes[idx];
          if (!ph) continue;
          const dx = cx - ph.x;
          const dz = cz - ph.z;
          if (dx * dx + dz * dz <= ph.radiusM * ph.radiusM) {
            if ((this.potholeCooldowns[idx] ?? 0) <= 0) {
              this.potholeCooldowns[idx] = 0.75;
              this.potholesHit += 1;
              this.eventBus.emitPotholeHit(
                this.tick,
                this.simTimeSec,
                ph.id,
                clamp(ph.depthM / 0.06, 0.4, 1.5),
                cx,
                cy,
                cz,
              );
            }
            return -ph.depthM;
          }
        }
      }
      return 0;
    }
    for (let idx = 0; idx < potholes.length; idx += 1) {
      const ph = potholes[idx]!;
      const dx = cx - ph.x;
      const dz = cz - ph.z;
      if (dx * dx + dz * dz <= ph.radiusM * ph.radiusM) {
        if ((this.potholeCooldowns[idx] ?? 0) <= 0) {
          this.potholeCooldowns[idx] = 0.75;
          this.potholesHit += 1;
          this.eventBus.emitPotholeHit(
            this.tick,
            this.simTimeSec,
            ph.id,
            clamp(ph.depthM / 0.06, 0.4, 1.5),
            cx,
            cy,
            cz,
          );
        }
        return -ph.depthM;
      }
    }
    return 0;
  }

  private surfaceGrip(surface: SurfaceTag): number {
    const grip = SURFACES[surface].gripMultiplier;
    return surface === 'trolley_rail' ? grip * this.wetRailGripMult : grip;
  }

  private querySurfaceAt(x: number, z: number): SurfaceTag {
    for (let i = 0; i < this.layout.surfacePads.length; i += 1) {
      const pad = this.layout.surfacePads[i];
      if (!pad) continue;
      let dx = x - pad.centerX;
      let dz = z - pad.centerZ;
      if (pad.yawRad !== undefined && Math.abs(pad.yawRad) > 1e-4) {
        const c = Math.cos(-pad.yawRad);
        const s = Math.sin(-pad.yawRad);
        const rx = dx * c - dz * s;
        const rz = dx * s + dz * c;
        dx = rx;
        dz = rz;
      }
      if (Math.abs(dx) <= pad.halfWidthX && Math.abs(dz) <= pad.halfLengthZ) {
        return pad.surface;
      }
    }
    return this.layout.baseSurface;
  }

  private computeChassisBasis(q: { x: number; y: number; z: number; w: number }): void {
    const x = q.x;
    const y = q.y;
    const z = q.z;
    const w = q.w;
    // Local +X (right)
    this.scratchRight.x = 1 - 2 * (y * y + z * z);
    this.scratchRight.y = 2 * (x * y + z * w);
    this.scratchRight.z = 2 * (x * z - y * w);
    // Local +Y (up)
    this.scratchUp.x = 2 * (x * y - z * w);
    this.scratchUp.y = 1 - 2 * (x * x + z * z);
    this.scratchUp.z = 2 * (y * z + x * w);
    // Local -Z (forward)
    this.scratchForward.x = -(2 * (x * z + y * w));
    this.scratchForward.y = -(2 * (y * z - x * w));
    this.scratchForward.z = -(1 - 2 * (x * x + y * y));
  }

  private computePointVelocity(
    linvel: { x: number; y: number; z: number },
    angvel: { x: number; y: number; z: number },
    com: Vec3,
    point: Vec3,
    out: Vec3,
  ): void {
    const rx = point.x - com.x;
    const ry = point.y - com.y;
    const rz = point.z - com.z;
    out.x = linvel.x + (angvel.y * rz - angvel.z * ry);
    out.y = linvel.y + (angvel.z * rx - angvel.x * rz);
    out.z = linvel.z + (angvel.x * ry - angvel.y * rx);
  }

  private updateWheelAnchorCoords(): void {
    const p = this.preset;
    // 0: FL, 1: FR, 2: RL, 3: RR (negative Z is forward)
    this.wheelLocalX[0] = -wheelHalfTrack(p, 0);
    this.wheelLocalZ[0] = -p.frontAxleZM;
    this.wheelLocalX[1] = wheelHalfTrack(p, 1);
    this.wheelLocalZ[1] = -p.frontAxleZM;
    this.wheelLocalX[2] = -wheelHalfTrack(p, 2);
    this.wheelLocalZ[2] = p.rearAxleZM;
    this.wheelLocalX[3] = wheelHalfTrack(p, 3);
    this.wheelLocalZ[3] = p.rearAxleZM;
  }

  private syncRapierQueries(): void {
    // Stepping once with dt=0 indexes colliders and initializes mass properties without advancing time.
    const savedDt = this.world.timestep;
    this.world.timestep = 0;
    this.world.step();
    this.world.timestep = savedDt;
    this.eventQueue.clear();
  }

  private computeEquilibriumChassisY(): number {
    const p = this.preset;
    const eqComp = Math.min(
      p.suspension.maxTravelM * 0.85,
      (p.massKg * GRAVITY * 0.25) / Math.max(p.suspension.springRateNm, 1),
    );
    const wheelAttachLocalY =
      -p.halfHeightM + (p.track ? 0.28 + (p.track.frontDropM + p.track.rearDropM) * 0.5 : 0.08);
    return p.wheelRadiusM + (p.suspension.restLengthM - eqComp) - wheelAttachLocalY;
  }

  // The first display frame after recovery may precede the next fixed
  // step. Drop the old tyres, steering and impact from that frame.
  private clearContactState() {
    Object.assign(this.scratchProcessedInput, NEUTRAL_INPUT);
    for (const w of this.snapshot.wheels) Object.assign(w, createZeroWheelSnapshot(w.index));
  }

  private resetWheelBuffers(keepSpin = false): void {
    this.avgDrivenSlipRatio = 0;
    this.maxLockSlipRatio = 0;
    this.circuitGrip?.reset();
    this.penalty?.reset();
    if (this.preset.track) this.dynamics = new TrackDynamics(this.preset.track);
    const eqComp = Math.min(
      this.preset.suspension.maxTravelM * 0.85,
      (this.preset.massKg * GRAVITY * 0.25) / Math.max(this.preset.suspension.springRateNm, 1),
    );
    const eqLen = Math.max(0.05, this.preset.suspension.restLengthM - eqComp);
    for (let i = 0; i < WHEEL_COUNT; i += 1) {
      this.wheelPrevLengths[i] = eqLen;
      this.wheelCurrLengths[i] = eqLen;
      this.wheelCompressions[i] = eqComp / Math.max(this.preset.suspension.maxTravelM, 1e-4);
      this.wheelGrounded[i] = 0;
      this.wheelSpringForces[i] = 0;
      this.wheelDriveLoads[i] = 0;
      this.wheelSlipRatios[i] = 0;
      if (!keepSpin) this.wheelSpinAngles[i] = 0;
      this.wheelAngularVels[i] = 0;
      this.wheelSurfaces[i] = this.layout.baseSurface;
    }
  }

  private buildStaticWorld(): {
    buildings: RAPIER.RigidBody[];
    walls: RAPIER.RigidBody[];
    curbs: RAPIER.RigidBody[];
    landmarks: (RAPIER.RigidBody | null)[];
  } {
    const buildingBodies: RAPIER.RigidBody[] = [];
    const wallBodies: RAPIER.RigidBody[] = [];
    const curbBodies: RAPIER.RigidBody[] = [];
    const landmarkBodies: (RAPIER.RigidBody | null)[] = [];

    if (this.layout.circuit) return { buildings: [], walls: [], curbs: [], landmarks: [] };
    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const groundCol = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.layout.halfExtentM, 0.5, this.layout.halfExtentM)
        .setTranslation(0, -0.5, 0)
        .setFriction(0.9)
        .setRestitution(0.05),
      groundBody,
    );
    this.colliderMeta.set(groundCol.handle, {
      kind: 'ground',
      surface: this.layout.baseSurface,
    });

    for (const curb of this.layout.curbs) {
      const halfYaw = curb.yawRad * 0.5;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(curb.centerX, curb.heightM * 0.5, curb.centerZ)
          .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }),
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(curb.halfWidthX, curb.heightM * 0.5, curb.halfLengthZ)
          .setFriction(0.8)
          .setRestitution(0.05),
        body,
      );
      this.colliderMeta.set(col.handle, { kind: 'curb', surface: this.layout.baseSurface });
      curbBodies.push(body);
    }

    for (const wall of this.layout.walls) {
      const halfYaw = wall.yawRad * 0.5;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(wall.centerX, wall.heightM * 0.5, wall.centerZ)
          .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }),
      );
      const col = this.world.createCollider(
        (wall.fixture === 'tree'
          ? RAPIER.ColliderDesc.cylinder(wall.heightM / 2, wall.halfWidthX)
          : RAPIER.ColliderDesc.cuboid(wall.halfWidthX, wall.heightM * 0.5, wall.halfLengthZ)
        )
          .setFriction(0.35)
          .setRestitution(0.15),
        body,
      );
      const meta: ColliderMeta = { kind: 'wall', surface: this.layout.baseSurface };
      if (wall.fixture === 'signal' || wall.fixture === 'lamp') {
        const pole = new PoleContact(wall, wallBodies.length);
        meta.pole = pole;
        this.poleList.push(pole);
        const halfWidth =
          (wall.fixture === 'signal' ? fixture.signalShaft : fixture.lampShaft) * 0.5;
        const shaft = this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(halfWidth, 1.4, halfWidth)
            .setTranslation(0, wall.heightM / 2 + 1.4, 0)
            .setFriction(0.35)
            .setRestitution(0.12),
          body,
        );
        this.colliderMeta.set(shaft.handle, meta);
      } else if (wall.fixture === 'tree' || wall.fixture === 'bench') {
        meta.prop = wall;
      }
      this.colliderMeta.set(col.handle, meta);
      wallBodies.push(body);
    }

    if (this.layout.buildings) {
      for (const b of this.layout.buildings) {
        const halfYaw = (b.yawRad ?? 0) * 0.5;
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(b.centerX, b.heightM * 0.5, b.centerZ)
            .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }),
        );
        const col = this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(b.halfWidthX, b.heightM * 0.5, b.halfLengthZ)
            .setFriction(0.32)
            .setRestitution(0.1),
          body,
        );
        this.colliderMeta.set(col.handle, { kind: 'wall', surface: this.layout.baseSurface });
        buildingBodies.push(body);
      }
    }

    if (this.layout.landmarks) {
      for (const lm of this.layout.landmarks) {
        if (!lm.hasCollider) {
          landmarkBodies.push(null);
          continue;
        }
        const halfYaw = lm.yawRad * 0.5;
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(lm.x, lm.heightM * 0.5, lm.z)
            .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }),
        );
        const col = this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(lm.halfWidthX, lm.heightM * 0.5, lm.halfLengthZ)
            .setFriction(0.32)
            .setRestitution(0.1),
          body,
        );
        this.colliderMeta.set(col.handle, { kind: 'wall', surface: this.layout.baseSurface });
        landmarkBodies.push(body);
      }
    }

    for (const cone of this.layout.cones) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(cone.x, 0.36, cone.z)
          .setLinearDamping(0.45)
          .setAngularDamping(0.65),
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.36, 0.2).setMass(2.2).setFriction(0.65).setRestitution(0.25),
        body,
      );
      this.colliderMeta.set(col.handle, { kind: 'cone', surface: this.layout.baseSurface });
      const entry: ConeBodyEntry = {
        body,
        colliderHandle: col.handle,
        spawnX: cone.x,
        spawnZ: cone.z,
        hitCounted: false,
      };
      this.cones.push(entry);
      this.coneByCollider.set(col.handle, entry);
    }

    return {
      buildings: buildingBodies,
      walls: wallBodies,
      curbs: curbBodies,
      landmarks: landmarkBodies,
    };
  }

  private createNpcProxyPool(): void {
    for (let i = 0; i < MAX_NPC_SLOTS; i += 1) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(0, -100, 0)
          .setLinearDamping(1.1)
          .enabledRotations(false, true, false)
          .setAngularDamping(1.4)
          .setEnabled(false),
      );
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.92, 0.74, 2.15)
          .setMass(1150)
          // Wrecks stay physical in view. Let their wheels roll when pushed
          // instead of pinning a car against a high-friction road surface.
          .setFriction(0.16)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(0.18),
        body,
      );
      this.colliderMeta.set(collider.handle, {
        kind: 'npc',
        surface: this.layout.baseSurface,
        npcSlot: i,
      });
      this.npcProxies.push({
        targetRotation: { x: 0, y: 0, z: 0, w: 1 },
        body,
        collider,
        npcId: -1,
        mode: 'inactive',
      });
    }
  }

  private createTestBox(): RAPIER.RigidBody {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(
          this.layout.testBoxSpawnPos.x,
          this.layout.testBoxSpawnPos.y,
          this.layout.testBoxSpawnPos.z,
        )
        .setLinearDamping(0.1)
        .setAngularDamping(0.15),
    );
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setMass(35).setFriction(0.7).setRestitution(0.25),
      body,
    );
    this.colliderMeta.set(col.handle, { kind: 'test_box', surface: this.layout.baseSurface });
    return body;
  }

  private createChassisBody(): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const p = this.preset;
    const halfYaw = this.layout.spawnYawRad * 0.5;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(
          this.layout.spawnPos.x,
          this.computeEquilibriumChassisY() + (this.terrain ? this.layout.spawnPos.y : 0),
          this.layout.spawnPos.z,
        )
        .setRotation(
          this.terrain
            ? trackRotation(this.layout.spawnPos as Station)
            : { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) },
        )
        .setCcdEnabled(true)
        .setLinearDamping(0.04)
        .setAngularDamping(0.12),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(p.halfWidthM, p.halfHeightM, p.halfLengthM)
        .setDensity(0)
        .setFriction(0.2)
        .setRestitution(0.12)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS),
      body,
    );
    this.colliderMeta.set(collider.handle, {
      kind: 'chassis',
      surface: this.layout.baseSurface,
      entrant: this.field.length - 1,
    });
    this.chassisBody = body;
    this.chassisCollider = collider;
    this.applyChassisMassAndCollider();
    return { body, collider };
  }

  private applyChassisMassAndCollider(): void {
    const p = this.preset;
    // The measured drag area and rolling resistance already cover coast-down.
    this.chassisBody.setLinearDamping(p.track || p.mountain ? 0 : 0.04);
    this.chassisCollider.setContactSkin(p.track ? 0.005 : 0);
    const m = p.massKg;
    const w = p.halfWidthM * 2;
    const h = p.halfHeightM * 2;
    const l = p.halfLengthM * 2;
    // Slightly elevated pitch/roll inertia resists jitter while preserving crisp yaw response
    const ixx = (m / 12) * (h * h + l * l) * 1.12;
    this.yawInertia = (m / 12) * (w * w + l * l) * 0.95;
    const izz = (m / 12) * (w * w + h * h) * 1.2;
    this.chassisBody.setAdditionalMassProperties(
      m,
      { x: 0, y: p.comOffsetYM, z: p.comOffsetZM },
      { x: ixx, y: this.yawInertia, z: izz },
      this.scratchIdentityQuat,
      true,
    );
    this.chassisCollider.setHalfExtents({
      x: p.halfWidthM,
      y: p.halfHeightM,
      z: p.halfLengthM,
    });
  }

  private createInitialSnapshot(): VehicleSnapshot {
    return {
      tick: 0,
      simTimeSec: 0,
      position: { x: this.layout.spawnPos.x, y: this.layout.spawnPos.y, z: this.layout.spawnPos.z },
      prevPosition: {
        x: this.layout.spawnPos.x,
        y: this.layout.spawnPos.y,
        z: this.layout.spawnPos.z,
      },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      prevRotation: { x: 0, y: 0, z: 0, w: 1 },
      linearVelocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      speedMs: 0,
      speedKmh: 0,
      forwardSpeedMs: 0,
      lateralSpeedMs: 0,
      slipAngleDeg: 0,
      yawRateRadS: 0,
      gear: 1,
      engineRpm: this.preset.drivetrain.idleRpm,
      engineLoad: 0,
      tractionThrottle: 1,
      wheelThrottleLimit: 1,
      maxRpm: this.preset.drivetrain.maxRpm,
      drivetrain: this.preset.drivetrain.type,
      drivingMode: this.drivingMode,
      presetId: this.preset.id,
      dominantSurface: this.layout.baseSurface,
      tireCue: 'quiet',
      maxGripUtilization: 0,
      absActive: false,
      tcsActive: false,
      handbrakeActive: false,
      brakingLightsOn: false,
      reverseLightsOn: false,
      hazardLightsOn: false,
      autoStopActive: false,
      groundedWheels: 0,
      uprightDot: 1,
      antiFlipTorqueActive: false,
      impact: { vehicle: 0, wall: 0, fixture: 0, cone: 0 },
      lastImpulseNs: 0,
      totalCollisions: 0,
      destructiblesHit: 0,
      poles: this.streetContacts.snapshot,
      potholesHit: 0,
      currentChunkCx: 0,
      currentChunkCz: 0,
      activeChunkCount: 1,
      totalChunkCount: 1,
      activeStaticColliders: 0,
      totalStaticColliders: 0,
      weightTransfer: {
        pitchRad: 0,
        rollRad: 0,
        visualPitchRad: 0,
        visualRollRad: 0,
        longG: 0,
        latG: 0,
      },
      steeringAngleRad: 0,
      countersteerRad: 0,
      freelookYaw: 0,
      freelookPitch: 0,
      testBoxPosition: { ...this.layout.testBoxSpawnPos },
      testBoxRotation: { x: 0, y: 0, z: 0, w: 1 },
      wheels: [
        createZeroWheelSnapshot(0),
        createZeroWheelSnapshot(1),
        createZeroWheelSnapshot(2),
        createZeroWheelSnapshot(3),
      ],
    };
  }

  /** Reads cone dynamic poses for the renderer without heap allocations in steady state. */
  syncConePoses(outPositions: Float32Array, outRotations: Float32Array): number {
    const count = this.cones.length;
    for (let i = 0; i < count; i += 1) {
      const cone = this.cones[i];
      if (!cone) continue;
      const p = cone.body.translation();
      const r = cone.body.rotation();
      const pBase = i * 3;
      const rBase = i * 4;
      outPositions[pBase] = p.x;
      outPositions[pBase + 1] = p.y;
      outPositions[pBase + 2] = p.z;
      outRotations[rBase] = r.x;
      outRotations[rBase + 1] = r.y;
      outRotations[rBase + 2] = r.z;
      outRotations[rBase + 3] = r.w;
    }
    return count;
  }

  getConeCount(): number {
    return this.cones.length;
  }
}

function dot3(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize3(v: { x: number; y: number; z: number }): void {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len > 1e-6) {
    v.x /= len;
    v.y /= len;
    v.z /= len;
  }
}
