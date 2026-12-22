import * as THREE from 'three';

// Intersect a triangle in shadow-local coordinates with the four
// sides of the texture. Each plane adds at most one corner.
const scratch = () => Array.from({ length: 7 }, () => new THREE.Vector3());
type Axis = 'x' | 'z';
function clip(
  input: THREE.Vector3[],
  count: number,
  out: THREE.Vector3[],
  axis: Axis,
  sign: number,
) {
  let n = 0;
  for (let i = 0; i < count; i++) {
    const a = input[i ? i - 1 : count - 1]!,
      b = input[i]!;
    // Keyed access on Vector3 can box every coordinate while clipping.
    const start = 0.5 - sign * (axis === 'x' ? a.x : a.z),
      end = 0.5 - sign * (axis === 'x' ? b.x : b.z);
    if ((start < 0 && end > 0) || (start > 0 && end < 0)) {
      const cut = out[n++]!.lerpVectors(a, b, start / (start - end));
      if (axis === 'x') cut.x = 0.5 * sign;
      else cut.z = 0.5 * sign;
    }
    if (end >= 0) out[n++]!.copy(b);
  }
  return n;
}

export class ShadowDecal {
  readonly geometry = new THREE.BufferGeometry();
  private readonly position: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private readonly index: THREE.BufferAttribute;
  private readonly a = scratch();
  private readonly b = scratch();
  private vertices = 0;
  private indices = 0;

  constructor(faces: number) {
    const usage = THREE.DynamicDrawUsage;
    this.position = new THREE.BufferAttribute(new Float32Array(faces * 7 * 3), 3).setUsage(usage);
    this.uv = new THREE.BufferAttribute(new Float32Array(faces * 7 * 2), 2).setUsage(usage);
    this.index = new THREE.BufferAttribute(new Uint16Array(faces * 5 * 3), 1).setUsage(usage);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('uv', this.uv);
    this.geometry.setIndex(this.index);
    this.geometry.setDrawRange(0, 0);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  }

  start() {
    this.vertices = this.indices = 0;
  }

  triangle(p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) {
    if (
      Math.min(p.x, q.x, r.x) > 0.5 ||
      Math.max(p.x, q.x, r.x) < -0.5 ||
      Math.min(p.z, q.z, r.z) > 0.5 ||
      Math.max(p.z, q.z, r.z) < -0.5
    )
      return;
    const { a, b } = this;
    a[0]!.copy(p);
    a[1]!.copy(q);
    a[2]!.copy(r);
    let count = clip(a, 3, b, 'x', 1);
    count = clip(b, count, a, 'x', -1);
    count = clip(a, count, b, 'z', 1);
    count = clip(b, count, a, 'z', -1);
    if (count < 3) return;
    const first = this.vertices;
    for (let i = 0; i < count; i++) {
      const v = a[i]!;
      this.position.setXYZ(this.vertices, v.x, v.y, v.z);
      this.uv.setXY(this.vertices, v.x + 0.5, 0.5 - v.z);
      if (i > 1) {
        this.index.setX(this.indices++, first);
        this.index.setX(this.indices++, this.vertices - 1);
        this.index.setX(this.indices++, this.vertices);
      }
      this.vertices++;
    }
  }

  finish() {
    this.geometry.setDrawRange(0, this.indices);
    this.index.needsUpdate = this.position.needsUpdate = this.uv.needsUpdate = true;
  }
}
