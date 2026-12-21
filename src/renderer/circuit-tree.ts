import * as THREE from 'three';
import { ledge } from './circuit-scree';
import { SeededRng } from '../shared/math';
import type { Point } from './mesh-batch';
import type { Species } from './circuit-grove';

const tau = 2 * Math.PI;
const polar = (angle: number, r: number, y: number): Point => [
  r * Math.cos(angle),
  y,
  r * Math.sin(angle),
];

// The shading normals describe the volume of the crown. Both faces of
// a spray receive the same light, even when viewed through the canopy.
class Crown {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly colour: number[] = [];
  readonly indices: number[] = [];

  quad(vertices: Point[], bottom: number, top: number, shade: number, light: number, wood = false) {
    const start = this.position.length / 3;
    for (const [i, p] of vertices.entries()) {
      const upper = i >= 2;
      this.position.push(...p);
      const h = Math.hypot(p[0], p[2]);
      const q = wood ? 0.18 : upper ? 1.33 : 0.42;
      const length = Math.sqrt(1 + q * q);
      const d = Math.max(h, 0.001) * length;
      this.normal.push(p[0] / d, q / length, p[2] / d);
      this.uv.push(i % 2, upper ? top : bottom);
      const g = upper ? light : shade;
      if (wood) this.colour.push(g * 1.68, g * 1.08, g * 1.72);
      else this.colour.push(g * (upper ? 1 : 0.74), g, g * (upper ? 0.99 : 1.5));
    }
    this.indices.push(start, start + 1, start + 3, start, start + 3, start + 2);
  }

  bole(n: number, height: number, size: number) {
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n,
        b = ((i + 1) * tau) / n;
      const root = (u: number) => polar(u, size * (1.77 + 0.31 * Math.cos(3 * u)), -0.032);
      this.quad(
        [root(a), root(b), polar(a, size, 0.061), polar(b, size, 0.061)],
        0.014,
        0.052,
        0.18,
        0.68,
        true,
      );
      this.quad(
        [
          polar(a, size, 0.061),
          polar(b, size, 0.061),
          polar(a, size * 0.21, height),
          polar(b, size * 0.21, height),
        ],
        0.014,
        0.059,
        0.64,
        1.2,
        true,
      );
    }
  }

  // Three-sided limbs taper from the central stem to the attachment
  // point shared by every spray at this fork, including the lower ones.
  fork(root: number, end: Point, radius: number) {
    const joint = (i: number, tip: boolean): Point => {
      const a = (i * tau) / 3;
      const [x, y, z] = tip ? end : ([0, root, 0] as const);
      const r = radius * (tip ? 0.32 : 1);
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
    };
    for (let i = 0; i < 3; i++)
      this.quad(
        [joint(i, false), joint(i + 1, false), joint(i, true), joint(i + 1, true)],
        0.013,
        0.054,
        0.68,
        1.04,
        true,
      );
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.indices);
    return g;
  }
}

function spruce(c: Crown, rng: SeededRng) {
  c.bole(6, 1, 0.0135);
  // Irregular whorls with a dropped lower skirt and an upright leader.
  for (let i = 0; i < 78; i++) {
    const a = i * 2.39996 + 0.19 * Math.sin(i * 1.72);
    const t = i / 77,
      y = 0.19 + t * 0.808 + rng.range(-0.018, 0.012);
    const w = rng.range(0.63, 1.13) * (0.19 * (1 - t) ** 0.72 + 0.018);
    const h = w * rng.range(0.57, 0.91);
    const lift = rng.range(-0.17, 0.16) + 0.43 * t;
    const shade = 0.61 + 0.57 * t;
    c.quad(
      [
        polar(a, -0.009, y - h * 0.68),
        polar(a, w, y + h * (lift - 0.68)),
        polar(a, 0.003, y + h * 0.32),
        polar(a + rng.range(-0.19, 0.19), w, y + h * (lift + 0.32)),
      ],
      48 / 368,
      1,
      shade * 0.8,
      shade * 1.42,
    );
  }
}

function hardwood(c: Crown, rng: SeededRng, low: boolean) {
  c.bole(low ? 4 : 7, low ? 0.42 : 0.67, low ? 0.016 : 0.018);
  const n = low ? 5 : 10;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + rng.range(-0.38, 0.38);
    const t = i / (n - 1);
    const root = low ? t * 0.24 : 0.11 + t * 0.42;
    const y = root + (low ? 0.016 + 0.199 * t : rng.range(0.106, 0.179));
    const reach = rng.range(0.094, 0.182) * (1 - t ** 2.61);
    const end = polar(a, reach, y);
    c.fork(root, end, low ? 0.009 : 0.0087 - 0.004 * t);
    const sprays = low ? 3 : 4;
    for (let j = 0; j < sprays; j++) {
      // The inner sprays bridge the central leader. Leaning side
      // sprays leave pockets of daylight between the older branches.
      const ray = a + (j - 1) * 1.39 + rng.range(-0.32, 0.32);
      const h = (low ? 0.46 : 0.27) * rng.range(0.69, 1.26);
      const w = (low ? 0.143 : 0.125) * rng.range(0.75, 1.11);
      const s = polar(ray, rng.range(0.036, 0.118) * (1 - 0.47 * t), h);
      const d = polar(ray + Math.PI * 0.5 + rng.range(-0.52, 0.52), w, 0);
      const p = (sign: number, top: boolean): Point => [
        end[0] + sign * d[0] + s[0] * (top ? 1 : -0.05),
        y + h * (top ? 0.95 : -0.05),
        end[2] + sign * d[2] + s[2] * (top ? 1 : -0.05),
      ];
      const light = (0.78 + 0.42 * t) * rng.range(0.85, 1.18);
      c.quad(
        [p(-1, false), p(1, false), p(-1, true), p(1, true)],
        48 / 560,
        1,
        light * 0.53,
        light * 1.54,
      );
    }
  }
}

export function treeForm(kind: Species) {
  const rng = new SeededRng(883997);
  if (kind === 'scree') return ledge();
  const c = new Crown();
  if (kind === 'bracken') {
    for (let i = 0; i < 4; i++) {
      const a = i * 2.39996;
      const base = polar(a, 0.125, -0.28),
        tip = polar(a, 0.195, rng.range(0.68, 1.07));
      const d = polar(a + Math.PI / 2, 0.314, 0);
      const edge = (p: Point, sign: number): Point => [
        p[0] + d[0] * sign,
        p[1],
        p[2] + d[2] * sign,
      ];
      c.quad([edge(base, -1), edge(base, 1), edge(tip, -1), edge(tip, 1)], 0, 1, 0.32, 1.65);
    }
  } else if (kind === 'spruce') spruce(c, rng);
  else if (kind === 'birch' || kind === 'hazel') hardwood(c, rng, kind === 'hazel');
  else {
    const w = kind === 'fir' ? 0.222 : 0.354;
    for (let i = 0; i < 2; i++) {
      const a = (i * tau) / 4;
      c.quad([polar(a, -w, 0), polar(a, w, 0), polar(a, -w, 1), polar(a, w, 1)], 0, 1, 0.65, 1.41);
    }
  }
  return c.build();
}
