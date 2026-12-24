import { Matrix4, Vector3, type Quaternion } from 'three';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  varying,
  float,
  fract,
  fwidth,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  uv,
  vec2,
  vec3,
  vec4,
  uniform,
} from 'three/tsl';
import type { Track } from '../shared/circuit/track';
import { projectSurface } from './circuit-planes';
import { pavementBoundary, stationTable } from './circuit-projection';
import { surfaceWear } from './circuit-wear';
import { surfaceGrain } from './surface-grain';
import { gridPaint } from './circuit-grid';
import { tyreImprints } from './circuit-rubber';
import type { Disposable } from './mesh-batch';

export function trackFinish(track: Track, resources: Disposable[]) {
  const mat = new MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const table = stationTable(track),
    grain = surfaceGrain(),
    rubber = tyreImprints();
  const coverage = surfaceWear();
  resources.push(table, grain, rubber, coverage);
  const { beyond, concrete, kerb } = pavementBoundary(table);
  const wear = attribute('wear', 'vec4');
  const passes = attribute('passes', 'vec4');
  const historic = track.id === 'south';
  const cycles = (span: number) => Math.round(track.length / span) / track.length;
  const { point, dx, dy } = projectSurface();
  const basis = varying(attribute('roadSlope', 'vec4')).setInterpolation('flat');
  const gx = vec2(dx.dot(basis.xy), dx.dot(basis.zw));
  const gy = vec2(dy.dot(basis.xy), dy.dot(basis.zw));
  const ground = (map: THREE.Texture, f: number) =>
    texture(map, point.xz.mul(f)).grad(dx.mul(f), dy.mul(f));
  const stone = ground(grain, 0.193);
  const weather = ground(grain, 0.0385);
  const lateral = uv().x,
    s = uv().y;
  const along = (map: THREE.Texture, width: number, length: number) => {
    const repeat = vec2(width, cycles(length));
    return texture(map, uv().mul(repeat)).grad(gx.mul(repeat), gy.mul(repeat));
  };
  const rake = along(grain, 0.19, 53);
  const damage = along(coverage, 0.083, 18.38);
  const fleck = stone.r.sub(0.5);
  const mottling = stone.g
    .sub(0.5)
    .mul(0.24)
    .add(weather.b.sub(0.5).mul(0.195))
    .add(weather.a.sub(0.5).mul(0.17));
  const aggregate = fleck
    .mul(historic ? 0.95 : 0.77)
    .add(mottling)
    .add(1);
  // Widen the contact patches where different cars actually diverged.
  // The short, broken rubber strokes use a different pitch from the
  // long twin bands so they do not synchronize on a straight.
  const grid = gridPaint(track, resources);
  const sweep = lateral.sub(wear.x).add(rake.b.sub(0.5).mul(0.127));
  const spread = passes.x.clamp(0.04, 0.61);
  const braking = passes.y;
  const pressed = smoothstep(0.005, 0.087, wear.y);
  const tyre = sweep.abs().sub(wear.w).abs();
  const sheen = smoothstep(
    spread.mul(0.3).add(0.079),
    spread.mul(1.54).add(0.372),
    tyre,
  ).oneMinus();
  const pitch = vec2(spread.mul(2).add(5.47).reciprocal(), cycles(43));
  const prints = texture(
    rubber,
    vec2(sweep.div(spread.mul(2).add(5.47)).add(0.5), s.mul(cycles(43))),
  ).grad(gx.mul(pitch), gy.mul(pitch)).r;
  const gather = prints.mul(pressed.mul(0.671).add(braking.mul(0.401)).add(0.278));
  const lane = sheen
    .mul(pressed.mul(0.231).add(braking.mul(0.262)).add(0.062))
    .mul(rake.g.mul(0.67).add(0.654));
  // Banking supports part of the cornering force. Even when slip is
  // small, repeated rolling polishes both wheel paths on pale concrete.
  const burnish = sheen.mul(rake.g.mul(0.21).add(0.12)).add(prints.mul(0.39)).mul(concrete);
  const polish = gather.add(lane).add(burnish).add(grid.stain.mul(0.83)).clamp(0, 0.948);
  const rubberShade = polish.mul(mix(0.72, 0.84, concrete)).oneMinus();
  const deposit = rake.g.mul(0.62).add(rake.r.mul(0.38));
  const asphalt = historic ? vec3(0.152, 0.137, 0.114) : vec3(0.099, 0.098, 0.098);
  const repair = damage.r.mul(smoothstep(0.26, 0.75, weather.a)).mul(historic ? 0.68 : 0.43);
  const road = asphalt.mul(deposit.mul(0.39).add(0.805)).mul(aggregate).mul(repair.oneMinus());
  // Expansion joints, aggregate chips and trowel marks cross the bank. Use
  // the sound pulse spacing in metres, closing exactly on the timing line.
  const joint = fract(s.mul(cycles(2.25)).add(stone.g.mul(0.014)))
    .sub(0.5)
    .abs();
  const pixel = fwidth(s).mul(cycles(2.25)).max(0.002);
  const radius = pixel.mul(0.5);
  const slit = joint.add(radius).min(0.009).sub(joint.sub(radius).max(-0.009)).max(0);
  const gap = mix(slit.div(pixel), float(0.018), smoothstep(0.46, 1, pixel));
  const spall = smoothstep(0.006, 0.082, joint).oneMinus().mul(stone.g);
  const slab = vec3(0.365, 0.333, 0.272)
    .mul(aggregate)
    .mul(gap.mul(0.78).add(spall.mul(0.41)).oneMinus())
    .mul(rake.r.mul(0.162).add(0.919));
  const base = mix(road, slab, concrete).mul(rubberShade);
  const aa = fwidth(beyond).mul(0.63).clamp(0.001, 0.15);
  const fade = smoothstep(aa.negate(), aa, beyond);
  // Paint always lies inside the legal width. Distress the pigment without
  // moving either the tyre boundary or the white line towards the grass.
  const paintDepth = historic ? 0.115 : 0.165;
  const dist = beyond.add(0.034 + paintDepth / 2).abs();
  const paint = smoothstep(float(paintDepth / 2).sub(aa), aa.add(paintDepth / 2), dist).oneMinus();
  const intact = smoothstep(0.148, 0.37, deposit.add(fleck.mul(0.53))).mul(historic ? 0.71 : 0.94);
  const pigment = vec3(0.838, 0.814, 0.734).mul(aggregate).mul(polish.mul(0.53).oneMinus());
  const apronDirt = smoothstep(-2.34, -0.26, beyond);
  const marbles = apronDirt.mul(smoothstep(0.06, 0.22, stone.r).oneMinus().add(damage.g).min(1));
  const dirt = apronDirt.mul(smoothstep(0.36, 0.81, stone.b)).mul(0.27);
  const oldPaint = intact.mul(fleck.mul(0.376).add(0.948)).clamp(0, 1);
  const stripes = paint.max(grid.white).mul(intact);
  const markings = mix(pigment, vec3(0.848, 0.497, 0.053).mul(aggregate), grid.yellow);
  const checkered = mix(base, vec3(0.019, 0.023, 0.028).mul(aggregate), grid.black.mul(oldPaint));
  const paved = mix(
    mix(checkered, vec3(0.19, 0.148, 0.097), dirt),
    markings,
    stripes.max(grid.yellow.mul(oldPaint)),
  ).mul(marbles.mul(0.86).oneMinus());

  const block = fract(s.mul(cycles(3.1)))
    .sub(0.5)
    .abs();
  const soft = fwidth(s).mul(0.22).clamp(0.002, 0.087);
  const flag = smoothstep(float(0.25).sub(soft), soft.add(0.25), block);
  const groove = smoothstep(0, 0.036, block.sub(0.25).abs()).mul(0.29).add(0.71);
  const line = smoothstep(0, 0.4, beyond).mul(0.24).add(0.74);
  const scuff = rake.r.add(rake.g).mul(0.5).add(fleck.mul(0.32));
  const enamel = mix(vec3(0.58, 0.018, 0.014), vec3(0.741, 0.704, 0.631), flag);
  const blockColor = mix(vec3(0.212, 0.191, 0.161), enamel, smoothstep(0.14, 0.36, scuff))
    .mul(groove)
    .mul(aggregate)
    .mul(line)
    .mul(rubberShade);
  const apron = smoothstep(float(0.85).sub(aa), aa.add(0.85), beyond).oneMinus().mul(kerb);

  const mud = smoothstep(0.54, 0.8, weather.b.mul(0.42).add(stone.b.mul(0.58)))
    .add(smoothstep(0.04, 0.49, beyond).oneMinus().mul(0.68))
    .min(1);
  const field = mix(vec3(0.044, 0.083, 0.021), vec3(0.15, 0.182, 0.047), weather.a);
  const turf = mix(field, vec3(0.126, 0.083, 0.043), mud)
    .mul(wear.z)
    .mul(stone.g.mul(1.123).add(stone.b.mul(0.82)).add(stone.r.mul(1.24)).sub(0.59).max(0.12));
  const blades = ground(coverage, 0.152).b;
  const clippings = blades.mul(smoothstep(0.15, 0.74, weather.g)).mul(1.25);
  // Mown rows follow the legal edge. The foot of the guardrail stays
  // cooler and darker, even outside the player's sun shadow map.
  const cutLine = beyond.add(rake.b.sub(0.5).mul(0.148));
  const stripe = fract(cutLine.div(historic ? 2.98 : 3.73))
    .sub(0.5)
    .abs();
  const mowing = smoothstep(0.216, 0.279, stripe)
    .mul(historic ? 0.122 : track.id === 'gp' ? 0.36 : 0.247)
    .add(historic ? 0.947 : track.id === 'gp' ? 0.824 : 0.897);
  const foot = passes.w.sub(beyond);
  const edgeShade = smoothstep(0, 1.17, foot);
  const cutGrass = turf.mul(mowing).mul(mix(vec3(0.28, 0.382, 0.654), vec3(1), edgeShade));
  const verge = mix(cutGrass.mul(clippings.add(0.89)), blockColor, apron);
  mat.colorNode = mix(paved, verge, fade);
  mat.roughnessNode = mix(
    float(0.83).add(fleck.mul(0.22)).sub(polish.mul(0.374)).sub(stripes.mul(0.11)),
    mix(0.964, 0.676, apron),
    fade,
  );
  const grainSlope = vec3(fleck, 0, rake.r.sub(0.5)).mul(mix(0.139, 0.47, fade));
  mat.normalNode = transformNormalToView(normalWorldGeometry.add(grainSlope).normalize());
  mat.receivedShadowPositionNode = point;
  const rear = new RearReflection();
  if (track.id === 'haruna') rear.opponent = new RearReflection();
  const lights = rear.opponent ? rear.energy.add(rear.opponent.energy) : rear.energy;
  mat.emissiveNode = lights.mul(grainSlope.x.add(1)).mul(mix(1, 0.47, fade));
  return { mat, rear };
}

