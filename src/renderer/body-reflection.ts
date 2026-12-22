import { Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import {
  dot,
  float,
  fract,
  fwidth,
  floor,
  hash,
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
import type { CitySky } from './city-sky';
import { fallenPole } from './fallen-pole';
import { elevation, shopHeight, windowCount, type BlockDesign } from './block-design';

// Distances in metres from the sample on the car (fade) and from the
// last queried chassis position (radius). The margin includes the travel
// between updates and the actual vertices of every painted or glazed part.
export const refreshDistance = 2;
export const facadeRadius = 110,
  facadeFadeEnd = 102;
export const lampRadius = 25,
  lampFadeEnd = 19;
// Upper bounds for all overlapping visibility circles, including
// the 2 m update interval and every point between the sampled streets.
const slots = 9;
const vectors = (length = slots) => Array.from({ length }, () => new Vector4());

// Select the first visible facade along the reflected ray. The same
// moving sky as the backdrop lights the open parts of the paint and
// windows. Keep the street lamps at the ends of their actual arms.
export class BodyReflections {
  private readonly boxes = vectors();
  private readonly colors = vectors();
  private readonly lamps = vectors(8);
  private readonly panes = vectors();
  private readonly retail;
  private readonly lights;
  private readonly walls;
  private readonly glow = uniform(0);
  private x = Infinity;
  private z = Infinity;
  private revision = -1;

  constructor(layout: WorldLayout, blocks: readonly BlockDesign[]) {
    this.retail = !!layout.landmarks?.length;
    this.walls = blocks
      .map((b, i) => {
        const { tint, bottom, floors } = elevation(b, i, this.retail);
        const x = 2 * b.halfWidthX,
          z = 2 * b.halfLengthZ;
        return {
          ...b,
          color: tint,
          grid: new Vector4(
            windowCount(b, x) / x,
            windowCount(b, z) / z,
            floors / (b.heightM - bottom),
            i * 391,
          ),
        };
      })
      .filter((w) => !w.yawRad);
    this.lights = layout.street!.lamps.map((l) => ({
      x: l.center[0] - 3.27 * Math.cos(l.yaw),
      z: l.center[2] + 3.27 * Math.sin(l.yaw),
      pole: l.poleId!,
    }));
  }

  update(x: number, z: number, night: number, poles?: PoleSnapshot) {
    this.glow.value = night;
    const revision = poles?.revision ?? 0;
    if (revision === this.revision && (this.x - x) ** 2 + (this.z - z) ** 2 < refreshDistance ** 2)
      return;
    this.x = x;
    this.z = z;
    this.revision = revision;
    let n = 0;
    for (let i = 0; i < this.walls.length && n < slots; i++) {
      const w = this.walls[i]!;
      const dx = Math.max(0, Math.abs(w.centerX - x) - w.halfWidthX);
      const dz = Math.max(0, Math.abs(w.centerZ - z) - w.halfLengthZ);
      if (dx * dx + dz * dz > facadeRadius ** 2) continue;
      this.boxes[n]!.set(w.centerX, w.centerZ, w.halfWidthX, w.halfLengthZ);
      this.panes[n]!.copy(w.grid);
      this.colors[n++]!.set(w.color.r, w.color.g, w.color.b, w.heightM);
    }
    while (n < slots) this.colors[n++]!.w = -1;
    n = 0;
    for (let i = 0; i < this.lights.length && n < this.lamps.length; i++) {
      const l = this.lights[i]!;
      if ((l.x - x) ** 2 + (l.z - z) ** 2 > lampRadius ** 2 || fallenPole(poles, l.pole)) continue;
      this.lamps[n++]!.set(l.x, 7.38, l.z, 1);
    }
    while (n < this.lamps.length) this.lamps[n++]!.w = 0;
  }

  finish(glass: boolean, sky: CitySky) {
    const walls = uniformArray<'vec4'>(this.boxes, 'vec4');
    const panes = uniformArray<'vec4'>(this.panes, 'vec4');
    const colors = uniformArray<'vec4'>(this.colors, 'vec4');
    const lamps = uniformArray<'vec4'>(this.lamps, 'vec4');
    const r = reflectVector;
    const ray = r.xz;
    const sign = step(vec2(0), ray).mul(2).sub(1);
    const inv = sign.div(ray.abs().max(0.0001));
    let range: Node<'float'> = float(107);
    let closest: Node<'float'> = float(0);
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
      closest = hit.select(float(i), closest);
    }
    for (let i = 0; i < this.lamps.length; i++) {
      const lamp = lamps.element(i);
      const d = lamp.xyz.sub(positionWorld);
      const length = d.length().max(0.01);
      const ndl = dot(r, d).div(length).max(0);
      const sparkle = ndl.pow(840).add(ndl.pow(70).mul(0.078));
      light = light.add(sparkle.mul(lamp.w).mul(smoothstep(12, lampFadeEnd, length).oneMinus()));
    }
    const hit = positionWorld.add(r.mul(range));
    const index = closest.toUint();
    const box = walls.element(index),
      family = panes.element(index);
    const paint = colors.element(index).rgb;
    const local = hit.xz.sub(box.xy);
    // Start at the same corner as wallGeometry on each of the four faces.
    const faceX = box.z.sub(local.x.abs()).lessThan(box.w.sub(local.y.abs()));
    const u = faceX.select(
      box.w.add(local.y.mul(sign.x)).mul(family.y),
      box.z.sub(local.x.mul(sign.y)).mul(family.x),
    );
    const v = this.retail
      ? hit.y
          .lessThan(shopHeight)
          .select(hit.y.div(shopHeight), hit.y.sub(shopHeight).mul(family.z).add(1))
      : hit.y.mul(family.z);
    const units = vec2(u, v);
    const opening = fract(units).sub(0.5).abs();
    const window = smoothstep(0.21, 0.42, max(opening.x, opening.y)).oneMinus();
    const corner = faceX.select(box.z.add(box.w), box.z.sub(box.w).abs());
    // Match the source wall at exactly n + 0.5 on both shader backends.
    const roomKey = floor(family.w.add(corner).add(0.5));
    const seed = dot(floor(units), vec2(1, 73)).add(roomKey);
    const lit = step(0.66, hash(seed));
    // Fade fine lit panes to average coverage before they alias to a
    // single pixel. Keep the silhouette and lamp reflections independent.
    const blurred = smoothstep(0.32, 1.23, fwidth(units).length());
    const cover = mix(window, 0.397, blurred);
    const warm = mix(window.mul(lit.mul(0.91).add(0.09)), 0.159, blurred);

    const grazing = dot(normalView, positionViewDirection).abs().clamp(0, 1).oneMinus().pow(2);
    const weight = smoothstep(58, facadeFadeEnd, range)
      .oneMinus()
      .mul(grazing.mul(0.29).add(glass ? 0.57 : 0.2));
    const day = mix(paint.mul(0.38), vec3(0.016, 0.042, 0.062), cover);
    const dusk = mix(paint.mul(0.055), vec3(0.189, 0.092, 0.026), warm);
    const reflection = mix(day, dusk, this.glow);
    const glow = vec3(1, 0.687, 0.272)
      .mul(light)
      .mul(this.glow.pow(2))
      .mul(glass ? 0.405 : 0.27);
    const film = sky.reflectedLight();
    const skyWeight = grazing
      .mul(glass ? 0.26 : 0.3)
      .add(glass ? 0.43 : 0.043)
      .mul(smoothstep(-0.09, 0.063, r.y))
      .mul(smoothstep(58, facadeFadeEnd, range));
    const base = output.rgb.mul(this.glow.mul(glass ? 0.05 : 0.1).add(1));
    const finish = mix(base, film.mul(glass ? 0.27 : 0.665), skyWeight);
    return vec4(mix(finish, reflection, weight).add(glow), output.a);
  }
}
