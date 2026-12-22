import * as THREE from 'three';
import type { Disposable } from './mesh-batch';
import type { Plant, Species } from './circuit-grove';

interface Block {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  ids: number[];
}

// Repacking a live, textured triangle can change edge samples on MSAA
// hardware even when its vertices are identical. Keep index and instance
// order fixed. Only enable/disable whole groups well past the fog range.
export class CircuitRegions {
  private readonly parts: { extent: Block; mesh: THREE.Mesh }[] = [];
  private x = Infinity;
  private z = Infinity;
  constructor(
    private readonly size: number,
    private readonly radius: number,
    private readonly span: number,
    private readonly offset = 0,
  ) {}

  private blocks() {
    const byCell = new Map<number, Block>();
    const at = (px: number, pz: number) => {
      const x = Math.floor(px / this.size + this.offset),
        z = Math.floor(pz / this.size + this.offset);
      const key = Math.floor(x / this.span) * 65536 + Math.floor(z / this.span);
      let block = byCell.get(key);
      if (!block) {
        block = { minX: x, maxX: x, minZ: z, maxZ: z, ids: [] };
        byCell.set(key, block);
      } else {
        block.minX = Math.min(block.minX, x);
        block.maxX = Math.max(block.maxX, x);
        block.minZ = Math.min(block.minZ, z);
        block.maxZ = Math.max(block.maxZ, z);
      }
      return block.ids;
    };
    return { byCell, at };
  }

  surface(
    scene: THREE.Scene,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    resources: Disposable[],
    partition = geo.index,
  ) {
    const { byCell, at } = this.blocks();
    const p = geo.getAttribute('position'),
      idx = geo.getIndex();
    const count = idx?.count ?? p.count;
    for (let i = 0; i < count; i += 3) {
      // Reordering the provoking vertex must not move faces to adjacent cells.
      const a = partition ? partition.getX(i) : i;
      at(p.getX(a), p.getZ(a)).push(
        idx ? idx.getX(i) : i,
        idx ? idx.getX(i + 1) : i + 1,
        idx ? idx.getX(i + 2) : i + 2,
      );
    }
    const v = new THREE.Vector3();
    for (const extent of byCell.values()) {
      const part = new THREE.BufferGeometry();
      for (const key in geo.attributes) part.setAttribute(key, geo.getAttribute(key));
      part.setIndex(extent.ids);
      const box = new THREE.Box3();
      for (const i of extent.ids) box.expandByPoint(v.fromBufferAttribute(p, i));
      part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(part, material);
      mesh.receiveShadow = true;
      resources.push(part);
      scene.add(mesh);
      extent.ids.length = 0;
      this.parts.push({ extent, mesh });
    }
  }

  plants(
    scene: THREE.Scene,
    kind: Species | 'grass',
    entries: Plant[],
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    resources: Disposable[],
  ) {
    const { byCell, at } = this.blocks();
    for (const [i, e] of entries.entries()) at(e.center[0], e.center[2]).push(i);
    const matrix = new THREE.Object3D();
    const tint = new THREE.Color();
    const near = kind !== 'beech' && kind !== 'fir';
    const ground = kind === 'grass';
    const stride = ground ? 3 : 2;
    for (const extent of byCell.values()) {
      const shape = new THREE.BufferGeometry();
      for (const key in geo.attributes) shape.setAttribute(key, geo.getAttribute(key));
      shape.setIndex(geo.index);
      const roots = new THREE.InstancedBufferAttribute(
        new Float32Array(extent.ids.length * stride),
        stride,
      );
      shape.setAttribute('groundPoint', roots);
      const mesh = new THREE.InstancedMesh(shape, material, extent.ids.length);
      mesh.name = kind;
      // Sample opaque ground and banks before the cutout canopy. Keep
      // far vegetation entering the list out of the ground pass.
      mesh.renderOrder = 10;
      mesh.castShadow = near && !ground;
      mesh.receiveShadow = near;
      for (const [i, id] of extent.ids.entries()) {
        const e = entries[id]!;
        if (ground) roots.setXYZ(i, ...e.center);
        else roots.setXY(i, e.center[0], e.center[2]);
        matrix.position.set(...e.center);
        matrix.rotation.y = e.yaw;
        matrix.scale.set(...e.size);
        matrix.updateMatrix();
        if (e.grade) {
          const m = matrix.matrix.elements;
          m[1] = e.grade[0] * m[0] + e.grade[1] * m[2];
          m[9] = e.grade[0] * m[8] + e.grade[1] * m[10];
        }
        mesh.setMatrixAt(i, matrix.matrix);
        mesh.setColorAt(i, tint.setHex(e.color));
      }
      mesh.computeBoundingSphere();
      resources.push(mesh, shape);
      scene.add(mesh);
      extent.ids.length = 0;
      this.parts.push({ extent, mesh });
    }
    resources.push(geo, material);
  }
  update(px: number, pz: number) {
    const x = Math.floor(px / this.size + this.offset),
      z = Math.floor(pz / this.size + this.offset);
    if (this.x === x && this.z === z) return;
    this.x = x;
    this.z = z;
    const r = this.radius;
    for (let i = 0; i < this.parts.length; i++) {
      const { mesh, extent } = this.parts[i]!;
      mesh.visible =
        x + r >= extent.minX &&
        x - r <= extent.maxX &&
        z + r >= extent.minZ &&
        z - r <= extent.maxZ;
    }
  }
}
