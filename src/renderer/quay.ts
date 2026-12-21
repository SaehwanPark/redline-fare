import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  dot,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { SeededRng } from '../shared/math';
import { createCanvas } from './textures';
import type { Disposable } from './mesh-batch';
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
    bridge: number[] = [],
    ramp: number[] = [],
    indices: number[] = [];
  const c = Math.cos(zone.yawRad),
    s = Math.sin(zone.yawRad);
  for (const cell of cells) {
    const first = coordinates.length / 3;
    // The two bridge ends and, on either side of I-676, the diagonal
    // parapet. Interpolate signed distance to the ramp across the water.
    const min = Math.min(...cell.map((p) => p.z));
    const max = Math.max(...cell.map((p) => p.z));
    let nx = 0,
      nz = 0,
      offset = 1;
    for (const [i, a] of cell.entries()) {
      const b = cell[(i + 1) % cell.length]!;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      if (Math.abs(dx) < 1e-5 || Math.abs(dz) < 1e-5) continue;
      const length = Math.hypot(dx, dz);
      nx = dz / length;
      nz = -dx / length;
      offset = a.x * nx + a.z * nz;
    }
    for (const p of cell) {
      const x = p.x - zone.x,
        z = p.z - zone.z;
      const u = (x * c - z * s) / (2 * zone.halfWidthX),
        v = (x * s + z * c) / (2 * zone.halfLengthZ);
      coordinates.push(u, 0, v);
      uv.push(u + 0.5, 0.5 - v);
      bridge.push(min, max);
      ramp.push(nx, nz, Math.max(0, offset - p.x * nx - p.z * nz));
    }
    for (let j = 2; j < cell.length; j++) indices.push(first, first + j, first + j - 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('bridgeEnds', new THREE.Float32BufferAttribute(bridge, 2));
  g.setAttribute('rampPlane', new THREE.Float32BufferAttribute(ramp, 3));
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

// Match the two road decals on vertical surfaces without adding lights
// or a shadow pass. Store the bumper and the lamp spacing in metres.
export class QuayBeam {
  readonly bumper = new THREE.Vector3();
  readonly axis = new THREE.Vector3();
}

// A continuous course of scored stone. Project in metres so the colour
// of each pier can change without stretching the stonework to fit it.
export function cutStone(resources: Disposable[], roughness: number, beam: QuayBeam) {
  const { canvas, ctx } = createCanvas(512);
  canvas.height = 128;
  const rng = new SeededRng(932);
  const bevel = (x: number, y: number, w: number, h: number) => {
    const shade = rng.range(209, 245);
    ctx.fillStyle = 'rgb(' + (shade + 4) + ',' + shade + ',' + (shade - 4) + ')';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#282724ac';
    ctx.fillRect(x, y, 1.1, h);
    ctx.fillRect(x, y, w, 1.3);
    ctx.fillStyle = '#fffde99b';
    ctx.fillRect(x + 1.2, y + 1.3, w - 1.2, 1.7);
    ctx.fillRect(x + 1.2, y + 1.3, 1.25, h - 1.3);
    ctx.fillStyle = '#230d093e';
    ctx.fillRect(x, y + h - 1.3, w, 1.3);
    ctx.fillRect(x + w - 1.25, y, 1.25, h);
  };
  for (const [y, h, w, offset] of [
    [0, 15, 128, 0],
    [15, 6, 128, 0],
    [21, 27, 64, 0],
    [48, 27, 64, 32],
    [75, 28, 64, 0],
    [103, 25, 128, 64],
  ] as const) {
    for (let x = -offset; x < 512; x += w) bevel(x, y, w, h);
  }
  for (let i = 0; i < 103; i++) {
    const x = rng.range(0, 512),
      y = 21,
      d = rng.range(8, 73);
    const drip = ctx.createLinearGradient(x, y, x, y + d);
    drip.addColorStop(0, '#39363445');
    drip.addColorStop(1, '#1a191600');
    ctx.fillStyle = drip;
    ctx.fillRect(x, y, rng.range(1.13, 8), d);
  }
  const stain = ctx.createLinearGradient(0, 0, 0, 128);
  stain.addColorStop(0, '#0000');
  stain.addColorStop(0.153, '#0000');
  stain.addColorStop(0.171, '#241a1382');
  stain.addColorStop(0.31, '#0000');
  stain.addColorStop(0.74, '#0000');
  stain.addColorStop(1, '#1c160fab');
  ctx.fillStyle = stain;
  ctx.fillRect(0, 0, 512, 128);
  const image = ctx.getImageData(0, 0, 512, 128);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (rng.next() + rng.next() - 1) * 34;
    for (let j = i; j < i + 3; j++) image.data[j] = image.data[j]! + grain;
  }
  ctx.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;
  resources.push(map);
  const along = positionWorld.x.sub(positionWorld.z).div(4.76);
  const material = new MeshStandardNodeMaterial({ roughness });
  const stone = texture(map, vec2(along, positionWorld.y.div(1.19))).rgb;
  material.colorNode = stone.mul(1.325);
  const nose = uniform(beam.bumper),
    axis = uniform(beam.axis);
  const to = positionWorld.xz.sub(nose.xy);
  const ahead = dot(to, axis.xy);
  const distance = ahead.max(0);
  const side = dot(to, vec2(axis.y, axis.x.negate())).abs().sub(nose.z);
  const height = positionWorld.y.sub(0.58).add(distance.mul(0.021));
  const u = side.div(distance.mul(0.134).add(0.49));
  const v = height.div(distance.mul(0.041).add(0.312));
  const pair = u.mul(u).add(v.mul(v)).negate().exp();
  const incidence = dot(normalWorldGeometry.xz, axis.xy).negate().max(0);
  const gain = smoothstep(-0.18, 0.17, ahead).mul(smoothstep(0.78, 12.1, distance).oneMinus());
  material.emissiveNode = stone
    .mul(vec3(0.88, 0.724, 0.51))
    .mul(pair)
    .mul(incidence)
    .mul(gain)
    .mul(axis.z);
  return material;
}
