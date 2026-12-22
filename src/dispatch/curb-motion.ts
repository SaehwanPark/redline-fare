import type { CurbAnchor } from '../shared/road-graph';
import type { Vec3 } from '../shared/types';
import {
  CURB_STOP_ALIGN_SEC,
  CURB_STOP_TOTAL_SEC,
  easeAlignT,
  lerpAngleShortest,
} from './curb-stop';

const brake = CURB_STOP_ALIGN_SEC;
const maxLead = CURB_STOP_TOTAL_SEC - brake - 0.14;

// Integral of smoothstep, with no acceleration step at either join.
function rampArea(t: number): number {
  return t * t * t * (1 - 0.5 * t);
}

export class CurbMotion {
  private startX = 0;
  private startZ = 0;
  private startYaw = 0;
  private dx = 0;
  private dz = 0;
  private turnTo = 0;
  private distance = 0;
  private entry = 0;
  private cruise = 0;
  private ramp = 0;
  private lead = 0;
  x = 0;
  z = 0;
  yawRad = 0;

  get duration() {
    return this.lead + brake;
  }

  begin(x: number, z: number, yaw: number, velocity: Readonly<Vec3>, target: Readonly<CurbAnchor>) {
    this.startX = x;
    this.startZ = z;
    this.startYaw = yaw;
    this.turnTo = target.yawRad;
    this.dx = target.pos.x - x;
    this.dz = target.pos.z - z;
    const d = Math.hypot(this.dx, this.dz);
    this.distance = d;
    // A lateral slide or a car rolling away cannot contribute its full
    // speed to travel towards the berth.
    const v = d > 0 ? Math.max(0, (velocity.x * this.dx + velocity.z * this.dz) / d) : 0;
    this.entry = v;
    // Approach, then align for 0.6 s. At most 1.26 s of the wait may be
    // used to coast. Short moves near rest don't need a full approach.
    this.lead = Math.min(maxLead, Math.max(0, ((d - (v * brake) / 2) * 1.5) / Math.max(v, 1.5)));
    // When rolling too slowly to cover the remaining distance, ease into
    // the crawl early, then coast. Solve for the speed whose integral is d.
    this.ramp = d > v * (this.lead + brake / 2) ? Math.min(0.6, this.lead) : this.lead;
    this.cruise = (d - (v * this.ramp) / 2) / (this.lead + (brake - this.ramp) / 2);
  }

  private fraction(t: number) {
    if (t >= this.duration || this.distance === 0) return 1;
    if (this.lead === 0) return easeAlignT(t / brake, (this.entry * brake) / this.distance);
    if (t < this.ramp)
      return (
        (this.entry * t + (this.cruise - this.entry) * this.ramp * rampArea(t / this.ramp)) /
        this.distance
      );
    const remaining = Math.min(brake, this.duration - t);
    const tail = this.cruise * (Math.max(0, this.lead - t) + brake * rampArea(remaining / brake));
    return 1 - tail / this.distance;
  }

  sample(elapsed: number) {
    const amount = this.fraction(elapsed);
    this.x = this.startX + this.dx * amount;
    this.z = this.startZ + this.dz * amount;
    this.yawRad = lerpAngleShortest(
      this.startYaw,
      this.turnTo,
      easeAlignT(elapsed / this.duration),
    );
  }

  boarding(elapsed: number) {
    return Math.min(1, Math.max(0, (elapsed - this.lead) / brake));
  }
}
