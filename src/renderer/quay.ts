import * as THREE from 'three';
import type { WaterZoneDef } from '../shared/city-pack';
import type { WallDef, WorldLayout } from '../shared/world-layout';
import type { Placement } from '../shared/street-border';

// Keep a continuous UV field across the convex river cells. The surface
// and its normals use the same local frame as the original unit plane.
export function riverPlane(
  zone: WaterZoneDef,
  cells: NonNullable<WorldLayout['street']>['rivers'][number]['cells'],
) {
  const coordinates: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const c = Math.cos(zone.yawRad),
    s = Math.sin(zone.yawRad);
  for (const cell of cells) {
    const first = coordinates.length / 3;
    for (const p of cell) {
      const x = p.x - zone.x,
        z = p.z - zone.z;
      const u = (x * c - z * s) / (2 * zone.halfWidthX),
        v = (x * s + z * c) / (2 * zone.halfLengthZ);
      coordinates.push(u, 0, v);
      uv.push(u + 0.5, 0.5 - v);
    }
    for (let j = 2; j < cell.length; j++) indices.push(first, first + j, first + j - 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Split the masonry into coping, reveals and piers. The full base stays in
// the permanent perimeter batch, including when the camera crosses a tile.
export function perimeter(walls: readonly WallDef[]) {
  const parts: Placement[] = [];
  for (const wall of walls) {
    if (wall.fixture && wall.fixture !== 'quay') continue;
    const { centerX, centerZ, yawRad: yaw, halfLengthZ, halfWidthX, heightM: h } = wall;
    const depth = halfLengthZ * 2;
    const layer = (
      along: number,
      d: number,
      bottom: number,
      top: number,
      color: number,
      w = 2 * halfWidthX,
    ) => {
      parts.push({
        center: [
          centerX + Math.sin(yaw) * along,
          (bottom + top) / 2,
          centerZ + Math.cos(yaw) * along,
        ],
        size: [w, top - bottom, d],
        color,
        yaw,
      });
    };
    if (!wall.fixture) {
      layer(0, depth, 0, h, 0x64748b);
      continue;
    }
    layer(0, depth, 0, 0.229, 0x4a5059);
    layer(0, depth, h - 0.196, h - 0.135, 0x3d4751);
    layer(0, depth, h - 0.135, h, 0xb3afa4);
    const count = Math.ceil(depth / 5.8),
      step = depth / count;
    for (let j = 0; j < count; j++) {
      const at = -halfLengthZ + step * (j + 0.5);
      const width = Math.min(step * 0.15, 0.41);
      const length = (step - width) / 2;
      const stone = j % 3 === 1 ? 0x817e76 : 0x8c8880;
      for (const side of [-1, 1])
        layer(at + (side * (width + length)) / 2, length, 0.229, h - 0.196, stone);
      layer(at, width, 0.229, 0.716, 0x615e58);
      layer(at, width, 0.716, 0.844, 0xe5ad54);
      layer(at, width, 0.844, h - 0.196, 0x524f4b);
    }
  }
  return parts;
}
