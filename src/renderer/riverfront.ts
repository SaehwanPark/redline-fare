import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  dot,
  floor,
  fract,
  fwidth,
  hash,
  max,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  step,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { SeededRng } from '../shared/math';
import type { WaterZoneDef } from '../shared/city-pack';
import type { WorldLayout } from '../shared/world-layout';
import { MeshBatch, type Disposable } from './mesh-batch';
import type { Night } from './shop-glass';

// A scenic crossing beyond the river's northern limit. All the feet
// and the skyline stay outside the playable city, even at the corners.
function viaduct(batch: MeshBatch, river: WaterZoneDef, edge: number) {
  const x = river.x,
    z = -edge - 17;
  const span = river.halfWidthX * 1.87;
  const steel = 0x30485b;
  batch.box(steel, [span * 5.4, 3.725, 16], [x, 14, z]);
  batch.box(0x8c969b, [span * 5.4, 0.695, 16.05], [x, 16.24, z]);
  for (const side of [-1, 1]) {
    for (const k of [1, 1.75, 2.5]) batch.box(0x695d58, [5.8, 14, 14], [x + side * k * span, 7, z]);
    const end = z + side * 7.1;
    const height = (u: number) => 15.89 + (1 - u * u) * span * 0.334;
    for (let j = -12; j < 12; j++) {
      const u = j / 12,
        v = (j + 1) / 12;
      const rise = height(v) - height(u),
        run = span / 12;
      batch.add(
        new THREE.BoxGeometry(Math.hypot(run, rise) + 0.27, 2.09, 1.975)
          .rotateZ(Math.atan2(rise, run))
          .translate(x + ((u + v) * span) / 2, (height(u) + height(v)) / 2, end),
        steel,
      );
      if (j > -12)
        batch.box(steel, [0.654, height(u) - 15, 0.595], [x + u * span, (15 + height(u)) / 2, end]);
    }
  }
}

export function skylineGeometry(edge: number, river: WaterZoneDef) {
  const roofs = new MeshBatch();
  const rng = new SeededRng(14792);
  const palette = [0x70838d, 0x43596d, 0x626068, 0x878682, 0x635450, 0x48465a];
  for (const side of [0, 1, 2, 3]) {
    const yaw = (side * Math.PI) / 2;
    for (const row of [0, 1]) {
      for (let along = -edge; along < edge;) {
        const w = rng.range(21, 56),
          d = rng.range(28, 54);
        const start = along + w / 2;
        const back = edge + 35 + row * 79 + rng.range(0, 25) + d / 2;
        const cluster = 0.5 + Math.cos(start * 0.014 + side) * 0.5;
        const h = rng.range(12, 46) + row * rng.range(24, 83) * cluster;
        const tint = palette[Math.floor(rng.next() * palette.length)]!;
        const block = (scale: number, base: number, height: number, color: number) =>
          roofs.add(
            new THREE.BoxGeometry(w * scale, height, d * scale)
              .translate(start, base + height / 2, -back)
              .rotateY(yaw),
            color,
          );
        block(1, 0, h, tint);
        block(1.019, h, 0.693, 0x3c4955);
        if (row && rng.next() < 0.7) {
          const cap = h * rng.range(0.058, 0.28);
          block(0.734, h, cap, tint);
          block(0.45, h + cap, cap * 0.33, 0x394856);
          if (rng.next() < 0.3) block(0.027, h + cap * 1.31, 13.2, 0x645f5c);
        }
        along += w + rng.range(2, 22);
      }
    }
  }
  viaduct(roofs, river, edge);
  return roofs.build();
}

