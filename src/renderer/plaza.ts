import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  mix,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  vec3,
} from 'three/tsl';
import type { WorldLayout } from '../shared/world-layout';
import type { BuildingBlockDef } from '../shared/road-graph';
import { sidewalk } from '../shared/street-border';
import { plinth } from './block-design';
import type { Disposable } from './mesh-batch';
import { squareInlay } from './liberty-square';
import { groundMap } from './civic-ground';

const size = 1024;
const reach = 24;
const margin = 12;

// One texel covers just under two metres. Encode distances, not a picture
// of the joints: the inlay stays crisp next to the wheel on either GPU.
// R is ambient visibility, G is distance to a facade, B is warm stone,
// A is distance to a kerb. Each channel tapers to its neutral value.
export function forecourtField(layout: WorldLayout) {
  const field = new Uint8Array(size * size * 4).fill(255);
  const extent = layout.halfExtentM;
  const step = (extent * 2) / size;
  const index = (m: number) => Math.max(0, Math.min(size, Math.floor((m + extent) / step)));
  function cover(
    x: number,
    z: number,
    width: number,
    length: number,
    yaw: number,
    limit: number,
    mark: (k: number, d: number) => void,
  ) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const dx = width * Math.abs(c) + length * Math.abs(s) + limit;
    const dz = width * Math.abs(s) + length * Math.abs(c) + limit;
    const x1 = index(x + dx),
      z1 = index(z + dz);
    for (let j = index(z - dz); j <= z1 && j < size; j++) {
      const v = (j + 0.5) * step - extent - z;
      for (let i = index(x - dx); i <= x1 && i < size; i++) {
        const u = (i + 0.5) * step - extent - x;
        const a = Math.max(0, Math.abs(c * u - s * v) - width);
        const b = Math.max(0, Math.abs(s * u + c * v) - length);
        const d = a * a + b * b;
        if (d < limit * limit) mark(4 * (j * size + i), Math.sqrt(d));
      }
    }
  }
  const shade = (k: number, occlusion: number) => {
    field[k] = Math.min(field[k]!, Math.round((1 - occlusion) * 255));
  };
  const tint = new THREE.Color();
  function facade(
    x: number,
    z: number,
    w: number,
    l: number,
    h: number,
    yaw: number,
    color: number,
  ) {
    tint.setHex(color);
    const brick = THREE.MathUtils.smoothstep(tint.r - tint.b, 0.025, 0.23);
    cover(x, z, w, l, yaw, reach, (k, d) => {
      const proximity = Math.round((255 * d) / reach);
      const fade = 1 - THREE.MathUtils.smoothstep(d, 0, reach);
      const depth = Math.max(0, d - plinth.depth);
      shade(k, fade * (0.19 + 0.47 * Math.exp(-depth * 0.573)) * Math.min(1, h / 15));
      if (proximity < field[k + 1]!) {
        field[k + 1] = proximity;
        field[k + 2] = Math.round(255 * (1 - brick * fade));
      }
    });
  }
  for (const b of layout.buildings ?? [])
    facade(b.centerX, b.centerZ, b.halfWidthX, b.halfLengthZ, b.heightM, b.yawRad ?? 0, b.colorHex);
  for (const b of layout.landmarks ?? [])
    facade(b.x, b.z, b.halfWidthX, b.halfLengthZ, b.heightM, b.yawRad, b.primaryColorHex);
  for (const curb of layout.curbs) {
    cover(
      curb.centerX,
      curb.centerZ,
      curb.halfWidthX,
      curb.halfLengthZ,
      curb.yawRad,
      margin,
      (k, d) => {
        field[k + 3] = Math.min(field[k + 3]!, Math.round((255 * d) / margin));
      },
    );
  }
  for (const t of layout.street?.trees ?? []) {
    const reach = t.size[0] * 5.5;
    cover(t.center[0], t.center[2], 0, 0, 0, reach, (k, d) => {
      shade(k, 0.37 * (1 - THREE.MathUtils.smoothstep(d, 0, reach)));
    });
  }
  return field;
}

