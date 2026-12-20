import * as THREE from 'three';
import { SeededRng } from '../shared/math';

// A single locally drawn twig silhouette. Opaque cutouts avoid sorting the
// differently oriented leaves against one another or against transparent lights.
export function leafTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Foliage mask requires a 2D canvas');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 128, 128);
  const rng = new SeededRng(821);
  ctx.translate(64, 64);
  for (let i = 0; i < 11; i++) {
    ctx.rotate(2.4);
    const length = rng.range(32, 56);
    ctx.fillStyle = '#b8c298';
    ctx.fillRect(0, -1.2, length, 2.4);
    for (let j = 0; j < 9; j++) {
      const side = j % 2 ? 1 : -1;
      const pos = length * (0.12 + j * 0.103);
      const r = rng.range(6, 12);
      ctx.fillStyle = j < 4 ? '#bfcdad' : rng.next() < 0.45 ? '#fffcdc' : '#ecf5da';
      ctx.beginPath();
      ctx.ellipse(pos, side * r * 0.55, r, r * 0.46, side * rng.range(0.45, 1.18), 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return map;
}

// Use just the outer vertices of the same crown. Close foliage instances
// receive shadows, while the simpler base geometry casts them at all ranges.
export function leafSprays(crown: THREE.BufferGeometry) {
  const position = crown.getAttribute('position');
  const normal = crown.getAttribute('normal');
  const color = crown.getAttribute('color');
  const seen = new Set<string>();
  const points: number[] = [],
    tints: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const rng = new SeededRng(3184);
  const point = new THREE.Vector3(),
    along = new THREE.Vector3(),
    up = new THREE.Vector3();
  function add(k: number) {
    const x = point.x,
      z = point.z;
    const outward = x * normal.getX(k) + z * normal.getZ(k);
    if (outward < 0.19 && normal.getY(k) < 0.4) return;
    const size = rng.range(0.48, 0.81);
    const theta = Math.atan2(x, z) + rng.range(-0.96, 0.96);
    const lean = rng.range(-0.46, 0.6);
    const tint = rng.range(0.94, 1.25);
    along.set(Math.cos(theta), 0, -Math.sin(theta)).multiplyScalar(size);
    up.set(-Math.sin(theta) * lean, 1, -Math.cos(theta) * lean).multiplyScalar(size * 0.86);
    const i = points.length / 3;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      points.push(x + along.x * u + up.x * v, point.y + up.y * v, z + along.z * u + up.z * v);
      normals.push(normal.getX(k), normal.getY(k) * 0.83 + 0.27, normal.getZ(k));
      tints.push(color.getX(k) * tint, color.getY(k) * tint, color.getZ(k) * tint);
      uvs.push(0.5 + 0.5 * u, 0.5 + 0.5 * v);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const corner = new THREE.Vector3();
  for (let k = 0; k < position.count; k++) {
    point.fromBufferAttribute(position, k);
    const key = point.toArray().join(',');
    if (!seen.has(key)) {
      seen.add(key);
      add(k);
    }
    if (k % 6 === 0) {
      point
        .add(corner.fromBufferAttribute(position, k + 1))
        .add(corner.fromBufferAttribute(position, k + 2))
        .multiplyScalar(1 / 3);
      add(k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}
