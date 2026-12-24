import { DataTexture, LinearFilter, type Node } from 'three/webgpu';
import {
  dot,
  float,
  max,
  mix,
  normalView,
  output,
  positionViewDirection,
  positionWorld,
  reflectVector,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Track, Station } from '../shared/circuit/track';
import type { grove } from './circuit-grove';
import type { CitySky } from './city-sky';
import { offset } from './circuit-location';

// A metre-space height field of the actual canopy and structures. Sample
// from the paint or glass, so a nearby tree travels faster than a distant
// ridge in the reflection. Only the two player materials need this texture.
const cell = 4;
const height = (y: number, metres: number) =>
  Math.round(Math.min(1, Math.max(0, y / metres)) * 255);
export class CircuitReflection {
  private readonly x: number;
  private readonly z: number;
  private readonly width: number;
  private readonly depth: number;
  private readonly pixels: Uint8Array<ArrayBuffer>;
  private readonly decks: {
    x: number;
    y: number;
    z: number;
    rx: number;
    rz: number;
    half: number;
    length: number;
  }[] = [];
  readonly field: DataTexture;

  private readonly metres: number;
  constructor({ points, id }: Track) {
    this.metres = id === 'haruna' ? 640 : 384;
    const xs = points.map((p) => p.x),
      zs = points.map((p) => p.z);
    this.x = Math.floor(Math.min(...xs) / cell) * cell - 96;
    this.z = Math.floor(Math.min(...zs) / cell) * cell - 96;
    this.width = Math.ceil((Math.max(...xs) + 96 - this.x) / cell) + 1;
    this.depth = Math.ceil((Math.max(...zs) + 96 - this.z) / cell) + 1;
    this.pixels = new Uint8Array(this.width * this.depth * 4);
    this.field = new DataTexture(this.pixels, this.width, this.depth);
    this.field.minFilter = this.field.magFilter = LinearFilter;
    this.field.needsUpdate = true;
  }

  // A paired weight keeps the height interpolation at the edge of a
  // clearing local, even when trees grow 300 metres above the valley.
  canopy(stands: ReturnType<typeof grove>) {
    for (const kind of ['spruce', 'fir', 'beech', 'birch', 'hazel'] as const) {
      const conifer = kind === 'spruce' || kind === 'fir';
      for (const { center, size } of stands[kind]) {
        const x = (center[0] - this.x) / cell,
          z = (center[2] - this.z) / cell;
        const r = Math.max(0.81, (size[0] * (conifer ? 0.24 : 0.35)) / cell);
        for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(this.depth - 1, z + r); j++) {
          for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(this.width - 1, x + r); i++) {
            const q = ((i - x) ** 2 + (j - z) ** 2) / (r * r);
            if (q >= 1) continue;
            const top =
              center[1] +
              size[1] * (conifer ? 1 - 0.62 * Math.sqrt(q) : 0.58 + 0.36 * Math.sqrt(1 - q));
            const k = 4 * (j * this.width + i);
            this.pixels[k] = Math.max(this.pixels[k]!, height(top, this.metres));
            this.pixels[k + 1] = 255;
          }
        }
      }
    }
  }

  // Rasterise the boxes while the pit, grandstand and bridge batches are
  // made. Keep an opening under a gantry instead of filling it to ground.
  building(p: Station, side: number, h: number, along: number, w: number, rise: number, l: number) {
    if (h + rise / 2 < 2.2 || w * l < 3) return;
    const [cx, cy, cz] = offset(p, side, h, along);
    if (Math.abs(side) < 1 && h - rise / 2 > 4) {
      // Keep only the structural slab. Thin fascia and rails share it.
      if (w > 12 && rise > 0.65)
        this.decks.push({
          x: cx,
          y: cy - rise / 2,
          z: cz,
          rx: p.rx,
          rz: p.rz,
          half: w / 2,
          length: l / 2,
        });
      return;
    }
    const r = (Math.hypot(w, l) / 2 + 2) / cell,
      x = (cx - this.x) / cell,
      z = (cz - this.z) / cell;
    for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(this.depth - 1, z + r); j++) {
      for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(this.width - 1, x + r); i++) {
        const dx = (i - x) * cell,
          dz = (j - z) * cell;
        if (
          Math.abs(dx * p.rx + dz * p.rz) > w / 2 + 0.9 ||
          Math.abs(dx * p.rz - dz * p.rx) > l / 2 + 0.9
        )
          continue;
        const k = 4 * (j * this.width + i) + 2;
        this.pixels[k] = Math.max(this.pixels[k]!, height(cy + rise / 2, this.metres));
        this.pixels[k + 1] = 255;
      }
    }
  }

  finish(glass: boolean, sky: CitySky) {
    const r = reflectVector;
    const origin = positionWorld.xz.sub(vec2(this.x, this.z)).div(cell).add(0.5);
    const size = vec2(this.width, this.depth);
    let trees: Node<'float'> = float(0),
      stands: Node<'float'> = float(0);
    for (const distance of [6, 10, 14, 18, 22, 26, 31, 37, 44, 52, 62, 75]) {
      const point = origin.add(r.xz.mul(distance / cell)).div(size);
      const sample = texture(this.field, point);
      const level = positionWorld.y.add(r.y.mul(distance));
      const above = sample.r.mul(this.metres).sub(sample.g.mul(level));
      const cover = smoothstep(-1.6, 1.4, above).mul(sample.g);
      trees = max(trees, cover.mul(distance > 60 ? 0.75 : 1));
      const wall = sample.b.mul(this.metres).sub(level.mul(sample.a));
      stands = max(stands, smoothstep(-1.1, 0.83, wall).mul(sample.a));
    }
    let shade: Node<'float'> = float(0);
    for (const d of this.decks) {
      const t = float(d.y).sub(positionWorld.y).div(r.y.max(0.01));
      const hit = positionWorld.xz.sub(vec2(d.x, d.z)).add(r.xz.mul(t));
      const edge = dot(hit, vec2(d.rx, d.rz)).abs().sub(d.half);
      const gap = dot(hit, vec2(d.rz, -d.rx)).abs().sub(d.length);
      const projected = smoothstep(-0.28, 0.28, max(edge, gap)).oneMinus();
      shade = max(shade, projected.mul(smoothstep(0, 1, t)).mul(smoothstep(45, 70, t).oneMinus()));
    }
    const view = dot(normalView, positionViewDirection).abs().oneMinus().clamp(0, 1);
    const light = sky.reflectedLight();
    const horizon = smoothstep(-0.02, 0.18, r.y);
    const open = mix(light.mul(0.086), light, horizon);
    const woods = mix(open, light.mul(vec3(0.033, 0.062, 0.047)), trees);
    const local = mix(woods, light.mul(vec3(0.31, 0.37, 0.44)), stands).mul(
      shade.mul(-0.942).add(1),
    );
    const weight = view
      .pow(2)
      .mul(0.29)
      .add(glass ? 0.63 : 0.081)
      .mul(smoothstep(-0.13, 0.085, r.y));
    const spec = local.mul(glass ? 0.194 : 0.49);
    const base = output.rgb.mul(shade.mul(-0.22).add(1));
    return vec4(mix(base, spec, weight), output.a);
  }
}
