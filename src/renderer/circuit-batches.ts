import { cellCapacity } from './cell-budget';
import * as THREE from 'three';

interface Cell {
  x: number;
  z: number;
  indices: Uint32Array;
}

// Keep one mesh per material. Groups are spatial so the far side of a hairpin
// stays visible. Only refresh indices when the car moves into another 160 m cell.
export const circuitCellSize = 160;
const SIZE = circuitCellSize;
export class CircuitBatches {
  private x = Infinity;
  private z = Infinity;
  private readonly layers: {
    geo: THREE.BufferGeometry;
    index: THREE.Uint32BufferAttribute;
    cells: Cell[];
    radius: number;
  }[] = [];
  add(geo: THREE.BufferGeometry, radius = 5) {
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
    this.layers.push({ geo, index, cells, radius });
  }
  update(px: number, pz: number) {
    const x = Math.floor(px / SIZE),
      z = Math.floor(pz / SIZE);
    if (this.x === x && this.z === z) return;
    this.x = x;
    this.z = z;
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i]!;
      let count = 0;
      for (let j = 0; j < layer.cells.length; j++) {
        const cell = layer.cells[j]!;
        if (Math.abs(x - cell.x) > layer.radius || Math.abs(z - cell.z) > layer.radius) continue;
        layer.index.array.set(cell.indices, count);
        count += cell.indices.length;
      }
      layer.index.needsUpdate = true;
      layer.geo.setDrawRange(0, count);
    }
  }
}
