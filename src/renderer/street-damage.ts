import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  mix,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  uv,
  vec3,
} from 'three/tsl';
import type { PotholeDef } from '../shared/city-pack';
import type { Disposable } from './mesh-batch';

// The tyre query is a circle with a vertical lip. Keep that boundary
// within a millimetre even at the largest hole, including float packing.
export function holeGeometry(holes: readonly PotholeDef[]) {
  const pos: number[] = [],
    radii: number[] = [],
    index: number[] = [],
    local: number[] = [];
  for (const h of holes) {
    const steps = 96;
    const first = pos.length / 3;
    const point = (u: number, v: number) => {
      pos.push(h.x + h.radiusM * u, 0.022, h.z + h.radiusM * v);
      local.push(u, v);
      radii.push(h.radiusM, h.depthM);
    };
    point(0, 0);
    for (let i = 0; i < steps; i++) {
      const phi = (i * Math.PI * 2) / steps;
      point(Math.cos(phi), Math.sin(phi));
      index.push(first, first + 1 + ((i + 1) % steps), first + 1 + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(local, 2));
  g.setAttribute('hole', new THREE.Float32BufferAttribute(radii, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Intersect the view ray with the cylindrical wall or its bottom. The
// opening covers the original ground and paint, so no depth cutouts or
// changes to the continuous ground under the car are necessary.
function chippedAsphalt(noise: THREE.DataTexture) {
  const mat = new MeshStandardNodeMaterial();
  const rim = uv();
  const hole = attribute('hole', 'vec2');
  const eye = cameraPosition.sub(positionWorld);
  const offset = eye.xz.mul(hole.y.negate()).div(eye.y.max(0.02));
  const step = offset.div(hole.x);
  const a = step.dot(step).max(1e-8);
  const b = step.dot(rim);
  const c = rim.dot(rim).oneMinus().max(0);
  const hit = b.mul(b).add(a.mul(c)).sqrt().sub(b).div(a).clamp(0, 1);
  const wall = smoothstep(0.992, 1.012, rim.add(step).length());
  const surface = positionWorld.xz.add(offset.mul(hit));
  const crush = texture(noise, surface.mul(0.242));
  const stones = texture(noise, surface.mul(0.088));
  const edge = rim.add(step.mul(hit));
  const grit = crush.r.sub(0.5);
  const vein = stones.b.add(crush.g.mul(0.19)).sub(0.55).abs();
  const fissure = smoothstep(0.005, 0.029, vein);
  const rubble = stones.g.mul(0.59).add(crush.g.mul(0.41)).add(grit.mul(0.43));
  const pebble = smoothstep(0.49, 0.847, rubble);
  const gravel = mix(vec3(0.027, 0.032, 0.038), vec3(0.178, 0.156, 0.129), pebble);
  const wear = smoothstep(0.705, 1, edge.length().add(stones.g.sub(0.5).mul(0.258)));
  const floor = gravel.mul(wear.mul(-0.73).add(1)).mul(fissure.mul(0.667).add(0.333));
  const rock = mix(vec3(0.051, 0.041, 0.036), vec3(0.257, 0.211, 0.17), pebble);
  const side = rock.mul(hit.mul(-0.782).add(1));
  const normal = vec3(
    edge.x.negate().mul(wall),
    wall.oneMinus().max(0.173),
    edge.y.negate().mul(wall),
  );
  const chip = vec3(grit, 0, stones.g.sub(0.5)).mul(0.51);
  mat.colorNode = mix(floor, side, wall).mul(grit.add(1));
  mat.normalNode = transformNormalToView(normal.add(chip).normalize());
  mat.roughnessNode = stones.g.mul(0.335).add(0.589);
  return mat;
}

export function addHoles(
  holes: readonly PotholeDef[],
  group: THREE.Group,
  resources: Disposable[],
  noise: THREE.DataTexture | null,
) {
  if (!holes.length) return;
  const geometry = holeGeometry(holes);
  const material = noise
    ? chippedAsphalt(noise)
    : new THREE.MeshStandardMaterial({ color: 0x454141 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  group.add(mesh);
  resources.push(geometry, material);
}
