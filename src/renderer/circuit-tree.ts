import * as THREE from 'three';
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
      if (wood) this.colour.push(g * 1.55, g * 0.94, g * 1.19);
      else this.colour.push(g * (upper ? 1 : 0.85), g, g * (upper ? 0.92 : 1.13));
    }
    this.indices.push(start, start + 1, start + 3, start, start + 3, start + 2);
  }

  bole(n: number, height: number, size: number) {
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n,
        b = ((i + 1) * tau) / n;
      this.quad(
        [
          polar(a, size, -0.057),
          polar(b, size, -0.057),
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
  c.bole(low ? 4 : 7, low ? 0.47 : 0.68, low ? 0.022 : 0.019);
  const n = low ? 11 : 30;
  for (let i = 0; i < n; i++) {
    const angle = i * 2.39996;
    const t = i / n;
    const size = rng.range(0.255, 0.344) * (low ? 1.33 : 1);
    const reach = rng.range(0.68, 1.05) * (1 - Math.pow(t, 3)) * 0.201;
    const height = low ? t * 0.55 - 0.06 : 0.171 + 0.47 * t;
    const w = size / 2,
      h = size * (low ? 1.26 : 1.09);
    const x = reach * Math.cos(angle),
      z = reach * Math.sin(angle);
    // Clusters run from a fork in the trunk to tilted, overlapping sprays.
    const a = angle + Math.PI * 0.5 + rng.range(-0.67, 0.67);
    const dx = Math.cos(a) * w,
      dz = Math.sin(a) * w;
    const spread = low ? 0.49 : 0.44;
    const light = 0.72 + 0.59 * t;
    c.quad(
      [
        [x * spread - dx, height, z * spread - dz],
        [x * spread + dx, height, z * spread + dz],
        [x - dx, height + h, z - dz],
        [x + dx, height + h, z + dz],
      ],
      48 / 560,
      1,
      light * 0.53,
      light * 1.48,
    );
  }
}

export function treeForm(kind: Species) {
  const rng = new SeededRng(883997);
  if (kind === 'scree') {
    const rock = new THREE.DodecahedronGeometry(0.4);
    const pos = rock.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      pos.setXYZ(i, x + 0.1 * y, (y + Math.sin(x * 21 + z * 12) * 0.058) * 1.74, z);
    }
    rock.computeVertexNormals();
    return rock;
  }
  const c = new Crown();
  if (kind === 'spruce') spruce(c, rng);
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