export function buildSkyline(
  group: THREE.Group,
  edge: number,
  river: WaterZoneDef,
  horizon: THREE.Color,
  night: NonNullable<Night>,
  resources: Disposable[],
) {
  const geometry = skylineGeometry(edge, river);
  const mat = new MeshBasicNodeMaterial({ fog: false, transparent: true });
  const tone = attribute('color', 'vec3');
  const depth = cameraPosition.sub(positionWorld).length();
  const sky = uniform(horizon);
  const normal = normalWorldGeometry;
  const height = positionWorld.y;
  const angle = dot(normal, vec3(-0.61, 0.56, 0.56))
    .mul(0.29)
    .add(0.78);
  const face = tone.mul(angle).mul(night.mul(-0.85).add(1));
  const tile = vec2(positionWorld.x.add(positionWorld.z).div(3.21), height.div(3.89));
  const roll = hash(dot(floor(tile), vec2(1, 733)));
  const uv = fract(tile);
  const glass = step(0.26, uv.x)
    .mul(step(0.39, uv.y))
    .mul(smoothstep(0.36, 0.88, fwidth(tile).y).oneMinus());
  const emit = vec3(1, 0.64, 0.283).mul(step(0.791, roll)).mul(night).mul(0.264);
  const windows = face.mul(0.63).add(emit);
  const distance = smoothstep(25, 947, depth);
  const haze = distance.mul(0.554).add(smoothstep(1, 84, height).oneMinus().mul(0.108));
  mat.colorNode = mix(mix(face, windows, glass), sky, haze.clamp(0, 1));
  mat.opacityNode = smoothstep(716, 835, depth).oneMinus();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.renderOrder = -10;
  group.add(mesh);
  resources.push(mat, geometry);
}

// Bake a two-bank height profile from the actual riverside props. A ripple
// shifts the reflection ray in bank coordinates, with no second scene pass.
function banks(layout: WorldLayout, w: WaterZoneDef) {
  const n = 2048;
  const data = new Uint8Array(n * 2);
  const put = (x: number, z: number, size: number, height: number) => {
    const dx = x - w.x;
    const reach = Math.abs(dx) - w.halfWidthX;
    if (reach < 0 || reach > 249) return;
    const side = dx < 0 ? 0 : n;
    const a = ((z - w.z + w.halfLengthZ) * n) / (2 * w.halfLengthZ);
    const value = Math.min(255, Math.round((height * 5 * 69) / (69 + reach)));
    for (let i = Math.max(0, Math.floor(a - size)); i < Math.min(n, Math.ceil(a + size)); i++) {
      data[side + i] = Math.max(data[side + i]!, value);
    }
  };
  for (const t of layout.street?.trees ?? [])
    put(t.center[0], t.center[2], t.size[0] * 1.82, t.size[1] * 8.04);
  for (const b of layout.buildings ?? []) put(b.centerX, b.centerZ, b.halfLengthZ, b.heightM);
  for (const l of layout.landmarks ?? []) put(l.x, l.z, l.halfLengthZ, l.heightM);
  const tex = new THREE.DataTexture(data, n, 2, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function riverFinish(
  layout: WorldLayout,
  w: WaterZoneDef,
  waves: THREE.Texture,
  horizon: THREE.Color,
  night: NonNullable<Night>,
  resources: Disposable[],
) {
  const profile = banks(layout, w);
  resources.push(profile);
  const water = new MeshStandardNodeMaterial({
    normalMap: waves,
    normalScale: new THREE.Vector2(0.19, 0.335),
    roughness: 0.245,
    metalness: 0.129,
  });
  const sky = uniform(horizon);
  const ray = positionWorld.sub(cameraPosition).normalize();
  const wave = texture(waves).rg.sub(0.5);
  const fine = texture(waves, positionWorld.xz.mul(0.137)).rg.sub(0.5);
  const slope = wave.mul(0.112).add(fine.mul(0.051));
  const direction = ray.x.add(slope.x.mul(1.19));
  const east = step(0, direction);
  const bank = east.mul(2).sub(1).mul(w.halfWidthX).add(w.x);
  const along = bank.sub(positionWorld.x).abs().div(max(0.034, direction.abs()));
  const hit = positionWorld.z.add(along.mul(ray.z.add(slope.x)));
  const uv = vec2(
    hit
      .sub(w.z)
      .div(2 * w.halfLengthZ)
      .add(0.5),
    east.mul(0.5).add(0.25),
  );
  const top = texture(profile, uv).r.mul(51);
  const angle = ray.y.abs().add(slope.y).max(0);
  const cross = angle.mul(along);
  const reflection = mix(
    smoothstep(top.sub(1.8), top.add(2.4), cross),
    0.756,
    smoothstep(76, 292, along),
  );
  const sheen = angle.mul(-5.3).exp().mul(0.437);
  water.colorNode = vec3(0.024, 0.084, 0.119).mul(night.mul(-0.47).add(1));
  water.emissiveNode = mix(vec3(0.035, 0.044, 0.061), sky, reflection.mul(0.82).add(0.142)).mul(
    sheen,
  );
  return water;
}
