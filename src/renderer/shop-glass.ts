import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  dot,
  float,
  floor,
  fract,
  fwidth,
  max,
  min,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  step,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { shopHeight, styles, type Shop } from './block-design';
import type { buildFacades } from './facades';
import type { Disposable, Point } from './mesh-batch';
import { displays, stores } from './retail-atlas';

export type Night = ReturnType<typeof buildFacades>['night'];
export type Front = (offset: number, y: number, depth: number) => Point;

// Metres in the tangent plane. Trace through a row of physical-width
// windows, not one stretched interior across the entire street.
function displayGlass(map: THREE.Texture, night: NonNullable<Night>) {
  const material = new MeshStandardNodeMaterial();
  const bay = attribute('bay', 'vec4');
  const paint = attribute('color', 'vec3');
  const width = bay.x;
  const profile = bay.w.round();
  const x = uv().x.mul(width),
    y = uv().y.mul(shopHeight);
  const aa = fwidth(x).max(fwidth(y)).clamp(0.014, 0.196);
  const eye = cameraPosition.sub(positionWorld);
  const n = normalWorldGeometry;
  const forward = dot(eye, n).abs().max(0.18);
  const gaze = vec2(eye.x.mul(n.z).sub(eye.z.mul(n.x)), eye.y)
    .div(forward)
    .negate();

  const fascia = step(2.5, profile);
  const arch = step(3.5, profile).mul(step(4.5, profile).oneMinus());
  const transom = step(2.5, profile).mul(step(3.5, profile).oneMinus());
  const dx = min(x, width.sub(x));
  const door = x.sub(bay.y);
  const half = mix(0.65, 0.86, step(9, width));
  const inset = door.abs().sub(half);
  const isDoor = smoothstep(aa.negate(), aa, inset).oneMinus();
  const nearEdge = dx.sub(mix(0.264, 0.413, fascia));
  const count = width.div(mix(1.825, 2.61, transom)).round();
  const unit = width.div(count);
  const sash = fract(x.div(unit)).sub(0.5);
  const roof = arch.mul(sash.mul(2).pow2()).mul(0.56).negate().add(3.09).add(transom.mul(0.21));
  const low = y.sub(mix(0.44, 0.163, isDoor));
  const opening = min(nearEdge, min(roof.sub(y), low));
  const reveal = smoothstep(aa.negate(), aa, opening);
  const post = max(float(0.5).sub(sash.abs()).mul(unit), isDoor);
  const joints = min(min(post, inset.abs()), y.sub(transom.mul(0.33).add(2.22)).abs());
  const pane = reveal.mul(smoothstep(float(0.075).sub(aa), aa.add(0.075), joints));

  // Limit the parallax at oblique angles where the side jamb is visible.
  const shift = gaze.mul(0.69).clamp(-1.6, 1.6);
  const cells = width.div(6.2).round().max(1);
  const local = vec2(
    fract(x.add(shift.x).div(width).mul(cells)),
    y.add(shift.y).div(3.06).clamp(0.01, 0.99),
  );
  const index = bay.z.round();
  const tile = vec2(index.mod(4), float(3).sub(floor(index.div(4))));
  const interior = texture(map, local.mul(0.954).add(0.023).add(tile).mul(0.25)).rgb;
  const shadow = smoothstep(0, 0.48, min(nearEdge, roof.sub(y)))
    .mul(0.57)
    .add(0.43);
  // Roll some shades down at night. Leave the transom lit above them.
  const drawn = index.mod(3).lessThan(0.5).select(1, 0).mul(night);
  const stripe = fract(y.mul(8.4)).sub(0.5).abs();
  const blind = mix(
    vec3(0.116, 0.146, 0.155),
    vec3(0.212, 0.223, 0.214),
    smoothstep(0.04, 0.19, stripe),
  );
  const mask = drawn.mul(smoothstep(2.26, 2.35, y).oneMinus()).mul(isDoor.oneMinus());
  const cabinet = mix(interior, blind, mask).mul(shadow).mul(isDoor.mul(-0.84).add(1));
  const grazing = forward.div(eye.length().max(0.2)).clamp(0, 1).oneMinus().pow2();
  const ground = smoothstep(-0.96, 0.12, gaze.y);
  const horizon = mix(vec3(0.236, 0.329, 0.44), vec3(0.075, 0.115, 0.158), ground);
  const reflection = horizon.mul(grazing.mul(1.15).add(0.42)).mul(night.mul(-0.87).add(1));
  const glass = cabinet.mul(0.176).add(reflection);

  // Brass door pull, polished frame edges and a stone footing. These
  // details stay on the solid plane, even at bumper height.
  const pull = max(door.sub(half.mul(0.59)).abs().sub(0.036), y.sub(1.16).abs().sub(0.38));
  const metal = smoothstep(aa.negate(), aa, pull).oneMinus();
  const trim = mix(
    paint.mul(0.65),
    vec3(0.62, 0.507, 0.36),
    smoothstep(0.051, 0.101, joints).oneMinus().mul(0.33),
  );
  const stone = mix(paint, vec3(0.426, 0.368, 0.301), step(0, nearEdge).oneMinus());
  const surround = mix(stone, trim, reveal).mul(smoothstep(0.01, 0.29, y).mul(0.58).add(0.42));
  material.colorNode = mix(mix(surround, glass, pane), vec3(0.8, 0.52, 0.218), metal);
  material.roughnessNode = mix(0.76, 0.239, pane);
  material.metalnessNode = pane.mul(0.278);
  material.emissiveNode = cabinet
    .mul(pane)
    .mul(float(0.061).add(night.mul(0.39)).mul(drawn.mul(-0.83).add(1)));
  return material;
}

export class DisplayWindows {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly bays: number[] = [];
  private readonly indices: number[] = [];

  add(at: Front, shop: Shop) {
    const i = this.positions.length / 3;
    const { offset, width, sign, profile, door } = shop;
    const tint = new THREE.Color(stores[sign]![1]);
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      this.positions.push(...at(offset + (u - 0.5) * width, shopHeight * v, 0));
      this.uvs.push(u, v);
      this.colors.push(tint.r, tint.g, tint.b);
      this.bays.push(width, width / 2 + door, sign, styles.indexOf(profile));
    }
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  build(group: THREE.Group, resources: Disposable[], night: Night) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('bay', new THREE.Float32BufferAttribute(this.bays, 4));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    const mat = night
      ? displayGlass(this.map(resources), night)
      : new THREE.MeshStandardMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    resources.push(geo, mat);
  }
  private map(resources: Disposable[]) {
    const map = displays();
    resources.push(map);
    return map;
  }
}
