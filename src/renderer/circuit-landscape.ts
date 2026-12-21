import { hillside } from './circuit-verge';
import type { CircuitBatches } from './circuit-batches';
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
export function landscape(
  { points, id, length }: Track,
  scene: THREE.Scene,
  resources: Disposable[],
  batches: CircuitBatches,
) {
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
        offset(b, t + side * 1.8, -12),
        offset(a, r + side * 1.8, -12),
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
        const y =
          a.y -
          3.7 -
          Math.abs(a.bank) * (a.right + a.runoff) +
          Math.max(0, d - 4) * (0.164 + hills * 0.21);
        grid.set(key, { d, y, x, z });
      }
  }
  const pos: number[] = [],
    indices: number[] = [],
    colors: number[] = [],
    c = new THREE.Color();
  const vertices = new Map<number, number>(),
    trees: Placement[] = [],
    broadleaf: Placement[] = [],
    nearPine: Placement[] = [],
    nearLeaf: Placement[] = [],
    shrubs: Placement[] = [];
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
    // Ambient occlusion under the tree line, open grass on the sunny ridges.
    const shade = d > 12 && (id !== 'gp' || d > 72) ? 0.48 : 0.8;
    const meadow = Math.cos(0.033 * x + 0.019 * z) + Math.sin(0.082 * z - 0.041 * x);
    c.setHex(meadow < -0.8 ? 0x81843e : meadow > 1.2 ? 0x638443 : 0x758544).multiplyScalar(
      shade + 0.15 * Math.cos(z * 0.029) + rng.range(0, 0.16),
    );
    colors.push(c.r, c.g, c.b);
    if (d < 16.5 || inPits(x, z)) continue;
    const dense = id !== 'gp' || d > 72;
    if (!dense && rng.next() > 0.18) continue;
    for (let j = 0; j < (dense ? 3 : 1); j++) {
      const wide = rng.next() < 0.23;
      const size = wide ? rng.range(13, 22) : rng.range(15, 30);
      (wide ? broadleaf : trees).push({
        center: [x + rng.range(-4, 4), y - 3.6, z + rng.range(-4, 4)],
        size: [size, size, size],
        yaw: rng.next() * Math.PI,
        color: wide
          ? rng.next() > 0.43
            ? 0xa8b95e
            : 0x85a85b
          : rng.next() > 0.7
            ? 0x80a65e
            : 0x4f805c,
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
      const r = side * (p.runoff + (side < 0 ? p.left : p.right) + rng.range(10, 16));
      const [x, y, z] = offset(p, r, -5);
      if (inPits(x, z) || (id === 'gp' && i % 36 < 18)) continue;
      if (
        id === 'north' &&
        ((p.s > 17800 && p.s < 19600 && side < 0) ||
          (p.s > 13200 && p.s < 14300 && side > 0) ||
          i % 140 < 22)
      )
        continue;
      const cell = grid.get(Math.round(x / step) * step * 65536 + Math.round(z / step) * step);
      if (!cell || cell.d < 12 || Math.abs(cell.y - y) > 6) continue;
      const wide = rng.next() < 0.54;
      const h = wide ? rng.range(11, 19) : rng.range(16, 26);
      (wide ? nearLeaf : nearPine).push({
        center: [x, Math.min(y, cell.y - 1.6), z],
        size: [h, h, h],
        color: wide
          ? rng.next() > 0.87
            ? 0xc2ad59
            : 0x80a855
          : rng.next() > 0.5
            ? 0x6f964d
            : 0x436c4c,
        yaw: rng.next() * Math.PI,
      });
      if (rng.next() > 0.2) {
        const near = side * ((side < 0 ? p.left : p.right) + p.runoff + rng.range(4.6, 7.2));
        const [sx, sy, sz] = offset(p, near, -3.2);
        const close = grid.get(Math.round(sx / step) * step * 65536 + Math.round(sz / step) * step);
        if (close && close.d > 3 && Math.abs(close.y - sy) < 4)
          shrubs.push({
            center: [sx, sy, sz],
            size: [8, rng.range(5, 9), 8],
            color: rng.next() > 0.4 ? 0x9bbe57 : 0x629248,
            yaw: rng.next() * Math.PI,
          });
      }
    }
  }
  const terrain = new THREE.BufferGeometry();
  terrain.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrain.setIndex(indices);
  terrain.computeVertexNormals();
  const side = grass.build();
  batches.add(terrain);
  batches.add(side);
  const valley = hillside(terrain, resources);
  // Project the same turf across the steep cut under the raised shoulders.
  // Its axis follows each station so vertical faces don't stretch a single row.
  const bankUV: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const u = points[i]!.s / 18;
    const v = (points[i + 1]?.s ?? length) / 18;
    for (let j = 0; j < 2; j++) bankUV.push(u, 0, v, 0, v, 0.7, u, 0, v, 0.7, u, 0.7);
  }
  side.setAttribute('uv', new THREE.Float32BufferAttribute(bankUV, 2));
  const banks = new THREE.Mesh(side, valley.material);
  banks.receiveShadow = true;
  scene.add(banks, valley);
  resources.push(side, terrain);
  const canopy = leaves(rng);
  const pine = spruce(rng);
  resources.push(pine, canopy);
  const layers = [
    stand(trees, pine, 0.235, 5, 2, false),
    stand(broadleaf, canopy, 0.37, 5, 2, false),
    stand(nearPine, pine, 0.26, 4, 3, true),
    stand(nearLeaf, canopy, 0.37, 4, 3, true),
    stand(shrubs, canopy, 0.37, 2, 3, true),
  ];
  return {
    update(x: number, z: number) {
      for (let i = 0; i < layers.length; i++) layers[i]!.update(x, z);
    },
  };
  function stand(
    entries: Placement[],
    map: THREE.CanvasTexture,
    spread: number,
    radius: number,
    n: number,
    shadow: boolean,
  ) {
    const treeMat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.43 });
    const planes = new THREE.BufferGeometry();
    const v: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = spread * Math.sin((i * Math.PI) / n),
        z = spread * Math.cos((i * Math.PI) / n),
        k = i * 4;
      v.push(-x, 0, -z, x, 0, z, -x, 1, -z, x, 1, z);
      uv.push(0, 0, 1, 0, 0, 1, 1, 1);
      idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    planes.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    planes.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    planes.setIndex(idx);
    planes.computeVertexNormals();
    const forest = new NearbyInstances(entries, planes, treeMat, radius);
    forest.mesh.castShadow = shadow;
    forest.mesh.receiveShadow = shadow;
    scene.add(forest.mesh);
    resources.push(forest);
    return forest;
  }
}
function leaves(rng: SeededRng) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#6b4b36';
  g.fillRect(185, 180, 14, 332);
  for (let i = 0; i < 12; i++) {
    g.strokeStyle = '#594331';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(192, 394 - i * 8);
    g.lineTo(rng.range(60, 324), rng.range(130, 315));
    g.stroke();
  }
  // Several overlapping, irregular clumps, lighter on the sunward edge.
  for (let i = 0; i < 62; i++) {
    const angle = i * 2.39,
      r = Math.sqrt(rng.next()),
      x = 192 + Math.cos(angle) * r * 135,
      y = 204 + Math.sin(angle) * r * 143;
    const size = rng.range(26, 54);
    for (let j = 0; j < 92; j++) {
      const a = j * 2.39,
        d = Math.sqrt(rng.next()) * size,
        dy = d * Math.sin(a);
      const l = Math.round(207 - y * 0.25 - dy * 0.63 + rng.range(-31, 38));
      g.fillStyle = 'rgb(' + l + ',' + l + ',' + l + ')';
      g.beginPath();
      g.ellipse(x + d * Math.cos(a), y + dy, rng.range(4, 11), rng.range(4, 8), a, 0, Math.PI * 2);
      g.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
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
