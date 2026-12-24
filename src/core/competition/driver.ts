import { MountainLine } from './mountain-line';
import { guideProfile } from '../../data/guide-profile';
import { STOCK_ASSISTS } from '../../shared/driver-settings';
import { guidePlan } from '../../shared/circuit/guide';
import { styles, type DriverStyle } from '../../shared/circuit/difficulty';
import { computeMaxSteerAngleRad } from '../../physics/input-assist';
import { clamp, smoothstep, yawFromQuat } from '../../shared/math';
import type { VehiclePreset } from '../../shared/presets';
import type { RawInputFrame, VehicleSnapshot } from '../../shared/types';
import type { Track, TrackPosition } from '../../shared/circuit/track';

export interface RunningCar {
  readonly withdrawn?: boolean;
  readonly duelClearance?: number;
  readonly state: Readonly<VehicleSnapshot>;
  readonly spec: Readonly<VehiclePreset>;
  readonly loc: Readonly<TrackPosition>;
}
export type Tactic = 'line' | 'follow' | 'attack' | 'defend' | 'alongside' | 'return';
export function gap(a: number, b: number, length: number) {
  const d = b - a;
  return d - length * Math.round(d / length);
}

// Reserve braking distance across the start line too. All limits are speed
// targets for the pedals, never modifications of a vehicle or its tyres.
export function brakingPlan(track: Track, corner: number, deceleration: number, maxSpeed = 78) {
  const p = track.points,
    n = p.length,
    plan = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = p[track.closed ? (i + n - 1) % n : Math.max(0, i - 1)]!,
      b = p[track.closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
    const curvature = Math.hypot(b.rx - a.rx, b.rz - a.rz) / Math.hypot(b.x - a.x, b.z - a.z);
    plan[i] = Math.min(maxSpeed, Math.sqrt(corner / Math.max(0.0001, curvature)));
  }
  for (let i = track.closed ? n * 2 - 1 : n - 2; i >= 0; i--) {
    const j = i % n,
      k = (j + 1) % n;
    const ds = (track.closed ? p[k]!.s || track.length : p[k]!.s) - p[j]!.s;
    plan[j] = Math.min(
      plan[j]!,
      Math.sqrt(plan[k]! ** 2 + 2 * ds * (deceleration + 9 * p[j]!.grade)),
    );
  }
  return plan;
}

