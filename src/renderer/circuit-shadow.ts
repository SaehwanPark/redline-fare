import { GridContact } from './grid-contact';
import * as THREE from 'three';
import { edge, rise } from '../shared/circuit/ribbon';
import type { TrackPosition } from '../shared/circuit/track';
import { CircuitContact } from './circuit-contact';
import { ShadowDecal } from './shadow-decal';

// Follow the actual triangles under the body. The nearest centreline
// projection can clamp to the end of a sloped segment even when the car
// is already over the next one. Also keep bridges on their own deck.
const side = 3;
const strips = side * 2 + 1;
const across = 9;
export const shadowLift = 0.006;

export class CircuitShadow {
  private readonly contact = new CircuitContact();
  private readonly decal = new ShadowDecal(strips * (across - 1) * 2);
  readonly geometry = this.decal.geometry;
  private readonly surface = Array.from(
    { length: (strips + 1) * across },
    () => new THREE.Vector3(),
  );
  readonly grid = new GridContact(across, this.surface.length);
  private readonly inverse = new THREE.Quaternion();
  private along = 0;
  private height = 0;

  private hit(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, second: boolean) {
    const x = b.x - a.x,
      z = b.z - a.z,
      u = c.x - a.x,
      v = c.z - a.z;
    const det = x * v - z * u;
    if (Math.abs(det) < 1e-10) return false;
    const s = (a.z * u - a.x * v) / det,
      t = (a.x * z - a.z * x) / det;
    if (s < -1e-8 || t < -1e-8 || s + t > 1 + 1e-8) return false;
    this.height = a.y + s * (b.y - a.y) + t * (c.y - a.y);
    this.along = second ? s + t : t;
    return true;
  }

  update(mesh: THREE.Mesh, chassis: THREE.Object3D, loc: TrackPosition, grid = false) {
    const origin = chassis.position;
    const { points } = loc.track;
    const start = loc.track.closed
      ? loc.index + points.length - side
      : Math.max(0, Math.min(loc.index - side, points.length - strips - 1));
    const vertices = this.surface;
    for (let j = 0; j <= strips; j++) {
      const p = points[(start + j) % points.length]!;
      for (let k = 0; k < across; k++) {
        const band = k - 4;
        const r = edge(p, band);
        // Match the float32 positions submitted by roadGeometry.
        vertices[j * across + k]!.set(
          Math.fround(p.x + p.rx * r) - origin.x,
          Math.fround(p.y + rise(p, band)),
          Math.fround(p.z + p.rz * r) - origin.z,
        );
      }
    }
    let roadY = origin.y - loc.height;
    let distance = Infinity;
    // The same diagonal as circuitTiles, in order from left to right.
    for (let j = 0; j < strips; j++) {
      for (let k = j * across; k < j * across + across - 1; k++) {
        const a = vertices[k]!,
          b = vertices[k + 1]!,
          c = vertices[k + across + 1]!,
          d = vertices[k + across]!;
        if (!this.hit(a, b, c, false) && !this.hit(a, c, d, true)) continue;
        const diff = Math.abs(this.height - (origin.y - loc.height));
        if (diff >= distance) continue;
        distance = diff;
        roadY = this.height;
        this.contact.alignAt(
          mesh.quaternion,
          chassis.quaternion,
          loc.track,
          (start + j) % points.length,
          this.along,
        );
      }
    }
    if (distance === Infinity) this.contact.align(mesh.quaternion, chassis.quaternion, loc);
    mesh.position.set(origin.x, roadY + shadowLift, origin.z);
    this.inverse.copy(mesh.quaternion).invert();
    for (let k = 0; k < vertices.length; k++) {
      const p = vertices[k]!;
      if (grid) this.grid.set(k, p, origin);
      p.y -= roadY;
      p.applyQuaternion(this.inverse).divide(mesh.scale);
    }
    this.decal.start();
    for (let j = 0; j < strips; j++) {
      for (let k = j * across; k < j * across + across - 1; k++) {
        const a = vertices[k]!,
          b = vertices[k + 1]!,
          c = vertices[k + across + 1]!,
          d = vertices[k + across]!;
        this.decal.triangle(a, b, c);
        this.decal.triangle(a, c, d);
      }
    }
    this.decal.finish();
    return roadY;
  }
}
