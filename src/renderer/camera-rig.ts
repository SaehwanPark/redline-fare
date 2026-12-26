import * as THREE from 'three';
import { clamp01, expDamp, lerp } from '../shared/math';
import { SURFACES } from '../shared/surfaces';
import type { VehicleSnapshot } from '../shared/types';
import { chaseProfile } from './chase-profile';
import type { ChaseClearance } from './chase-clearance';
import type { VehiclePreset } from '../shared/presets';
import { NearChase } from './near-chase';
import { HoodCamera } from './hood-camera';

/**
 * Velocity-aligned chase camera with speed-linked FOV,
 * surface micro-shake, and return-to-center mouse freelook. Zero allocations per frame.
 */
export class ChaseCameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private smoothedYaw = 0;
  private readonly lastTarget = new THREE.Vector3();
  private readonly travel = new THREE.Vector3();
  private currentPos = new THREE.Vector3(0, 4.2, 90);
  private currentLook = new THREE.Vector3(0, 1.0, 80);
  private targetPos = new THREE.Vector3();
  private targetLook = new THREE.Vector3();
  private carForward = new THREE.Vector3(0, 0, -1);
  private tempQuat = new THREE.Quaternion();
  private readonly hood = new HoodCamera();
  private readonly motion =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  reduceMotion = false;

  get reduced() {
    return this.reduceMotion || (this.motion?.matches ?? false);
  }
  private shakePhase = 0;
  private initialized = false;
  private framing?: NearChase;
  private far = false;

  setVehicle(preset: Readonly<VehiclePreset>) {
    this.framing = new NearChase(preset);
    this.initialized = false;
  }

  setFarChase(far: boolean) {
    if (this.far !== far) {
      this.far = far;
      this.initialized = false;
    }
  }

  constructor(
    aspect: number,
    private readonly circuit = false,
    private readonly clearance?: ChaseClearance,
  ) {
    this.camera = new THREE.PerspectiveCamera(chaseProfile.lowFov, aspect, 0.2, 960);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Low, offset view over the rear quarter. The parked spawn and chase
   * smoothing are untouched, including when the title runs for minutes. */
  titleView(position: THREE.Vector3, rotation: THREE.Quaternion, seconds: number) {
    const camera = this.camera;
    const margin = Math.min(1, camera.aspect / 1.62);
    const drift = Math.sin(seconds * 0.22);
    const offset = (1.33 + drift * 0.32) * margin;
    const distance = (8.26 + 0.52 * Math.cos(seconds * 0.19)) / margin;
    const framing = Math.min(9, 3.65 * camera.aspect);
    camera.position
      .set(-offset, 0.92 + 0.12 * Math.cos(seconds * 0.13), distance)
      .applyQuaternion(rotation)
      .add(position);
    this.targetLook.set(-framing, 0.52, -32).applyQuaternion(rotation).add(position);
    camera.lookAt(this.targetLook);
    if (camera.fov !== 40) {
      camera.fov = 40;
      camera.updateProjectionMatrix();
    }
  }

  resetToSnapshot(snapshot: Readonly<VehicleSnapshot>, slope = 0): void {
    this.hood.reset();
    this.clearance?.reset();
    this.shakePhase = 0;
    this.camera.up.set(0, 1, 0);
    this.camera.near = 0.2;
    const near = this.far ? undefined : this.framing;
    near?.reset();
    near?.update(clamp01(snapshot.speedKmh / 150), this.camera.aspect, slope, this.reduced);
    this.camera.fov = near?.fov ?? (this.reduced ? 64 : chaseProfile.lowFov);
    this.camera.updateProjectionMatrix();
    this.lastTarget.copy(snapshot.position);
    this.tempQuat.set(
      snapshot.rotation.x,
      snapshot.rotation.y,
      snapshot.rotation.z,
      snapshot.rotation.w,
    );
    this.carForward.set(0, 0, -1).applyQuaternion(this.tempQuat);
    this.smoothedYaw = Math.atan2(-this.carForward.x, -this.carForward.z);
    const distance = near?.distance ?? 7.2;
    const focus = near?.focus ?? 6;
    this.currentPos.set(
      snapshot.position.x + Math.sin(this.smoothedYaw) * distance,
      snapshot.position.y + (near ? near.height - slope * distance : 2.85),
      snapshot.position.z + Math.cos(this.smoothedYaw) * distance,
    );
    this.currentLook.set(
      snapshot.position.x - Math.sin(this.smoothedYaw) * focus,
      snapshot.position.y + (near ? near.aim + slope * focus : 0.9),
      snapshot.position.z - Math.cos(this.smoothedYaw) * focus,
    );
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(
      this.clearance?.resolve(this.lastTarget, this.camera.position, this.currentLook, 0) ??
        this.currentLook,
    );
    this.initialized = true;
  }

  update(
    snapshot: Readonly<VehicleSnapshot>,
    interpPos: THREE.Vector3,
    interpQuat: THREE.Quaternion,
    dt: number,
    slope = 0,
    hood = false,
    noseM?: number,
    interiorFov?: number,
  ): void {
    if (!this.initialized) {
      this.resetToSnapshot(snapshot, slope);
    }

    this.travel.subVectors(interpPos, this.lastTarget);
    this.lastTarget.copy(interpPos);
    const near = this.far ? undefined : this.framing;
    if (near) {
      // Follow translation in car space. Damping the arm alone keeps
      // the apparent width independent of the distance travelled per tick.
      this.currentPos.add(this.travel);
      this.currentLook.add(this.travel);
    } else if (this.circuit) {
      // Follow most of the translation before damping. At 200 km/h smoothing
      // the entire world-space offset used to add over four metres of lag.
      this.travel.y *= 0.6;
      this.currentPos.addScaledVector(this.travel, 0.76);
      this.currentLook.addScaledVector(this.travel, 0.53);
    } else {
      // Absorb more of the translation as the car clears the intersection.
      // On reverse, keep the chase arm from collapsing into the rear window.
      const t = clamp01((snapshot.forwardSpeedMs * 3.6 - 34) / 58);
      const carry = snapshot.forwardSpeedMs < 0 ? 0.88 : 0.68 * t * t * (3 - 2 * t);
      this.travel.y = 0;
      this.currentPos.addScaledVector(this.travel, carry);
      this.currentLook.addScaledVector(this.travel, carry * 0.65);
    }
    this.carForward.set(0, 0, -1).applyQuaternion(interpQuat);
    const bodyYaw = Math.atan2(-this.carForward.x, -this.carForward.z);

    // Blend gently toward velocity vector at speed so corner exits are clearly framed
    let desiredYaw = bodyYaw;
    // Scale first to keep the same rounding as Chrome's two-component
    // hypot without entering the general variable-argument routine.
    const vx = Math.abs(snapshot.linearVelocity.x),
      vz = Math.abs(snapshot.linearVelocity.z);
    const peak = Math.max(vx, vz);
    const ratio = peak > 0 ? Math.min(vx, vz) / peak : 0;
    const horizSpeed = peak * Math.sqrt(1 + ratio * ratio);
    if (horizSpeed > 4.5 && snapshot.forwardSpeedMs > 1.0) {
      const velYaw = Math.atan2(-snapshot.linearVelocity.x, -snapshot.linearVelocity.z);
      const blend = clamp01((horizSpeed - 4.5) / 14) * chaseProfile.velocityWeight;
      desiredYaw = bodyYaw + shortestAngleDelta(bodyYaw, velYaw) * blend;
    }

    const yawDelta = shortestAngleDelta(this.smoothedYaw, desiredYaw);
    this.smoothedYaw += yawDelta * (1 - Math.exp(-10 * dt));

    const viewYaw = this.smoothedYaw + snapshot.freelookYaw;
    const speedT = clamp01(snapshot.speedKmh / 150);
    const reduced = this.reduced;
    near?.update(speedT, this.camera.aspect, slope, reduced, dt);
    const dist =
      near?.distance ?? lerp(chaseProfile.nearDistance, chaseProfile.farDistance, speedT);
    const height = (near?.height ?? lerp(2.7, 3.03, speedT)) + snapshot.freelookPitch * 2.2;
    const focus = near?.focus ?? lerp(5.5, 9.5, speedT);

    this.targetPos.set(
      interpPos.x + Math.sin(viewYaw) * dist,
      Math.max(slope ? -Infinity : 0.85, interpPos.y + height - slope * dist),
      interpPos.z + Math.cos(viewYaw) * dist,
    );
    this.targetLook.set(
      interpPos.x - Math.sin(viewYaw) * focus,
      interpPos.y + (near?.aim ?? 0.85) + slope * focus + snapshot.freelookPitch * 1.4,
      interpPos.z - Math.cos(viewYaw) * focus,
    );

    this.currentPos.set(
      expDamp(this.currentPos.x, this.targetPos.x, 11.5, dt),
      expDamp(this.currentPos.y, this.targetPos.y, 10.0, dt),
      expDamp(this.currentPos.z, this.targetPos.z, 11.5, dt),
    );
    this.currentLook.set(
      expDamp(this.currentLook.x, this.targetLook.x, 15, dt),
      expDamp(this.currentLook.y, this.targetLook.y, 15, dt),
      expDamp(this.currentLook.z, this.targetLook.z, 15, dt),
    );

    // Subtle surface micro-shake (cobblestone / rail / high-speed road texture)
    const surf = SURFACES[snapshot.dominantSurface];
    const shakeAmp =
      !reduced && snapshot.groundedWheels > 0
        ? (surf.bumpAmplitudeM * 1.2 + (snapshot.dominantSurface === 'asphalt' ? 0.004 : 0)) *
          clamp01(snapshot.speedMs / 22)
        : 0;
    this.shakePhase += dt * (24 + snapshot.speedMs * 1.6);
    const shakeX = Math.sin(this.shakePhase * 1.3) * shakeAmp;
    let shakeY = Math.cos(this.shakePhase * 2.1) * shakeAmp * 0.85;
    // One short pulse for both the plinth and shaft, sampled in simulation time.
    const poles = snapshot.poles;
    if (!reduced && poles && poles.hitAt >= 0) {
      const phase = (snapshot.simTimeSec - poles.hitAt) / 0.22;
      if (phase >= 0 && phase < 1)
        shakeY +=
          0.14 * clamp01(poles.impulse / 14000) * (1 - phase) ** 2 * Math.sin(phase * Math.PI * 3);
    }

    this.camera.position.set(
      this.currentPos.x + shakeX,
      this.currentPos.y + shakeY,
      this.currentPos.z,
    );
    // Keep the chase damper warm when switching views. A chassis-mounted
    // camera uses the interpolated pose, including the actual grade and bank.
    if (interiorFov !== undefined) {
      this.hood.reset();
      if (this.camera.fov !== interiorFov || this.camera.near !== 0.075) {
        this.camera.near = 0.075;
        this.camera.fov = interiorFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }
    if (hood) {
      this.hood.update(this.camera, snapshot, interpPos, interpQuat, dt, reduced, noseM);
    } else {
      this.hood.reset();
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(
        this.clearance?.resolve(interpPos, this.camera.position, this.currentLook, dt) ??
          this.currentLook,
      );
    }

    // The hood and the original far camera share their previous lens.
    const targetFov =
      near && !hood
        ? near.fov
        : reduced
          ? 64
          : lerp(chaseProfile.lowFov, chaseProfile.highFov, speedT + 0.2 * speedT * (1 - speedT));
    if (this.camera.near !== 0.2) {
      this.camera.near = 0.2;
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    } else if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = expDamp(this.camera.fov, targetFov, 6.5, dt);
      this.camera.updateProjectionMatrix();
    }
  }
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}
