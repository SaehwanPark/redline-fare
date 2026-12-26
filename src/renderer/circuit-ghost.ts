import { tyreRadius } from './alloy-wheel';
import * as THREE from 'three';
import { sampleGhost, type GhostPlayback } from '../shared/circuit/ghost';
import { FIXED_DT } from '../shared/types';
import type { BuiltVehicleMeshes } from './vehicle-rig';
import { MeshBatch } from './mesh-batch';

export class GhostCar {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pose = new Float64Array(7);
  constructor(vehicle: BuiltVehicleMeshes, scene: THREE.Scene) {
    // Reuse the selected silhouette. Only copies enter this disposable batch.
    const batch = new MeshBatch();
    const body = vehicle.bodyTiltGroup;
    body.updateWorldMatrix(true, true);
    const local = new THREE.Matrix4().copy(body.matrixWorld).invert();
    const transform = new THREE.Matrix4();
    body.traverseVisible((child) => {
      if (!(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BufferGeometry))
        return;
      const pose =
        child.parent === body ? child.matrix : transform.multiplyMatrices(local, child.matrixWorld);
      const tint =
        child.material === vehicle.bodyMat
          ? 0x82fff1
          : child.material === vehicle.brakeMat
            ? 0xe2fff6
            : 0x1c93a4;
      batch.add(child.geometry.clone().applyMatrix4(pose), tint);
    });
    for (let i = 0; i < 4; i++) {
      const p = vehicle.wheelOffsets[i]!,
        scale = vehicle.wheelPivots[i]!.scale;
      const tire = new THREE.CylinderGeometry(tyreRadius * scale.y, tyreRadius * scale.y, 0.24, 16);
      batch.add(
        tire.rotateZ(Math.PI / 2).translate(p.x, p.y + vehicle.ghostCompression, p.z),
        0x0c697e,
      );
    }
    this.mesh = new THREE.Mesh(
      batch.build(),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  update(view: GhostPlayback | null, player: THREE.Vector3, eye: THREE.Vector3, alpha: number) {
    const m = this.mesh;
    m.visible = false;
    if (!view?.lap || view.elapsed < 0 || view.elapsed > view.lap.time) return;
    const t = Math.max(0, view.elapsed - (1 - alpha) * FIXED_DT);
    sampleGhost(view.lap, t, this.pose);
    m.position.fromArray(this.pose);
    const fade = ghostFade(player, eye, m.position);
    if (fade <= 0) return;
    m.quaternion.fromArray(this.pose, 3);
    m.material.opacity = 0.49 * fade;
    m.visible = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// Fade along the camera sightline so a passed ghost never covers the driver.
// Project on the road plane to keep it hidden even as the chase camera rises.
export function ghostFade(player: THREE.Vector3, eye: THREE.Vector3, ghost: THREE.Vector3) {
  const d = ghost.distanceTo(player);
  if (d <= 0.55 || d >= 330) return 0;
  const x = eye.x - player.x,
    z = eye.z - player.z;
  const range = Math.hypot(x, z);
  let visibility = 1;
  if (range > 2 && d < range + 3) {
    const dx = ghost.x - player.x,
      dz = ghost.z - player.z;
    const behind = (dx * x + dz * z) / range;
    if (behind > 0) {
      const side = Math.abs(dx * z - dz * x) / range;
      visibility = Math.max(0, 1 - behind / 1.5, (side - 1.65) / 1.25);
    }
  }
  return Math.min(1, visibility, (d - 0.55) / 4.2, (330 - d) / 45);
}
