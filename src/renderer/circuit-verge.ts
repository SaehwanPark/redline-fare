import * as THREE from 'three';
import { MeshLambertNodeMaterial, type Node } from 'three/webgpu';
import {
  cameraProjectionMatrix,
  cameraWorldMatrix,
  cameraPosition,
  cameraViewMatrix,
  attribute,
  varying,
  screenCoordinate,
  screenSize,
  positionView,
  vec4,
  vec3,
  vec2,
  texture,
  select,
  mix,
} from 'three/tsl';
import { woodland, type grove } from './circuit-grove';
import { SeededRng } from '../shared/math';
import type { Disposable } from './mesh-batch';

const turfSpan = 24,
  bladeFrequency = 0.136;
// Reconstruct the ground at the pixel centre. Derivatives across narrow
// triangles can select different texels under the fence or tree canopy.
function projection() {
  const focal = cameraProjectionMatrix
    .mul(vec4(0, 1, 0, 0))
    .y.mul(screenSize.y)
    .mul(0.5);
  const xy = screenCoordinate.floor().add(0.5).sub(screenSize.mul(0.5)).mul(vec2(1, -1));
  const ray = vec3(xy.div(focal), -1);
  const plane = varying(attribute('groundPlane', 'vec4')).setInterpolation('flat');
  const normal = cameraViewMatrix.mul(vec4(plane.xyz, 0)).xyz;
  const slope = normal.dot(ray);
  const safe = select(slope.lessThan(0), slope.min(-0.01), slope.max(0.01));
  // Bound extrapolation on a ridge seen almost edge on.
  const depth = positionView.z.negate();
  const distance = plane.w
    .sub(plane.xyz.dot(cameraPosition))
    .div(safe)
    .clamp(depth.mul(0.95), depth.mul(1.05));
  const point = cameraWorldMatrix.mul(vec4(ray.mul(distance), 1)).xz;
  // The derivatives of the ray/plane intersection keep the long and short
  // axes of the projected pixel distinct on the steeper cuttings.
  const gradient = (step: Node<'vec3'>) =>
    cameraWorldMatrix.mul(
      vec4(
        step
          .sub(ray.mul(normal.dot(step).div(safe)))
          .mul(distance)
          .div(focal),
        0,
      ),
    ).xz;
  return { point, dx: gradient(vec3(1, 0, 0)), dy: gradient(vec3(0, 1, 0)) };
}

// Bake a single red channel of ambient occlusion from the actual stands.
// Unlike a projected sun shadow the cool patch beneath a tree remains
// visible on the unlit side. It never reaches the pavement material.
function undergrowth(
  geo: THREE.BufferGeometry,
  stands: ReturnType<typeof grove>,
  resources: Disposable[],
  { point, dx, dy }: ReturnType<typeof projection>,
) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const step = Math.max(2, (max.x - min.x) / 4095, (max.z - min.z) / 4095);
  const w = Math.ceil((max.x - min.x) / step) + 1,
    h = Math.ceil((max.z - min.z) / step) + 1;
  const data = new Uint8Array(w * h).fill(255);
  for (const type of woodland) {
    const low = type === 'bracken' || type === 'scree' || type === 'hazel';
    for (const e of stands[type]) {
      const x = (e.center[0] - min.x) / step,
        z = (e.center[2] - min.z) / step;
      const r = Math.max(1.18, ((low ? 0.48 : 0.4) * e.size[0]) / step);
      const strength = type === 'bracken' ? 0.32 : 0.75;
      for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(h - 1, z + r); j++) {
        for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(w - 1, x + r); i++) {
          const t = 1 - ((i - x) ** 2 + (j - z) ** 2) / (r * r);
          if (t <= 0) continue;
          const k = j * w + i;
          data[k] = Math.max(16, Math.round(data[k]! * (1 - t * t * strength)));
        }
      }
    }
  }
  const mask = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  mask.minFilter = THREE.LinearMipmapLinearFilter;
  mask.magFilter = THREE.LinearFilter;
  mask.generateMipmaps = true;
  mask.needsUpdate = true;
  resources.push(mask);
  const footprint = dx.length().max(dy.length()).mul(1.6);
  const coords = point.sub(vec2(min.x, min.z)).div(step).add(0.5).div(vec2(w, h));
  const canopy = texture(mask, coords).level(footprint.div(step).max(1).log2()).r;
  return mix(vec3(0.19, 0.28, 0.48), vec3(1), canopy);
}

// A seamless patch of turf projected onto all the surrounding hills. The UVs
// stay in world metres so there are no seams or scale changes between cells.
export function hillside(
  geo: THREE.BufferGeometry,
  stands: ReturnType<typeof grove>,
  resources: Disposable[],
  nodes: boolean,
) {
  if (!nodes) {
    const uv: number[] = [];
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) uv.push(pos.getX(i) / turfSpan, pos.getZ(i) / turfSpan);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  }
  const size = 512,
    rng = new SeededRng(339);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#e8e8e3';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const x = rng.next() * size,
      y = rng.next() * size;
    const r = rng.range(3, i < 140 ? 65 : 16);
    const turn = rng.next() * Math.PI;
    g.fillStyle = rng.next() > 0.6 ? '#fff6af48' : '#17312d22';
    for (let dx = -size; dx <= size; dx += size)
      for (let dy = -size; dy <= size; dy += size) {
        if (x + dx < -r || x + dx > size + r || y + dy < -r || y + dy > size + r) continue;
        g.beginPath();
        g.ellipse(x + dx, y + dy, r, r * 0.57, turn, 0, 2 * Math.PI);
        g.fill();
      }
  }
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const shade = (rng.next() + rng.next() - 1) * 86;
    for (let j = 0; j < 3; j++) img.data[i + j] = img.data[i + j]! + shade;
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = nodes
    ? new MeshLambertNodeMaterial({ vertexColors: true, side: THREE.DoubleSide })
    : new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide });
  if (mat instanceof MeshLambertNodeMaterial) {
    const surface = projection();
    const roots = undergrowth(geo, stands, resources, surface);
    const carpet = (frequency: number) =>
      texture(map, surface.point.mul(frequency)).grad(
        surface.dx.mul(frequency * 1.32),
        surface.dy.mul(frequency * 1.32),
      );
    const fine = carpet(bladeFrequency).r;
    mat.colorNode = carpet(1 / turfSpan)
      .rgb.mul(fine.mul(0.74).add(0.61))
      .mul(roots);
  }
  resources.push(map, mat);
  return mat;
}
