import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import type { Track, Station } from '../shared/circuit/track';
import { MeshBatch, type Disposable, type Point } from './mesh-batch';
import { NearbyInstances, type Placement } from './nearby-instances';

export function offset(p: Station, r: number, h: number, along = 0): Point {
  return [
    p.x + p.rx * r + p.rz * along,
    p.y + h + p.bank * r + p.grade * along,
    p.z + p.rz * r - p.rx * along,
  ];
}

// Graded shoulders meet a lower, irregular valley floor. Keep a spatial clearance
// grid so trees beside a hairpin never appear in the other lane.
export function landscape({ points, id }: Track, scene: THREE.Scene, resources: Disposable[]) {
  const grass = new MeshBatch(),
    rng = new SeededRng(36829);
  const step = 12;
  const grid = new Map<number, { d: number; y: number; x: number; z: number }>();
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    for (const side of [-1, 1]) {
      const r = side * (a.runoff + (side < 0 ? a.left : a.right)),
        t = side * (b.runoff + (side < 0 ? b.left : b.right));
      grass.quad(
        0x576931,
        offset(a, r, 0.02),
        offset(b, t, 0.02),
        offset(b, t, -16),
        offset(a, r, -16),
      );
    }
    if (i % 3) continue;
    for (let j = -12; j <= 12; j++)
      for (let k = -12; k <= 12; k++) {
        const x = (Math.round(a.x / step) + j) * step,
          z = (Math.round(a.z / step) + k) * step;
        const key = x * 65536 + z,
          d = Math.hypot(x - a.x, z - a.z) - Math.max(a.left, a.right) - a.runoff;
        const old = grid.get(key);
        if (old && old.d < d) continue;
        const hills =
          Math.sin(x * 0.021 + z * 0.01) * 0.48 +
          Math.cos(z * 0.045) * 0.25 +
          Math.sin((x + z) * 0.012) * 0.4;
        const y = a.y - 8 + Math.max(0, d - 5) * (0.17 + hills * 0.22);
        grid.set(key, { d, y, x, z });
      }
  }
  const pos: number[] = [],
    indices: number[] = [],
    colors: number[] = [],
    c = new THREE.Color();
  const vertices = new Map<number, number>(),
    trees: Placement[] = [];
  const p0 = points[0]!;
  function inPits(x: number, z: number) {
    const dx = x - p0.x,
      dz = z - p0.z;
    const s = dx * p0.rz - dz * p0.rx;
    if (id === 'south' && s > -130 && s < 255 && Math.abs(dx * p0.rx + dz * p0.rz) < 35)
      return true;
    if (id === 'north' && Math.abs(s) < 75 && Math.abs(dx * p0.rx + dz * p0.rz) < 40) return true;
    return id === 'gp' && s > -175 && s < 425 && Math.abs(dx * p0.rx + dz * p0.rz) < 72;
  }
  for (const [key, { x, y, z, d }] of grid) {
    vertices.set(key, pos.length / 3);
    pos.push(x, y, z);
    c.setHex(0x809648).multiplyScalar(0.75 + 0.23 * Math.cos(z * 0.029) + rng.range(0, 0.12));
    colors.push(c.r, c.g, c.b);
    if (d < 13 || inPits(x, z)) continue;
    const dense = id !== 'gp' || d > 72;
    if (!dense && rng.next() > 0.18) continue;
    for (let j = 0; j < (dense ? 3 : 1); j++) {
      const size = rng.range(18, 33);
      trees.push({
        center: [x + rng.range(-5, 5), y - 6, z + rng.range(-5, 5)],
        size: [size, size, size],
        yaw: rng.next() * Math.PI,
        color: rng.next() > 0.6 ? 0x8d9e52 : 0x527851,
      });
    }
  }
  for (const [key, v] of vertices) {
    const east = vertices.get(key + step * 65536),
      south = vertices.get(key + step),
      corner = vertices.get(key + step * 65536 + step);
    if (east !== undefined && south !== undefined && corner !== undefined)
      indices.push(v, south, east, east, south, corner);
  }
  for (let i = 0; i < points.length; i += id === 'gp' ? 6 : 2) {
    const p = points[i]!;
    for (const side of [-1, 1]) {
      const r = side * (p.runoff + (side < 0 ? p.left : p.right) + rng.range(5, 11));
      const [x, y, z] = offset(p, r, -10);
      if (inPits(x, z) || (id === 'gp' && i % 36 < 18)) continue;
      if (
        id === 'north' &&
        ((p.s > 17800 && p.s < 19600 && side < 0) ||
          (p.s > 13200 && p.s < 14300 && side > 0) ||
          i % 140 < 22)
      )
        continue;
      const cell = grid.get(Math.round(x / step) * step * 65536 + Math.round(z / step) * step);
      if (!cell || cell.d < 3 || Math.abs(cell.y - y) > 5) continue;
      const h = rng.range(16, 27);
      trees.push({
        center: [x, Math.min(y, cell.y - 3), z],
        size: [h, h, h],
        color: rng.next() > 0.5 ? 0x688143 : 0x39604a,
        yaw: rng.next() * Math.PI,
      });
    }
  }
  const terrain = new THREE.BufferGeometry();
  terrain.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrain.setIndex(indices);
  terrain.computeVertexNormals();
  const side = grass.build();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(side, mat), new THREE.Mesh(terrain, mat));
  resources.push(side, mat, terrain);
  const map = spruce(rng);
  const treeMat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.43 });
  const planes = new THREE.BufferGeometry();
  const v: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 0; i < 3; i++) {
    const x = 0.24 * Math.sin((i * Math.PI) / 3),
      z = 0.24 * Math.cos((i * Math.PI) / 3),
      k = i * 4;
    v.push(-x, 0, -z, x, 0, z, -x, 1, -z, x, 1, z);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  planes.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  planes.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  planes.setIndex(idx);
  planes.computeVertexNormals();
  const forest = new NearbyInstances(trees, planes, treeMat, 5);
  forest.mesh.castShadow = true;
  scene.add(forest.mesh);
  resources.push(forest, map);
  return forest;
}

function spruce(rng: SeededRng) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#554436';
  g.fillRect(125, 17, 6, 495);
  for (let i = 0; i < 220; i++) {
    const y = 405 - i * 1.81;
    const extent = (0.35 * y + 4) * rng.range(0.45, 1) * (i % 2 ? -1 : 1);
    const shade = 90 + Math.round((400 - y) * 0.23 + rng.range(-35, 35));
    for (let j = 0; j < 44; j++) {
      const f = j / 44,
        x = 128 + extent * f;
      const light = shade + Math.round(f * 40);
      g.fillStyle = 'rgb(' + light + ',' + light + ',' + light + ')';
      g.beginPath();
      g.ellipse(
        x,
        y + f * Math.abs(extent) * 0.24 + rng.range(-4, 4),
        1.4 + y * 0.01,
        3 + y * 0.022,
        rng.range(-1, 1),
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
