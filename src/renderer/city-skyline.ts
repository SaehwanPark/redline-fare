import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  dot,
  floor,
  fract,
  fwidth,
  hash,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { SeededRng } from '../shared/math';
import type { WaterZoneDef } from '../shared/city-pack';
import { MeshBatch, type Disposable } from './mesh-batch';
import type { Night } from './shop-glass';

export function crossing(river: WaterZoneDef, edge: number) {
  const span = river.halfWidthX * 1.87;
  return {
    span,
    x: river.x,
    z: -edge - 17,
    rise: span * 0.334,
    deck: 15.89,
    foot: 14,
    hangers: 12,
    offset: 7.1,
    lampHeight: 16.46,
  };
}

// A scenic crossing beyond the river's northern limit. All the feet
// and the skyline stay outside the playable city, even at the corners.
function viaduct(batch: MeshBatch, river: WaterZoneDef, edge: number) {
  const { x, z, span, rise: arch, deck, foot, hangers, offset } = crossing(river, edge);
  const steel = 0x30485b;
  batch.box(steel, [span * 5.4, 3.725, 16], [x, foot, z]);
  batch.box(0x8c969b, [span * 5.4, 0.695, 16.05], [x, 16.24, z]);
  for (const side of [-1, 1]) {
    for (const k of [1, 1.75, 2.5]) {
      const at = x + side * k * span;
      batch.box(0x695d58, [5.8, 14, 14], [at, 7, z]);
      batch.box(0x8f8681, [8.1, 2.1, 15.2], [at, 11.4, z]);
      batch.box(0x524d4d, [7.2, 2.5, 14.8], [at, 1.25, z]);
    }
    // Separate the lower chord and deck rail from the steel arch.
    const outside = z + side * 8.12;
    batch.box(0x1d3441, [span * 5.4, 0.378, 0.431], [x, 12.21, outside]);
    batch.box(0x577785, [span * 5.4, 0.22, 0.348], [x, 15.47, outside]);
    batch.box(0x314456, [span * 5.4, 0.194, 0.344], [x, 17.394, outside]);
    for (let k = -32; k <= 32; k++) {
      const at = x + (k * span) / hangers;
      batch.box(0x253c4d, [0.26, 3.2, 0.316], [at, 13.78, outside]);
      batch.box(0x314456, [0.144, 1.01, 0.171], [at, 16.936, outside]);
    }
    const end = z + side * offset;
    const height = (u: number) => deck + (1 - u * u) * arch;
    for (let j = -hangers; j < hangers; j++) {
      const u = j / hangers,
        v = (j + 1) / hangers;
      const rise = height(v) - height(u),
        run = span / hangers;
      batch.add(
        new THREE.BoxGeometry(Math.hypot(run, rise) + 0.27, 2.09, 1.975)
          .rotateZ(Math.atan2(rise, run))
          .translate(x + ((u + v) * span) / 2, (height(u) + height(v)) / 2, end),
        steel,
      );
      if (j > -hangers) {
        batch.box(steel, [0.654, height(u) - 15, 0.595], [x + u * span, (15 + height(u)) / 2, end]);
        batch.box(0x243440, [1.18, 1.86, 1.24], [x + u * span, 16.89, end]);
        if (side > 0 && j % 2 === 0)
          batch.box(steel, [0.666, 0.945, offset * 2], [x + u * span, height(u), z]);
      }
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
  const firstSteel = roofs.vertexCount;
  viaduct(roofs, river, edge);
  const g = roofs.build();
  // Match the float mix factor on both backends. An unnormalised byte
  // selects an integer shader input but a floating-point pointer in WebGL2,
  // causing the entire skyline and bridge draw to be rejected.
  const isBuilding = new Float32Array(roofs.vertexCount);
  isBuilding.fill(1, 0, firstSteel);
  g.setAttribute('building', new THREE.BufferAttribute(isBuilding, 1));
  return g;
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
  // Buildings and steel share a draw. Keep the lit windows on facades.
  const bridge = crossing(river, edge);
  const x = positionWorld.x.sub(bridge.x).div(bridge.span);
  const top = x.mul(x).oneMinus().mul(bridge.rise).add(bridge.deck);
  const edgeLight = smoothstep(0.23, 0.698, height.sub(top).sub(0.46).abs()).oneMinus();
  const spots = fract(x.mul(bridge.hangers).add(0.5)).sub(0.5).abs();
  const lamp = smoothstep(0.015, 0.12, spots)
    .oneMinus()
    .mul(smoothstep(0.16, 0.541, height.sub(bridge.lampHeight).abs()).oneMinus());
  const steel = face
    .add(vec3(0.224, 0.438, 0.544).mul(edgeLight).mul(night).mul(step(x.abs(), 1)))
    .add(vec3(1.48, 0.753, 0.249).mul(lamp).mul(night));
  const skyline = mix(steel, mix(face, windows, glass), attribute('building', 'float'));
  mat.colorNode = mix(skyline, sky, haze.clamp(0, 1));
  mat.opacityNode = smoothstep(716, 835, depth).oneMinus();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.renderOrder = -10;
  group.add(mesh);
  resources.push(mat, geometry);
}
