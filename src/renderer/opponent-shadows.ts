import * as THREE from 'three';
import type { RivalView } from './circuit-opponent';
import { CircuitShadow } from './circuit-shadow';
import { createBlobShadowTexture } from './textures';

// Project onto each car's own triangles, then draw the visible patches once.
// Only the scratch patch uses chassis coordinates. The batch is in world space.
export class OpponentShadows {
  private readonly patch = new CircuitShadow();
  private readonly material = new THREE.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    opacity: 0.52,
    map: createBlobShadowTexture(),
  });
  private readonly source = new THREE.Mesh(this.patch.geometry, this.material);
  private readonly batch = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
  private readonly vertex = new THREE.Vector3();
  private readonly position;
  private readonly uv;
  private readonly tint;
  private count = 0;

  constructor(scene: THREE.Scene, slots: number) {
    const capacity = this.patch.geometry.index!.count * slots;
    const buffer = (n: number, fill = 0) =>
      new THREE.BufferAttribute(new Float32Array(capacity * n).fill(fill), n).setUsage(
        THREE.DynamicDrawUsage,
      );
    this.position = buffer(3);
    this.uv = buffer(2);
    this.tint = buffer(4, 1);
    this.batch.geometry.setAttribute('position', this.position);
    this.batch.geometry.setAttribute('uv', this.uv);
    this.batch.geometry.setAttribute('color', this.tint);
    this.batch.frustumCulled = false;
    this.batch.visible = false;
    scene.add(this.batch);
  }

  start() {
    this.count = 0;
  }

  add(root: THREE.Group, car: RivalView, distance: number) {
    if (distance >= 125) return;
    const { spec, loc } = car;
    const { source, vertex, position, uv, tint } = this;
    source.scale.set(spec.halfWidthM * 2.8, 1, spec.halfLengthM * 2.48);
    this.patch.update(source, root, loc);
    source.updateMatrix();
    const geometry = source.geometry;
    const coords = geometry.getAttribute('position');
    const mapping = geometry.getAttribute('uv');
    const fade = Math.min(1, (125 - distance) / 40);
    for (let j = 0; j < geometry.drawRange.count; j++) {
      const k = geometry.index!.getX(j);
      const i = this.count++;
      vertex.fromBufferAttribute(coords, k).applyMatrix4(source.matrix);
      position.setXYZ(i, vertex.x, vertex.y, vertex.z);
      uv.setXY(i, mapping.getX(k), mapping.getY(k));
      tint.setW(i, fade);
    }
  }
  finish() {
    this.batch.visible = this.count > 0;
    this.batch.geometry.setDrawRange(0, this.count);
    if (this.count) this.position.needsUpdate = this.uv.needsUpdate = this.tint.needsUpdate = true;
  }
  dispose() {
    this.batch.removeFromParent();
    this.batch.geometry.dispose();
    this.source.geometry.dispose();
    this.material.map!.dispose();
    this.material.dispose();
  }
}
