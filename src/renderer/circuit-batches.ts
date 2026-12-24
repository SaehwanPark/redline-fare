import type { harunaRoadside } from './haruna-roadside';
import { CircuitRegions } from './circuit-regions';
import { cellCapacity } from './cell-budget';
import * as THREE from 'three';

interface Cell {
  x: number;
  z: number;
  indices: Uint32Array;
}

// Group facilities by material and position so the far side of a hairpin
// stays visible. Only refresh indices when the car moves into another 160 m cell.
export const circuitCellSize = 160;
// The 840 m skydome covers geometry beyond the viewable valley. Leave
// another 120 m for the chase offset and triangles that straddle a cell.
// Use the same window for a wall, its fence and the ground below it.
const radius = 6;
const SIZE = circuitCellSize;
export class CircuitBatches {
  roadside?: ReturnType<typeof harunaRoadside>;
  readonly surfaces = new CircuitRegions(SIZE, radius, radius + 1);
  readonly grass = new CircuitRegions(64, 2, 5);
  private x = Infinity;
  private z = Infinity;
  private readonly layers: {
    geo: THREE.BufferGeometry;
    index: THREE.Uint32BufferAttribute;
    cells: Cell[];
  }[] = [];
  add(geo: THREE.BufferGeometry) {
    const pos = geo.getAttribute('position'),
      source = geo.getIndex();
    const byCell = new Map<number, { x: number; z: number; ids: number[] }>();
    const count = source?.count ?? pos.count;
    for (let i = 0; i < count; i += 3) {
      const a = source ? source.getX(i) : i;
      const x = Math.floor(pos.getX(a) / SIZE),
        z = Math.floor(pos.getZ(a) / SIZE),
        key = x * 65536 + z;
      let cell = byCell.get(key);
      if (!cell) byCell.set(key, (cell = { x, z, ids: [] }));
      cell.ids.push(a, source ? source.getX(i + 1) : i + 1, source ? source.getX(i + 2) : i + 2);
    }
    const cells = Array.from(byCell.values(), (c) => ({
      x: c.x,
      z: c.z,
      indices: new Uint32Array(c.ids),
    }));
    const max = cellCapacity(cells, radius, (c) => c.indices.length);
    const index = new THREE.Uint32BufferAttribute(max, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    this.layers.push({ geo, index, cells });
  }
  update(px: number, pz: number) {
    this.grass.update(px, pz);
    const x = Math.floor(px / SIZE),
      z = Math.floor(pz / SIZE);
    if (this.x === x && this.z === z) return;
    this.surfaces.update(px, pz);
    this.x = x;
    this.z = z;
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i]!;
      let count = 0;
      for (let j = 0; j < layer.cells.length; j++) {
        const cell = layer.cells[j]!;
        if (Math.abs(x - cell.x) > radius || Math.abs(z - cell.z) > radius) continue;
        layer.index.array.set(cell.indices, count);
        count += cell.indices.length;
      }
      layer.index.needsUpdate = true;
      layer.geo.setDrawRange(0, count);
    }
  }
}
