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

// A root can be outside the fade while one end of a rail is still
// visible. Include the horizontal footprint and a fallen mast's height.
function reach(
  entries: readonly Placement[],
  geometry: THREE.BufferGeometry,
  mast: boolean,
  end: number,
) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const x = Math.max(Math.abs(min.x), Math.abs(max.x));
  const z = Math.max(Math.abs(min.z), Math.abs(max.z));
  const y = mast ? Math.max(Math.abs(min.y), Math.abs(max.y)) : 0;
  let extent = 0;
  for (const e of entries)
    extent = Math.max(extent, Math.hypot(e.size[0] * x, e.size[2] * z, e.size[1] * y));
  return end + extent + 0.01;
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
  private readonly radius: number;
  private readonly limitSq: number;

  constructor(
    entries: readonly Placement[],
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    range: number | { readonly end: number } = 5,
    private readonly mast = false,
  ) {
    this.hasPoles = !!entries[0]?.poleId;
    this.tiles = tiles(entries);
    const limit = typeof range === 'number' ? Infinity : reach(entries, geometry, mast, range.end);
    this.radius = typeof range === 'number' ? range : Math.ceil(limit / block);
    this.limitSq = limit * limit;
    const capacity = cellCapacity(this.tiles, this.radius, (c) => c.colors.length / 3);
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
      const dx = Math.abs(tile.x - cx),
        dz = Math.abs(tile.z - cz);
      if (dx > this.radius || dz > this.radius) continue;
      // Leave complete inner cells on the fast path. At the perimeter,
      // skip instances already invisible from *every* point of this cell.
      const edge = (dx * dx + dz * dz) * block * block > this.limitSq;
      const brokenPoles = tile.poles && poles?.fallen.length;
      if (edge || brokenPoles) {
        for (let j = 0; j < tile.colors.length / 3; j++) {
          if (edge) {
            const u = Math.max(0, Math.abs(tile.matrices[j * 16 + 12]! - cx * block) - block / 2);
            const v = Math.max(0, Math.abs(tile.matrices[j * 16 + 14]! - cz * block) - block / 2);
            if (u * u + v * v > this.limitSq) continue;
          }
          const broken = brokenPoles ? fallenPole(poles!, tile.poles![j]!) : undefined;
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
    if (mesh.frustumCulled) mesh.computeBoundingSphere();
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
  dispose() {
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    if (!Array.isArray(this.mesh.material)) this.mesh.material.dispose();
  }
}
