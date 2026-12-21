import * as THREE from 'three';
import { clamp01 } from '../shared/math';
import { isSkidding } from '../shared/tire-feedback';
import type { VehicleSnapshot } from '../shared/types';

const MAX_MARKS = 600;

/**
 * Zero-allocation ring-buffered InstancedMesh pool rendering tire skid marks
 * for loaded tires during a skid. Normal rolling contact never paints marks.
 */
export class SkidMarkPool {
  readonly mesh: THREE.InstancedMesh;
  private writeIndex = 0;
  private readonly lastEmitX = new Float64Array(4);
  private readonly lastEmitZ = new Float64Array(4);
  private readonly hasLast = new Uint8Array(4);
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3(0.24, 1, 0.65);
  private readonly dummyMat = new THREE.Matrix4();
  private readonly yAxis = new THREE.Vector3(0, 1, 0);
  private readonly zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor() {
    const geom = new THREE.PlaneGeometry(1, 1);
    geom.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x111317,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geom, mat, MAX_MARKS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.clear();
  }

  clear(): void {
    this.writeIndex = 0;
    this.hasLast.fill(0);
    for (let i = 0; i < MAX_MARKS; i += 1) {
      this.mesh.setMatrixAt(i, this.zeroMat);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(snapshot: Readonly<VehicleSnapshot>, radius = 0): void {
    if (!isSkidding(snapshot.tireCue)) {
      this.hasLast.fill(0);
      return;
    }
    let dirty = false;
    const vx = snapshot.linearVelocity.x;
    const vz = snapshot.linearVelocity.z;
    const headingYaw = Math.atan2(-vx, -vz);

    for (let i = 0; i < 4; i += 1) {
      const wheel = snapshot.wheels[i];
      if (!wheel || !wheel.grounded || wheel.gripUtilization < 0.88) {
        this.hasLast[i] = 0;
        continue;
      }

      const cx = wheel.worldPos.x;
      const cz = wheel.worldPos.z;
      const lastX = this.lastEmitX[i] ?? 0;
      const lastZ = this.lastEmitZ[i] ?? 0;
      const dist = (this.hasLast[i] ?? 0) === 1 ? Math.hypot(cx - lastX, cz - lastZ) : 999;
      if (dist < 0.42) continue;

      this.lastEmitX[i] = cx;
      this.lastEmitZ[i] = cz;
      this.hasLast[i] = 1;

      const intensity = clamp01((wheel.gripUtilization - 0.86) / 0.35);
      this.dummyPos.set(cx, radius ? wheel.worldPos.y - radius + 0.025 : 0.024, cz);
      if (radius) this.dummyQuat.copy(snapshot.rotation);
      else this.dummyQuat.setFromAxisAngle(this.yAxis, headingYaw);
      this.dummyScale.set(0.22 + intensity * 0.09, 1, Math.min(Math.max(dist * 1.15, 0.55), 1.35));
      this.dummyMat.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.mesh.setMatrixAt(this.writeIndex, this.dummyMat);
      this.writeIndex = (this.writeIndex + 1) % MAX_MARKS;
      dirty = true;
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
