import { crossing } from './city-skyline';
import { reflectionProfile, setbacks } from './river-profile';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  dot,
  float,
  Fn,
  fract,
  max,
  mix,
  positionWorld,
  smoothstep,
  step,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import type { WaterZoneDef } from '../shared/city-pack';
import type { WorldLayout } from '../shared/world-layout';
import type { Disposable } from './mesh-batch';
import type { Night } from './shop-glass';

export function riverFinish(
  layout: WorldLayout,
  w: WaterZoneDef,
  waves: THREE.Texture,
  horizon: THREE.Color,
  night: NonNullable<Night>,
  resources: Disposable[],
) {
  const profile = reflectionProfile(layout, w);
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
  const dx = ray.x.add(slope.x.mul(0.79));
  const dz = ray.z.add(slope.x.mul(0.348));
  const angle = ray.y.abs().add(slope.y.mul(0.76)).max(0);
  const east = step(0, dx);
  const bank = east.mul(2).sub(1).mul(w.halfWidthX).add(w.x);
  const remaining = bank.sub(positionWorld.x).abs();
  const inverse = max(1e-6, dx.abs()).reciprocal();
  const ends = attribute('bridgeEnds', 'vec2');
  const along = mix(ends.x, ends.y, step(0, dz))
    .sub(positionWorld.z)
    .abs()
    .div(max(1e-6, dz.abs()));
  const ramp = attribute('rampPlane', 'vec3');
  const diagonal = ramp.z.div(max(1e-6, dot(ramp.xy, vec2(dx, dz))));
  const distance = remaining.mul(inverse).min(along).min(diagonal);
  const wall = layout.street?.rivers[0]?.walls[0];
  if (!wall) throw Error('Missing river wall');
  const over = smoothstep(
    wall.heightM - 0.16,
    wall.heightM + 0.21,
    angle.mul(distance).add(positionWorld.y),
  );
  water.colorNode = vec3(0.024, 0.084, 0.119).mul(night.mul(-0.47).add(1));
  water.emissiveNode = Fn(() => {
    const cover = float(0).toVar(),
      glow = float(0).toVar();
    // Walk outwards from the river. Evaluate the reflected ray at each
    // setback, including the clear space below a crown and between clubs.
    for (const [i, [west, right]] of setbacks.entries()) {
      const travel = remaining.add(mix(float(west), float(right), east)).mul(inverse);
      const hitZ = positionWorld.z.add(travel.mul(dz)).sub(w.z);
      const height = angle.mul(travel).add(positionWorld.y);
      const uv = vec2(
        hitZ.div(2 * w.halfLengthZ).add(0.5),
        east.add(i * 2 + 0.5).div(setbacks.length * 2),
      );
      const band = texture(profile, uv).level(float(0));
      const top = band.r.mul(63.75);
      const bottom = band.g.mul(15.9375);
      const strength = step(0.35, top)
        .mul(step(hitZ.abs(), w.halfLengthZ))
        .mul(smoothstep(116, 366, travel).oneMinus());
      const inside = smoothstep(bottom.sub(0.38), bottom.add(0.24), height)
        .mul(smoothstep(top.sub(0.52), top.add(0.66), height).oneMinus())
        .mul(strength);
      const open = cover.oneMinus();
      const lit = band.a
        .mul(smoothstep(4.6, 5.7, height))
        .mul(smoothstep(7.6, 8.64, height).oneMinus());
      const roof = band.b.mul(smoothstep(0.068, 0.68, height.sub(top).abs()).oneMinus());
      glow.addAssign(lit.add(roof).mul(open).mul(strength));
      cover.assign(cover.max(inside));
    }
    // The arch is upstream of the last playable cell. Its actual span,
    // rise and deck height determine the broken highlight under the bridge.
    const crossingProfile = crossing(w, layout.halfExtentM);
    const length = positionWorld.z
      .sub(crossingProfile.z + crossingProfile.offset)
      .div(max(1e-6, dz.negate()));
    const x = positionWorld.x.add(length.mul(dx)).sub(w.x).div(crossingProfile.span);
    const y = angle.mul(length).add(positionWorld.y);
    const bow = x.mul(x).oneMinus().mul(crossingProfile.rise).add(crossingProfile.deck);
    const steel = smoothstep(0.9, 4.2, y.sub(bow).abs()).oneMinus().mul(step(x.abs(), 1));
    const deck = smoothstep(1.7, 4.7, y.sub(crossingProfile.foot).abs())
      .oneMinus()
      .mul(step(x.abs(), 2.7));
    const hangers = fract(x.mul(crossingProfile.hangers).add(0.5)).sub(0.5).abs();
    const rods = smoothstep(0.04, 0.169, hangers)
      .oneMinus()
      .mul(step(crossingProfile.foot, y))
      .mul(step(y, bow));
    const bridge = steel
      .max(deck)
      .max(rods.mul(0.73))
      .mul(smoothstep(440, 777, length).oneMinus());
    cover.assign(cover.max(bridge.mul(0.87)));
    const lamps = smoothstep(0.017, 0.21, hangers)
      .oneMinus()
      .mul(smoothstep(0.33, 2.77, y.sub(crossingProfile.lampHeight).abs()).oneMinus())
      .mul(step(x.abs(), 2.7));
    const arc = vec3(0.139, 0.318, 0.512)
      .mul(steel)
      .add(vec3(1.22, 0.622, 0.261).mul(lamps))
      .mul(smoothstep(210, 537, length).oneMinus());

    const reflection = over.mul(cover.mul(-0.82).add(1));
    const sheen = angle.mul(-5.3).exp().mul(0.437);
    return mix(vec3(0.035, 0.044, 0.061), sky, reflection.mul(0.82).add(0.142))
      .mul(sheen)
      .add(vec3(0.812, 0.502, 0.223).mul(glow).add(arc).mul(night).mul(sheen).mul(over));
  })();
  return water;
}