export class CircuitDriver {
  readonly input: RawInputFrame = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: false,
    gearShiftRequest: 0,
  };
  tactic: Tactic = 'line';
  private readonly mountain?: MountainLine;
  private chaser = false;
  private following = 0;
  private side = 0;
  private offset = 0;
  private passing = -1;
  private limit = Infinity;
  private readonly plan: Float64Array;
  constructor(
    readonly track: Track,
    readonly seed: number,
    readonly pace = 1,
    readonly style: DriverStyle = styles.Pro,
    spec?: VehiclePreset,
  ) {
    if (!track.closed) this.mountain = new MountainLine();
    // Mountain passes and Legends share measured brake and corner limits.
    // Keep scripted rivals on their authored plans.
    if (spec && (!track.closed || (spec.track && !style.specialty))) {
      const profile = guideProfile(spec, 'Sport', STOCK_ASSISTS);
      const { limits } = guidePlan(track, profile, 'safe');
      const scale = pace * Math.sqrt(style.corner / styles.Pro.corner);
      this.plan = Float64Array.from(limits, (v) => Math.min(track.closed ? 85 : 62, v * scale));
      return;
    }
    this.plan = brakingPlan(
      track,
      style.corner * pace ** 2,
      style.deceleration * pace,
      style.specialty === 'speed' ? 85 : 78,
    );
  }
  reset(chaser = false) {
    this.mountain?.reset();
    this.chaser = chaser;
    this.following = 0;
    this.side = this.offset = 0;
    this.passing = -1;
    this.tactic = 'line';
  }
  roll(car: RunningCar, speed: number) {
    const delta = speed - car.state.speedMs;
    this.input.steer = this.steer(car, 0);
    this.input.throttle = clamp(delta * 0.65 + 0.085, 0, 1);
    this.input.brake = clamp(-delta * 0.65, 0, 1);
    return this.input;
  }
  drive(cars: readonly RunningCar[], slot: number) {
    const self = cars[slot]!,
      v = self.state,
      p = self.loc;
    const speed = v.speedMs;
    const next = (p.index + 1) % this.plan.length;
    this.limit = Math.min(this.plan[p.index]!, this.plan[next]!);
    let target = this.choose(cars, slot);
    if (cars.length > 2) target = this.room(cars, slot, target);
    const move = 0.014 + speed * 0.0001;
    this.offset += clamp(target - this.offset, -move, move);
    this.input.steer = this.steer(
      self,
      this.offset + this.style.lineError * Math.sin(p.s * 0.018 + this.seed),
    );
    const throttle = clamp((this.limit - speed) * 0.48 + 0.11, 0, this.style.throttle);
    this.input.throttle =
      this.style.specialty === 'steady' ? Math.min(throttle, this.input.throttle + 0.02) : throttle;
    this.input.brake = clamp((speed - this.limit) * 0.55, 0, 1);
    return this.input;
  }
  // The nearest car may be on the other side of the track. Check the
  // intended lane against the whole queue before accelerating into a gap.
  private separation(a: number, b: number) {
    return this.track.closed ? gap(a, b, this.track.length) : b - a;
  }
  private room(cars: readonly RunningCar[], slot: number, target: number) {
    const car = cars[slot]!,
      p = car.loc,
      half = car.spec.halfWidthM;
    let closest = 8;
    for (let i = 0; i < cars.length; i++) {
      if (i === slot || cars[i]!.withdrawn) continue;
      const other = cars[i]!;
      const d = this.separation(p.s, other.loc.s);
      if (d <= -8 || d >= 65) continue;
      const side = p.lateral - other.loc.lateral,
        across = Math.abs(side);
      // Hold separate lines past the nose-to-nose instant until the rear
      // bumpers are clear. Neither car gets to cut back to the middle early.
      if (Math.abs(d) < closest && across > 1.05) {
        closest = Math.abs(d);
        const sign = Math.sign(side);
        const station = this.track.points[p.index]!;
        const edge = (sign > 0 ? station.right : station.left) - half - 0.45;
        target = sign * Math.min(edge, Math.max(1.65, sign * target));
        this.tactic = 'alongside';
      }
      if (d <= 0) continue;
      const margin = half + other.spec.halfWidthM + 0.4;
      if (across >= margin && Math.abs(target - other.loc.lateral) >= margin) continue;
      const room = d - car.spec.halfLengthM - other.spec.halfLengthM - 1.4;
      const close = Math.min(room * 0.55, Math.sqrt(10 * Math.max(0, room)));
      this.limit = Math.min(this.limit, Math.max(0, other.state.speedMs + close));
    }
    return target;
  }
  private passingRoom(cars: readonly RunningCar[], slot: number, ahead: number, near: number) {
    const s = cars[slot]!.loc.s;
    for (let i = 0; i < cars.length; i++) {
      if (i === slot || i === ahead || cars[i]!.withdrawn) continue;
      const d = this.separation(s, cars[i]!.loc.s);
      if (d > -8 && d < near + 16) return false;
    }
    return true;
  }

  private clearLane(index: number, side: number, space: number, distance: number) {
    const points = this.track.points,
      start = points[index]!;
    for (let i = index; ; i = (i + 1) % points.length) {
      if (!this.track.closed && i < index) return false;
      const p = points[i]!;
      if ((side > 0 ? p.right : p.left) < space || p.rx * start.rx + p.rz * start.rz < 0.975)
        return false;
      if (this.separation(start.s, p.s) >= distance) return true;
    }
  }
  private choose(cars: readonly RunningCar[], slot: number) {
    const self = cars[slot]!,
      p = self.loc,
      v = self.state;
    const station = this.track.points[p.index]!;
    const heading =
      station.rx * Math.cos(yawFromQuat(v.rotation)) -
      station.rz * Math.sin(yawFromQuat(v.rotation));
    this.tactic = 'line';
    if (Math.abs(p.lateral) > p.width - 0.6 || heading < 0.63) {
      this.tactic = 'return';
      this.passing = -1;
      this.limit = Math.min(this.limit, heading < 0.63 ? 4 : 10);
      return 0;
    }
    if (this.mountain && cars.length === 2) {
      const other = cars[1 - slot]!;
      if (other.withdrawn) return 0;
      const line = this.mountain.choose(
        this.track,
        self,
        other,
        this.limit,
        this.style.closingSpeed,
      );
      this.limit = this.mountain.limit;
      this.tactic = this.mountain.tactic;
      return line;
    }
    let ahead = -1,
      near = Infinity,
      behind = -1,
      rear = Infinity;
    for (let i = 0; i < cars.length; i++) {
      if (i === slot || cars[i]!.withdrawn) continue;
      const other = cars[i]!;
      const d = this.separation(p.s, other.loc.s);
      if (d >= 0 && d < near) {
        ahead = i;
        near = d;
      }
      if (d < 0 && -d < rear) {
        behind = i;
        rear = -d;
      }
    }
    const own = self.spec.halfWidthM;
    // At 50 m/s the usual gap exceeds the 34 m attack window. Keep
    // Legends close enough to try a pass, including after losing the lead.
    const legendsDuel = !!self.duelClearance && !!self.spec.track && !this.style.specialty;
    const headway = 8 + v.speedMs * (legendsDuel ? 0.32 : 0.55);
    if (this.passing >= 0 && cars[this.passing]!.withdrawn) this.passing = -1;
    if (this.passing >= 0) {
      const rival = cars[this.passing]!;
      const d = this.separation(p.s, rival.loc.s);
      if (d < -9 || d > 40 || (d > 10 && rival.state.speedMs > v.speedMs + 1.2)) this.passing = -1;
      else {
        this.tactic = Math.abs(d) < 6 ? 'alongside' : 'attack';
        // Reserve braking room until both cars are laterally clear.
        if (
          d > 0 &&
          this.side * (p.lateral - rival.loc.lateral) < own + rival.spec.halfWidthM + 0.35
        )
          this.limit = Math.min(this.limit, rival.state.speedMs + Math.max(0, d - 6) * 0.45);
        const edge = (this.side > 0 ? station.right : station.left) - own - 0.4;
        return (
          this.side *
          Math.min(
            edge,
            Math.max(1.65, this.side * rival.loc.lateral + own + rival.spec.halfWidthM + 0.65),
          )
        );
      }
    }
    // A pass changes the sign of the centre gap before either bumper is
    // clear. Keep the outside line through that change in a two-car duel.
    const beside =
      self.duelClearance && near < self.duelClearance + 1.5 ? ahead : rear < 7 ? behind : -1;
    if (beside >= 0) {
      const rival = cars[beside]!;
      const diff = p.lateral - rival.loc.lateral;
      if (Math.abs(diff) > 1.1) {
        this.tactic = 'alongside';
        return Math.sign(diff) * Math.min(1.6, p.width - own - 0.5);
      }
    }
    if (ahead < 0 || near > headway + 13) this.following = 0;
    if (ahead >= 0 && near < headway + 13) {
      const rival = cars[ahead]!,
        delta = v.speedMs - rival.state.speedMs;
      // A battle chaser can be speed matched to a slower leader by the
      // headway controller. Wait for a sustained gap in pace before attacking.
      if (
        (this.chaser || legendsDuel) &&
        Math.abs(delta) < 0.5 &&
        this.limit > rival.state.speedMs + 5
      )
        this.following++;
      else this.following = 0;
      const margin = own + rival.spec.halfWidthM + 0.65;
      const left = station.left + rival.loc.lateral - own - 0.45;
      const right = station.right - rival.loc.lateral - own - 0.45;
      const side =
        left > margin && right > margin
          ? this.seed % 2
            ? 1
            : -1
          : right > margin
            ? 1
            : left > margin
              ? -1
              : 0;
      if (
        side &&
        (delta > this.style.closingSpeed || this.following >= 120) &&
        this.limit > v.speedMs - 1 &&
        near > 8 &&
        near < 34 &&
        this.passingRoom(cars, slot, ahead, near) &&
        this.clearLane(p.index, side, own + margin + 0.65, Math.max(50, v.speedMs * 3.5))
      ) {
        this.passing = ahead;
        this.side = side;
        this.tactic = 'attack';
        return side * Math.max(1.65, side * rival.loc.lateral + margin);
      }
      if (Math.abs(rival.loc.lateral - p.lateral) < margin) {
        this.tactic = 'follow';
        this.limit = Math.min(
          this.limit,
          Math.max(0, rival.state.speedMs + (near - headway) * 0.8),
        );
        return 0;
      }
    }
    if (this.style.specialty === 'defend' && behind >= 0 && rear > 8 && rear < 32 && ahead === -1) {
      this.tactic = 'defend';
      return (this.seed % 2 ? 1 : -1) * Math.min(1.1, p.width - own - 0.55);
    }
    if (behind >= 0 && rear < 18 && rear > 7 && cars[behind]!.state.speedMs > v.speedMs + 0.5) {
      this.tactic = 'defend';
      return (this.seed % 2 ? 1 : -1) * 0.55;
    }
    return 0;
  }

  private steer(car: RunningCar, offset: number) {
    const { loc, state: v, spec } = car,
      p = this.track.points,
      n = p.length;
    const speed = v.speedMs;
    const look = Math.max(6, 4 + speed * 0.43);
    const s = this.track.closed
      ? (loc.s + look) % this.track.length
      : Math.min(loc.s + look, p[n - 1]!.s);
    let j = loc.index;
    if (!this.track.closed) {
      j = Math.min(j, n - 2);
      while (j < n - 2 && p[j + 1]!.s < s) j++;
    } else while ((p[(j + 1) % n]!.s || this.track.length) < s || p[j]!.s > s) j = (j + 1) % n;
    const a = p[j]!,
      b = p[(j + 1) % n]!,
      t = (s - a.s) / ((this.track.closed ? b.s || this.track.length : b.s) - a.s);
    const x = a.x + t * (b.x - a.x) + a.rx * offset - v.position.x;
    const z = a.z + t * (b.z - a.z) + a.rz * offset - v.position.z;
    const yaw = yawFromQuat(v.rotation) + v.yawRateRadS * 0.16 * smoothstep(22, 38, speed);
    const heading = z * Math.sin(yaw) - x * Math.cos(yaw);
    if (x * Math.sin(yaw) + z * Math.cos(yaw) > 0) return Math.sign(heading) || 1;
    const bend = (2 * heading) / Math.max(1, x * x + z * z);
    const desired =
      Math.atan(bend * (spec.frontAxleZM + spec.rearAxleZM + 0.0018 * speed * speed)) /
      computeMaxSteerAngleRad(speed, spec.assist);
    let steer = clamp(desired, -1, 1);
    const gain = 1.45 * smoothstep(8, 15, speed);
    for (let i = 0; i < 5; i++)
      steer = clamp(desired / (1 + gain * (1 - Math.abs(steer)) ** 3), -1, 1);
    return steer;
  }
}
