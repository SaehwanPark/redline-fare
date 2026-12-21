import { Color, Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import {
  dot,
  float,
  fract,
  max,
  min,
  mix,
  normalView,
  output,
  positionViewDirection,
  positionWorld,
  reflectVector,
  smoothstep,
  step,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { WorldLayout } from '../shared/world-layout';
import type { PoleSnapshot } from '../shared/types';
import { fallenPole } from './fallen-pole';

const slots = 8;
const vectors = () => Array.from({ length: slots }, () => new Vector4());

// Nearby facades and the actual arm-end lamps supply parallax in the car
// finish. The distant probe still supplies sky and diffuse lighting. No
// cube-camera passes, readback or scene changes while the car moves.
export class BodyReflections {
  private readonly boxes = vectors();
  private readonly colors = vectors();
  private readonly lamps = vectors();
  private readonly lights;
  private readonly walls;
  private readonly glow = uniform(0);
  private x = Infinity;
  private z = Infinity;
  private revision = -1;

  constructor(layout: WorldLayout) {
    this.walls = (layout.buildings ?? [])
      .filter((b) => !b.yawRad)
      .map((b) => ({
        ...b,
        color: new Color(b.colorHex),
      }));
    this.lights = layout.street!.lamps.map((l) => ({
      x: l.center[0] - 3.27 * Math.cos(l.yaw),
      z: l.center[2] + 3.27 * Math.sin(l.yaw),
      pole: l.poleId!,
    }));
  }

  update(x: number, z: number, night: number, poles?: PoleSnapshot) {
    this.glow.value = night;
    const revision = poles?.revision ?? 0;
    if (revision === this.revision && (this.x - x) ** 2 + (this.z - z) ** 2 < 4) return;
    this.x = x;
    this.z = z;
    this.revision = revision;
    let n = 0;
    for (let i = 0; i < this.walls.length && n < slots; i++) {
      const w = this.walls[i]!;
      const dx = Math.max(0, Math.abs(w.centerX - x) - w.halfWidthX);
      const dz = Math.max(0, Math.abs(w.centerZ - z) - w.halfLengthZ);
      if (dx * dx + dz * dz > 70 ** 2) continue;
      this.boxes[n]!.set(w.centerX, w.centerZ, w.halfWidthX, w.halfLengthZ);
      this.colors[n++]!.set(w.color.r, w.color.g, w.color.b, w.heightM);
    }
    while (n < slots) this.colors[n++]!.w = -1;
    n = 0;
    for (let i = 0; i < this.lights.length && n < slots; i++) {
      const l = this.lights[i]!;
      if ((l.x - x) ** 2 + (l.z - z) ** 2 > 25 ** 2 || fallenPole(poles, l.pole)) continue;
      this.lamps[n++]!.set(l.x, 7.38, l.z, 1);
    }
    while (n < slots) this.lamps[n++]!.w = 0;
  }

  finish(glass: boolean) {
    const walls = uniformArray<'vec4'>(this.boxes, 'vec4');
    const colors = uniformArray<'vec4'>(this.colors, 'vec4');
    const lamps = uniformArray<'vec4'>(this.lamps, 'vec4');
    const r = reflectVector;
    const ray = r.xz;
    const sign = step(vec2(0), ray).mul(2).sub(1);
    const inv = sign.div(ray.abs().max(0.0001));
    let range: Node<'float'> = float(67);
    let paint: Node<'vec3'> = vec3(0);
    let light: Node<'float'> = float(0);
    for (let i = 0; i < slots; i++) {
      const box = walls.element(i),
        color = colors.element(i);
      const centre = box.xy.sub(positionWorld.xz);
      const near = centre.sub(box.zw.mul(sign)).mul(inv);
      const far = centre.add(box.zw.mul(sign)).mul(inv);
      const t = max(near.x, near.y);
      const y = positionWorld.y.add(t.mul(r.y));
      const hit = t
        .greaterThan(0)
        .and(t.lessThan(min(far.x, far.y)))
        .and(y.greaterThan(0))
        .and(y.lessThan(color.w))
        .and(t.lessThan(range));
      range = hit.select(t, range);
      paint = hit.select(color.rgb, paint);
      const lamp = lamps.element(i);
      const d = lamp.xyz.sub(positionWorld);
      const length = d.length().max(0.01);
      const ndl = dot(r, d).div(length).max(0);
      const sparkle = ndl.pow(840).add(ndl.pow(70).mul(0.078));
      light = light.add(sparkle.mul(lamp.w).mul(smoothstep(12, 19, length).oneMinus()));
    }
    const hit = positionWorld.add(r.mul(range));
    const opening = fract(vec2(hit.x.add(hit.z).mul(0.358), hit.y.mul(0.265)))
      .sub(0.5)
      .abs();
    const window = smoothstep(0.21, 0.42, max(opening.x, opening.y)).oneMinus();
    const grazing = dot(normalView, positionViewDirection).abs().clamp(0, 1).oneMinus().pow(2);
    const weight = smoothstep(33, 63, range)
      .oneMinus()
      .mul(grazing.mul(0.23).add(glass ? 0.46 : 0.19));
    const day = mix(paint.mul(0.38), vec3(0.016, 0.042, 0.062), window);
    const dusk = mix(paint.mul(0.055), vec3(0.11, 0.061, 0.02), window);
    const reflection = mix(day, dusk, this.glow);
    const glow = vec3(1, 0.687, 0.272)
      .mul(light)
      .mul(this.glow.pow(2))
      .mul(glass ? 0.405 : 0.27);
    return vec4(mix(output.rgb, reflection, weight).add(glow), output.a);
  }
}
