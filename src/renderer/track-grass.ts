import * as THREE from 'three';
import { MeshLambertNodeMaterial } from 'three/webgpu';
import {
  attribute,
  varying,
  vec3,
  cameraPosition,
  dot,
  mix,
  positionLocal,
  smoothstep,
  normalWorldGeometry,
  transformNormalToView,
} from 'three/tsl';
import type { Strip } from '../shared/circuit/ribbon';
import type { Track } from '../shared/circuit/track';
import type { Plant } from './circuit-grove';
import { SeededRng } from '../shared/math';
import type { CircuitRegions } from './circuit-regions';
import type { Disposable } from './mesh-batch';

const shades = [0x556731, 0x5e7434, 0x677638, 0x717d42, 0x747a3a, 0x6b7b42];
const reach = 0.355;

// Use the same diagonal as the drivable floor. Return the derivatives
// in world coordinates to tilt the entire tuft into its support plane.
function support(xyz: number[], a: number, b: number, c: number) {
  const x = xyz[a]!,
    y = xyz[a + 1]!,
    z = xyz[a + 2]!;
  const dx = xyz[b]! - x,
    dy = xyz[b + 1]! - y,
    dz = xyz[b + 2]! - z;
  const ex = xyz[c]! - x,
    ey = xyz[c + 1]! - y,
    ez = xyz[c + 2]! - z;
  const det = dx * ez - dz * ex;
  if (Math.abs(det) < 0.02) return;
  const grade = [(dy * ez - dz * ey) / det, (dx * ey - dy * ex) / det] as const;
  if (Math.hypot(...grade) > 0.68) return;
  return (u: number, v: number) => ({
    grade,
    center: [x + dx * u + ex * v, y + dy * u + ey * v, z + dz * u + ez * v] as const,
  });
}

export function grassRoots(track: Track, tiles: readonly { floor: Strip }[]) {
  const list: Plant[] = [];
  const rng = new SeededRng(71188);
  for (const { floor } of tiles)
    for (const [k, index] of floor.segments.entries()) {
      const a = track.points[index]!,
        b = track.points[(index + 1) % track.points.length]!;
      const width = Math.min(a.runoff, b.runoff) - 0.85;
      if (width < reach * 2 || a.kerb || b.kerb) continue;
      const margin = reach / width;
      const historic = track.id === 'south';
      const length = (track.closed ? b.s || track.length : b.s) - a.s;
      const hill = 0.5 + 0.5 * Math.cos(a.x * 0.125 + a.z * 0.152);
      const count = Math.floor(length * (0.81 + hill * 1.33 + (historic ? 0.91 : 0)) + rng.next());
      for (const side of [-1, 1]) {
        const p = 3 * (18 * k + (side < 0 ? 0 : 14));
        const first = support(floor.xyz, p, p + 6, p + 9);
        const second = support(floor.xyz, p, p + 9, p + 3);
        if (!first || !second) continue;
        for (let j = 0; j < count; j++) {
          const along = rng.range(0.112, 0.888);
          const field = rng.next();
          const edge = rng.next() < 0.37 ? field : 1 - field ** 3;
          const fraction = margin + (1 - 2 * margin) * edge;
          const across = side < 0 ? 1 - fraction : fraction;
          const base =
            across > along ? first(across - along, along) : second(across, along - across);
          const height = (historic ? 0.163 : 0.121) * rng.range(0.39, 1.04) * (0.61 + 0.64 * edge);
          const spread = rng.range(0.53, 1);
          list.push({
            ...base,
            size: [spread, height, spread],
            color: shades[Math.floor(rng.next() * shades.length)]!,
            yaw: rng.range(-Math.PI, Math.PI),
          });
        }
      }
    }
  return list;
}

// Give each blade a continuous bent silhouette but a single pigment
// and shading normal. Interpolated gradients on a sub-pixel triangle
// can extrapolate past the tip on multisampled backends.
export function tuft() {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const rng = new SeededRng(2317);
  for (let i = 0; i < 29; i++) {
    const angle = i * 2.399963;
    const x = Math.cos(angle),
      z = Math.sin(angle);
    const r = 0.234 * Math.sqrt(i / 29);
    const w = rng.range(0.011, 0.034);
    const height = rng.range(0.38, 1.08) * (1 - 1.53 * r);
    const bend = rng.range(0.026, 0.099);
    const k = positions.length / 3;
    const light = rng.range(0.41, 1.03) * (0.78 + height * 0.22);
    const point = (side: number, lean: number, y: number) => {
      normals.push(x, 1, z);
      const radius = r + lean;
      positions.push(radius * x - z * side, y, z * radius + x * side);
      colors.push(light, light * 1.075, light * 0.854);
    };
    point(-w, 0, -0.158);
    point(w, 0, -0.158);
    point(-w * 0.59, bend * 0.23, height * 0.585);
    point(w * 0.59, bend * 0.23, height * 0.585);
    point(0, bend, height);
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

export function layGrass(
  track: Track,
  tiles: readonly { floor: Strip }[],
  scene: THREE.Scene,
  region: CircuitRegions,
  resources: Disposable[],
) {
  const material = new MeshLambertNodeMaterial({ side: THREE.DoubleSide, vertexColors: true });
  const root = attribute('groundPoint', 'vec3');
  const local = root.xz.sub(cameraPosition.xz);
  const fade = smoothstep(14 * 14, 53 * 53, dot(local, local));
  // Cells are swapped at least 128 m away. Collapse each tuft into its
  // own root well before the renderer switches the containing group.
  material.positionNode = mix(positionLocal, root, fade);
  // Treat the folded, translucent blades as a canopy. The upper face
  // receives most light from above, even under a grazing headlight.
  material.normalNode = transformNormalToView(normalWorldGeometry);
  // Tips narrower than one pixel can extrapolate the receiving position
  // past the tuft. Sample the shadow above the shared root of each clump.
  material.receivedShadowPositionNode = varying(root)
    .setInterpolation('flat')
    .add(vec3(0, 0.031, 0));
  region.plants(scene, 'grass', grassRoots(track, tiles), tuft(), material, resources);
}