export function forecourt(layout: WorldLayout, stone: THREE.Texture, resources: Disposable[]) {
  const map = new THREE.DataTexture(forecourtField(layout), size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  resources.push(map);
  const field = texture(map, positionWorld.xz.div(2 * layout.halfExtentM).add(0.5));
  const paving = texture(stone, positionWorld.xz.mul(0.105));
  const weather = texture(stone, positionWorld.zx.mul(0.0291));
  const wall = field.g.mul(reach);
  const kerb = field.a.mul(margin);
  const behind = kerb.sub(sidewalk.offset + sidewalk.width * 0.5 - 0.34);
  const edge = wall.sub(plinth.depth).min(behind);
  // Parallel bands around the shop fronts and the backs of the
  // footways. Keep the sky-lit central courts free of guide colours.
  const band = smoothstep(0.253, 0.342, edge.sub(1.52).abs()).oneMinus();
  const banding = smoothstep(0.045, 0.126, edge.sub(1.52).abs().sub(0.495).abs()).oneMinus();
  const cut = smoothstep(0.049, 0.133, edge.sub(2.51).abs()).oneMinus();
  const apron = smoothstep(0.91, 1.16, edge).oneMinus();
  const step = smoothstep(0, 0.91, edge);
  const bright = mix(vec3(0.83, 0.935, 0.99), vec3(1.045, 0.541, 0.38), field.b.oneMinus());
  const trim = mix(vec3(0.405, 0.483, 0.55), vec3(1.222, 1, 0.75), banding);
  const tone = mix(bright, trim, band.max(banding)).mul(cut.mul(-0.46).add(1));
  const ashlar = mix(paving.rgb, weather.rgb, apron.mul(0.67));
  const patina = weather.g.sub(0.233).mul(1.13);
  const surface = ashlar
    .mul(tone)
    .mul(patina.add(0.946))
    .mul(field.r)
    .mul(step.mul(0.461).add(0.539));
  const mat = new MeshStandardNodeMaterial();
  const hall = layout.landmarks?.find((lm) => lm.kind === 'independence_hall');
  mat.colorNode = hall ? surface.mul(squareInlay(hall, resources)) : surface;
  mat.roughnessNode = paving.g.mul(0.35).add(0.716).sub(band.mul(0.268)).sub(banding.mul(0.325));
  mat.metalnessNode = banding.mul(0.44).add(0.042);
  mat.normalNode = transformNormalToView(
    vec3(paving.r.sub(0.257).mul(0.44), 1, patina.mul(0.157)).normalize(),
  );
  return mat;
}

// The raised paving at each storefront has its own scale. Measure
// recess depth from the facade, even at a corner of a rotated block.
export function shopApron(
  blocks: readonly BuildingBlockDef[],
  geo: THREE.BoxGeometry,
  resources: Disposable[],
) {
  const widths = new Float32Array(blocks.length * 2);
  blocks.forEach((b, i) => {
    widths[2 * i] = b.halfWidthX + plinth.depth;
    widths[2 * i + 1] = b.halfLengthZ + plinth.depth;
  });
  geo.setAttribute('apronWidth', new THREE.InstancedBufferAttribute(widths, 2));
  const stone = groundMap('plaza');
  resources.push(stone);
  const local = attribute('position', 'vec3').xz.abs().mul(-2).add(1);
  const edge = local.mul(attribute('apronWidth', 'vec2'));
  const inward = edge.x.min(edge.y);
  const joint = smoothstep(0.018, 0.062, inward.sub(0.231).abs());
  const light = smoothstep(0.05, 1.91, inward.mul(-1).add(plinth.depth));
  const grain = texture(stone, positionWorld.xz.mul(0.129));
  const base = mix(
    vec3(0.346, 0.401, 0.431),
    vec3(0.937, 0.908, 0.85),
    smoothstep(0.19, 0.282, inward),
  );
  const mat = new MeshStandardNodeMaterial();
  mat.colorNode = grain.rgb.mul(base).mul(light.mul(0.779).add(0.207)).mul(joint.mul(0.7).add(0.3));
  mat.roughnessNode = grain.g.mul(0.497).add(0.665);
  return mat;
}
