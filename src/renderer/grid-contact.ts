import { Ray, Triangle, Vector3 } from 'three';

// Filled while the start grid is being projected for the chassis shadow.
// Wheel snapshots take over at the very first step, including airborne ones.
export class GridContact {
  private readonly ray = new Ray();
  private readonly hit = new Vector3();
  private readonly plane = new Vector3();
  private readonly vertices: Vector3[];
  constructor(
    private readonly across: number,
    size: number,
  ) {
    this.vertices = Array.from({ length: size }, () => new Vector3());
  }
  set(index: number, point: Vector3, origin: Vector3) {
    const p = this.vertices[index]!.copy(point);
    p.x += origin.x;
    p.z += origin.z;
  }
  distance(center: Vector3, up: Vector3, normal: Vector3) {
    this.ray.origin.copy(center);
    this.ray.direction.copy(up).negate();
    const v = this.vertices;
    let nearest = Infinity;
    for (let k = 0; k < v.length - this.across; k++) {
      if ((k + 1) % this.across === 0) continue;
      const a = v[k]!,
        b = v[k + 1]!,
        c = v[k + 1 + this.across]!,
        d = v[k + this.across]!;
      if (this.ray.intersectTriangle(a, b, c, false, this.hit))
        Triangle.getNormal(a, b, c, this.plane);
      else if (this.ray.intersectTriangle(a, c, d, false, this.hit))
        Triangle.getNormal(a, c, d, this.plane);
      else continue;
      const distance = center.distanceToSquared(this.hit);
      if (distance >= nearest) continue;
      nearest = distance;
      normal.copy(this.plane);
      if (normal.y < 0) normal.negate();
    }
    return Math.sqrt(nearest) * normal.dot(up);
  }
}
