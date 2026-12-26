import { Vector3 } from 'three';
import { expDamp } from '../shared/math';
import type { WorldLayout } from '../shared/world-layout';

interface Footprint {
  x: number;
  z: number;
  top: number;
  w: number;
  d: number;
  c: number;
  s: number;
  radius: number;
  shops: boolean;
}

// Intersection of the camera arm with a padded, oriented footprint.
// A direction parallel to a face has no entry/exit along that axis.
function entry(b: Footprint, x: number, z: number, dx: number, dz: number, pad: number) {
  const u = x * b.c - z * b.s,
    v = x * b.s + z * b.c;
  const du = dx * b.c - dz * b.s,
    dv = dx * b.s + dz * b.c;
  const w = b.w + pad,
    d = b.d + pad;
  let low = 0,
    high = 1;
  if (Math.abs(du) < 1e-7) {
    if (Math.abs(u) > w) return 1;
  } else {
    const near = (-w - u) / du,
      far = (w - u) / du;
    low = Math.max(low, Math.min(near, far));
    high = Math.min(high, Math.max(near, far));
  }
  if (Math.abs(dv) < 1e-7) {
    if (Math.abs(v) > d) return 1;
  } else {
    const near = (-d - v) / dv,
      far = (d - v) / dv;
    low = Math.max(low, Math.min(near, far));
    high = Math.min(high, Math.max(near, far));
  }
  return high >= low ? low : 1;
}

/** Render-only obstruction limits. Never move the target, physics or
 * the underlying follow spring when the view is squeezed against a wall. */
export class ChaseClearance {
  private readonly walls: Footprint[] = [];
  private readonly adjusted = new Vector3();
  private fraction = 1;
  private overhead = 0;

  constructor(layout: WorldLayout) {
    for (const b of layout.buildings ?? []) {
      this.add(
        b.centerX,
        b.centerZ,
        b.halfWidthX,
        b.halfLengthZ,
        b.heightM,
        b.yawRad ?? 0,
        !!layout.street,
      );
    }
    for (const w of layout.walls) {
      if ((!w.fixture || w.fixture === 'masonry') && w.heightM > 1.8)
        this.add(w.centerX, w.centerZ, w.halfWidthX, w.halfLengthZ, w.heightM, w.yawRad);
    }
    for (const m of layout.landmarks ?? []) {
      if (m.hasCollider) this.add(m.x, m.z, m.halfWidthX, m.halfLengthZ, m.heightM, m.yawRad);
    }
  }

  add(x: number, z: number, w: number, d: number, top: number, yaw: number, shops = false) {
    this.walls.push({
      x,
      z,
      w,
      d,
      top,
      c: Math.cos(yaw),
      s: Math.sin(yaw),
      radius: Math.hypot(w, d) + 3,
      shops,
    });
  }

  reset() {
    this.fraction = 1;
    this.overhead = 0;
  }

  // The introductory shot may be abandoned. Testing it must not compress
  // the ordinary follow spring when a building is in the way.
  hasRoom(car: Vector3, eye: Vector3) {
    const dx = eye.x - car.x,
      dz = eye.z - car.z;
    for (let i = 0; i < this.walls.length; i++) {
      const b = this.walls[i]!;
      if (car.y > b.top + 0.4) continue;
      if (entry(b, car.x - b.x, car.z - b.z, dx, dz, b.shops ? 2.13 : 0.4) < 1) return false;
    }
    return true;
  }

  resolve(car: Vector3, eye: Vector3, look: Vector3, dt: number) {
    const dx = eye.x - car.x,
      dz = eye.z - car.z;
    const length = Math.sqrt(dx * dx + dz * dz);
    let limit = 1,
      awning = 0;
    for (let i = 0; i < this.walls.length; i++) {
      const b = this.walls[i]!;
      const x = car.x - b.x,
        z = car.z - b.z;
      const reach = length + b.radius;
      if (x * x + z * z > reach * reach || car.y > b.top + 0.4) continue;
      // The 20 cm near plane and its corners must stay in front of the facade.
      limit = Math.min(limit, entry(b, x, z, dx, dz, 0.4));
      if (b.shops) {
        // Maximum 1.73 m projection. Lower the eye under the fascia on
        // the pavement, even when the car itself is already underneath it.
        const clearance = Math.max(
          Math.abs((x + dx) * b.c - (z + dz) * b.s) - b.w,
          Math.abs((x + dx) * b.s + (z + dz) * b.c) - b.d,
        );
        awning = Math.max(awning, Math.min(1, (3.25 - clearance) / 1.2));
      }
    }
    this.overhead = Math.max(awning, expDamp(this.overhead, 0, 6, dt));
    // Move in as we lower the eye. A full arm under the shop awning
    // would let the roof hide the next arrow as the car drives away.
    this.fraction = Math.min(limit, 1 - 0.34 * this.overhead, expDamp(this.fraction, 1, 5.5, dt));
    if (this.fraction > 0.9999) this.fraction = 1;
    if (this.overhead < 0.0001) this.overhead = 0;
    if (this.fraction === 1 && !this.overhead) return look;
    eye.x = car.x + dx * this.fraction;
    eye.z = car.z + dz * this.fraction;
    eye.y -= Math.max(0, eye.y - 2.36) * this.overhead;
    // As the chase arm shortens, tilt down to keep both the roof and
    // the start of the road visible. Ease out on leaving an obstruction.
    this.adjusted.copy(look);
    const compression = 1 - this.fraction;
    this.adjusted.lerp(car, compression);
    this.adjusted.y += compression * 0.45;
    return this.adjusted;
  }
}
