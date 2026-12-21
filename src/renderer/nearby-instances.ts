import { cellCapacity } from './cell-budget';
import * as THREE from 'three';
import type { PoleSnapshot } from '../shared/types';
import { fallenPole, bendPole, FALL_SEC } from './fallen-pole';
import type { Placement } from '../shared/street-border';
export type { Placement } from '../shared/street-border';

interface Tile {
  readonly x: number;
  readonly z: number;
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  readonly poles: string[] | undefined;
}

export const instanceCellSize = 80;
const block = instanceCellSize;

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
      poles: items[0]!.poleId ? items.map((item) => item.poleId!) : undefined,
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
  private revision = -1;
  private falling = false;
  private readonly base = new THREE.Matrix4();
  private readonly hasPoles: boolean;

  constructor(
    entries: readonly Placement[],
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    private readonly radius = 5,
    private readonly mast = false,
  ) {
    this.hasPoles = !!entries[0]?.poleId;
    this.tiles = tiles(entries);
    const capacity = cellCapacity(this.tiles, radius, (c) => c.colors.length / 3);
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(x: number, z: number, time = 0, poles?: PoleSnapshot) {
    const cx = Math.round(x / block),
      cz = Math.round(z / block);
    const revision = this.hasPoles ? (poles?.revision ?? 0) : 0;
    if (cx === this.cx && cz === this.cz && this.revision === revision && !this.falling) return;
    this.revision = revision;
    this.falling = false;
    this.cx = cx;
    this.cz = cz;
    let count = 0;
    const mesh = this.mesh;
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i]!;
      if (Math.abs(tile.x - cx) > this.radius || Math.abs(tile.z - cz) > this.radius) continue;
      if (tile.poles && poles?.fallen.length) {
        // Compact the accessory batches, but keep a tilting metal mast.
        for (let j = 0; j < tile.poles.length; j++) {
          const broken = fallenPole(poles, tile.poles[j]!);
          if (broken && !this.mast) continue;
          this.base.fromArray(tile.matrices, j * 16);
          mesh.setMatrixAt(count, broken ? bendPole(this.base, broken, time, false) : this.base);
          if (broken && time - broken.at < FALL_SEC) this.falling = true;
          for (let k = 0; k < 3; k++)
            mesh.instanceColor!.array[count * 3 + k] = tile.colors[j * 3 + k]!;
          count++;
        }
        continue;
      }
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
