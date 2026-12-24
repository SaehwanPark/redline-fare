import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wheelRadius, tyreWidthScale } from '../shared/presets';
import { buildWheel, tyreRadius } from './alloy-wheel';
import type { CircuitOpponent } from './circuit-opponent';
import { trafficWheel } from './traffic-coachwork';

// One rigid joint per wheel, even in a mixed grid. Both detail levels
// share the same axle transforms. Only transitions change the index buffer.
export class OpponentWheels {
  private readonly mesh;
  private readonly indices;
  private readonly slots;
  constructor(scene: THREE.Scene, rivals: readonly CircuitOpponent[]) {
    const pieces: THREE.BufferGeometry[] = [];
    const bones: THREE.Bone[] = [];
    const owners: number[] = [];
    let offset = 0,
      capacity = 0;
    this.slots = rivals.map((rival) => {
      const { spec } = rival.car;
      const scale = spec.wheelRadiusM / tyreRadius;
      const group = (shape: THREE.BufferGeometry) => {
        const frontScale = wheelRadius(spec, 0) / tyreRadius;
        const front = spec.mountain?.frontTyre
          ? shape.clone().scale(tyreWidthScale(spec, 0), frontScale, frontScale)
          : shape;
        shape.scale(tyreWidthScale(spec, 2), scale, scale);
        const size = shape.getAttribute('position').count * rival.wheels.length;
        const first = offset;
        for (let i = 0; i < rival.wheels.length; i++) {
          pieces.push(i < 2 ? front : shape);
          owners.push(bones.length + i);
        }
        offset += size;
        return Uint32Array.from({ length: size }, (_, i) => first + i);
      };
      const near = group(buildWheel(spec.id));
      const far = group(trafficWheel().scale(tyreRadius, tyreRadius, tyreRadius));
      capacity += Math.max(near.length, far.length);
      bones.push(...rival.wheels);
      return { rival, near, far, level: -1 };
    });
    const geometry = mergeGeometries(pieces);
    const joints = new Uint16Array(4 * offset);
    const weights = new Float32Array(4 * offset);
    let v = 0;
    for (const [i, piece] of pieces.entries()) {
      const end = v + 4 * piece.getAttribute('position').count;
      for (; v < end; v += 4) {
        joints[v] = owners[i]!;
        weights[v] = 1;
      }
      if (piece !== pieces[i + 1]) piece.dispose();
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    this.indices = new THREE.Uint32BufferAttribute(capacity, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setIndex(this.indices);
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.SkinnedMesh(
      geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.57 }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.bind(new THREE.Skeleton(bones));
    scene.add(this.mesh);
  }

  update() {
    let changed = false;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
      const level = slot.rival.wheelDetail;
      if (slot.level === level) continue;
      slot.level = level;
      changed = true;
    }
    if (!changed) return;
    let count = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
      if (!slot.level) continue;
      const visible = slot.level === 2 ? slot.near : slot.far;
      this.indices.array.set(visible, count);
      count += visible.length;
    }
    this.indices.needsUpdate = true;
    this.mesh.visible = count > 0;
    this.mesh.geometry.setDrawRange(0, count);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.skeleton.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
