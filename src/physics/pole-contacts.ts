import { DrivingView } from '../shared/driving-view';
import type { NpcProxyTransform } from '../shared/phase2-types';
import type { WallDef } from '../shared/world-layout';
import type { ChunkColliderManager } from './chunk-collider-manager';

export const BREAK_IMPULSE_NS = 13500;

export class PoleContact {
  at = -1;
  dirX = 0;
  dirZ = 0;
  touching = false;
  unseen = 0;
  readonly id: string;
  constructor(
    readonly wall: WallDef,
    readonly index: number,
  ) {
    this.id = wall.id;
  }
}

/** Only active impacts are visited each tick. The renderer borrows the sparse list. */
export class PoleContacts {
  // Borrow the pre-step transforms, including the latest dynamic body poses.
  traffic: readonly Readonly<NpcProxyTransform>[] = [];
  readonly fallen: PoleContact[] = [];
  readonly snapshot = { fallen: this.fallen, revision: 0, hitAt: -1, impulse: 0 };
  private readonly contacts: PoleContact[] = [];
  private readonly view = new DrivingView();

  constructor(
    private readonly chunks: ChunkColliderManager,
    private readonly poles: readonly PoleContact[],
  ) {}
  reset() {
    this.traffic = [];
    for (const p of this.poles) {
      if (p.at >= 0) this.chunks.setBroken(p.index, false);
      p.at = -1;
      p.touching = false;
    }
    this.contacts.length = 0;
    this.fallen.length = 0;
    this.snapshot.revision++;
    this.snapshot.hitAt = -1;
    this.snapshot.impulse = 0;
    this.view.reset();
  }
  impact(p: PoleContact, time: number, impulse: number, vx: number, vz: number) {
    this.snapshot.hitAt = time;
    this.snapshot.impulse = impulse;
    if (impulse < BREAK_IMPULSE_NS) {
      p.touching = true;
      this.contacts.push(p);
      return false;
    }
    const speed = Math.max(0.001, Math.hypot(vx, vz));
    p.at = time;
    p.dirX = vx / speed;
    p.dirZ = vz / speed;
    p.unseen = 0;
    this.fallen.push(p);
    this.chunks.setBroken(p.index, true);
    this.snapshot.revision++;
    return true;
  }
  private occupied(wall: WallDef) {
    // Only reached once a hidden post is ready to come back. The body
    // radius also protects the corners of a tilted wreck.
    const base = Math.hypot(wall.halfWidthX, wall.halfLengthZ);
    for (let i = 0; i < this.traffic.length; i++) {
      const n = this.traffic[i]!;
      if (!n.active) continue;
      const dx = n.x - wall.centerX;
      const dz = n.z - wall.centerZ;
      const reach = base + Math.hypot(n.halfWidthM, n.halfLengthM, n.halfHeightM);
      if (dx * dx + dz * dz <= reach * reach) return true;
    }
    return false;
  }
  update(x: number, z: number, fx: number, fz: number, look: number, time: number, dt: number) {
    // Solver bounce and continued throttle are one contact until the bumper clears.
    for (let i = this.contacts.length - 1; i >= 0; i--) {
      const p = this.contacts[i]!;
      const dx = p.wall.centerX - x,
        dz = p.wall.centerZ - z;
      if (dx * dx + dz * dz < 3.6 ** 2) continue;
      p.touching = false;
      this.contacts[i] = this.contacts[this.contacts.length - 1]!;
      this.contacts.pop();
    }
    if (!this.fallen.length) return;
    this.view.update(fx, fz, look, dt);
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const p = this.fallen[i]!;
      const dx = p.wall.centerX - x,
        dz = p.wall.centerZ - z;
      p.unseen = dx * dx + dz * dz < 30 * 30 || this.view.protects(dx, dz) ? 0 : p.unseen + dt;
      if (time - p.at < 6 || p.unseen < 0.8 || this.occupied(p.wall)) continue;
      this.chunks.setBroken(p.index, false);
      p.at = -1;
      p.touching = false;
      this.fallen[i] = this.fallen[this.fallen.length - 1]!;
      this.fallen.pop();
      this.snapshot.revision++;
    }
  }
}