// Local coordinates keep the two backscatter lobes on the actual road
// triangles, including banks and crests. The vertical gate rejects a deck
// passing above or below the car. No extra light or projected plane.
export class RearReflection {
  opponent?: RearReflection;
  clear() {
    this.lamps.value.z = 0;
  }
  private readonly local = uniform(new Matrix4());
  private readonly lamps = uniform(new Vector3());
  readonly energy = (() => {
    const p = this.local.mul(vec4(positionWorld, 1)).xyz;
    const x = p.x.abs().sub(this.lamps.x),
      z = p.z.sub(this.lamps.y);
    const r2 = x.mul(x).mul(2.91).add(z.mul(z).mul(0.619));
    const brightness = r2.negate().exp().mul(0.74).add(r2.mul(-0.27).exp().mul(0.26));
    const deck = smoothstep(0.14, 0.78, p.y.abs()).oneMinus();
    return vec3(1, 0.018, 0.007).mul(brightness).mul(deck).mul(this.lamps.z);
  })();

  update(
    position: Vector3,
    ground: Quaternion,
    width: number,
    length: number,
    night: number,
    braking: boolean,
  ) {
    this.local.value.makeRotationFromQuaternion(ground).setPosition(position).invert();
    this.lamps.value.set(
      width * 0.375,
      length * 0.5 + 0.65,
      night * night * (braking ? 0.166 : 0.027),
    );
  }
}
