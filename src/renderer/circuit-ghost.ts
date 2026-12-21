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
    vehicle.bodyTiltGroup.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BufferGeometry))
        return;
      child.updateMatrix();
      const tint =
        child.material === vehicle.bodyMat
          ? 0x70ffe6
          : child.material === vehicle.brakeMat
            ? 0xe2fff6
            : 0x158494;
      batch.add(child.geometry.clone().applyMatrix4(child.matrix), tint);
    });
    for (let i = 0; i < 4; i++) {
      const p = vehicle.wheelOffsets[i]!,
        scale = vehicle.wheelPivots[i]!.scale;
      const tire = new THREE.CylinderGeometry(0.317 * scale.y, 0.317 * scale.y, 0.24, 16);
      batch.add(tire.rotateZ(Math.PI / 2).translate(p.x, p.y + 0.075, p.z), 0x0c697e);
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
  update(view: GhostPlayback | null, player: THREE.Vector3, alpha: number) {
    const m = this.mesh;
    m.visible = false;
    if (!view?.lap || view.elapsed < 0 || view.elapsed > view.lap.time) return;
    const t = Math.max(0, view.elapsed - (1 - alpha) * FIXED_DT);
    sampleGhost(view.lap, t, this.pose);
    m.position.fromArray(this.pose);
    const d = m.position.distanceTo(player);
    if (d < 0.35 || d > 330) return;
    m.quaternion.fromArray(this.pose, 3);
    m.material.opacity = 0.48 * Math.min(1, (d - 0.35) / 3, (330 - d) / 45);
    m.visible = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
