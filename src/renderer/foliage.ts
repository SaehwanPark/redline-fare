import * as THREE from 'three';
import type { Point } from './mesh-batch';

const tau = 2 * Math.PI;
export const polar = (angle: number, r: number, y: number): Point => [
  r * Math.cos(angle),
  y,
  r * Math.sin(angle),
];

// The shading normals describe the volume of the crown. Both faces of
// a spray receive the same light, even when viewed through the canopy.
export class Crown {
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

// Coverage chooses which MSAA samples belong to a fading silhouette. Keep the opaque
// sky/terrain alpha in those samples so the final premultiplied output
// does not darken the same silhouette again against the page background.
export function opaqueCoverage(material: THREE.Material) {
  material.alphaToCoverage = true;
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.ZeroFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
}
