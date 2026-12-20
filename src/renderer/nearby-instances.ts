import * as THREE from 'three';
import type { Point } from './mesh-batch';

export interface Placement {
  readonly center: Point;
  readonly size: Point;
  readonly yaw: number;
  readonly color: number;
}

interface Tile {
  readonly x: number;
  readonly z: number;
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
}

const block = 80;

function tiles(placements: readonly Placement[]) {
  const cells = new Map<string, Placement[]>();
  for (const entry of placements) {
    const key = Math.round(entry.center[0] / block) + ',' + Math.round(entry.center[2] / block);
    const cell = cells.get(key);
    if (cell) cell.push(entry);
    else cells.set(key, [entry]);
  }
  const matrix = new THREE.Object3D();
  const color = new THREE.Color();
  const tiles: Tile[] = [];
  for (const items of cells.values()) {
    const matrices = new Float32Array(items.length * 16);
    const colors = new Float32Array(items.length * 3);
    for (const [i, entry] of items.entries()) {
      matrix.position.set(...entry.center);
      matrix.rotation.y = entry.yaw;
      matrix.scale.set(...entry.size);
      matrix.updateMatrix();
      matrix.matrix.toArray(matrices, i * 16);
      color.setHex(entry.color).toArray(colors, i * 3);
    }
    tiles.push({
      x: Math.round(items[0]!.center[0] / block),
      z: Math.round(items[0]!.center[2] / block),
      matrices,
      colors,
    });
  }
  return tiles;
}

/** Keep a single draw per street material. Refill the preallocated buffers
 * only on crossing an 80 m cell, independently of the physics chunks. */
export class NearbyInstances {
  readonly mesh: THREE.InstancedMesh;
  private readonly tiles: Tile[];
  private cx = Infinity;
  private cz = Infinity;

  constructor(
    entries: readonly Placement[],
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    private readonly radius = 5,
  ) {
    this.tiles = tiles(entries);
    this.mesh = new THREE.InstancedMesh(geometry, material, entries.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(entries.length * 3),
      3,
    );
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(x: number, z: number) {
    const cx = Math.round(x / block),
      cz = Math.round(z / block);
    if (cx === this.cx && cz === this.cz) return;
    this.cx = cx;
    this.cz = cz;
    let count = 0;
    const mesh = this.mesh;
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i]!;
      if (Math.abs(tile.x - cx) > this.radius || Math.abs(tile.z - cz) > this.radius) continue;
      mesh.instanceMatrix.array.set(tile.matrices, count * 16);
      mesh.instanceColor!.array.set(tile.colors, count * 3);
      count += tile.colors.length / 3;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
  dispose() {
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    if (!Array.isArray(this.mesh.material)) this.mesh.material.dispose();
  }
}
