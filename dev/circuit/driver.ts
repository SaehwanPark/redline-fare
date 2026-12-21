import { computeMaxSteerAngleRad } from '../../src/physics/input-assist';
import { clamp, yawFromQuat, smoothstep } from '../../src/shared/math';
import type { VehiclePreset } from '../../src/shared/presets';
import type { VehicleSnapshot } from '../../src/shared/types';
import type { Track, TrackPosition } from '../../src/shared/circuit/track';
import { makeInput } from '../headless/scenarios';

export class Driver {
  readonly input = makeInput(0, 0, 0, 0, false);
  readonly targets: Float64Array;
  constructor(
    readonly track: Track,
    readonly spec: VehiclePreset,
    readonly seed: number,
  ) {
    const { points: p, length } = track,
      n = p.length;
    const goals = (this.targets = new Float64Array(n));
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n]!,
        b = p[(i + 1) % n]!;
      const k = Math.hypot(b.rx - a.rx, b.rz - a.rz) / Math.hypot(b.x - a.x, b.z - a.z);
      goals[i] = Math.min(78, Math.sqrt(5.1 / Math.max(0.0001, k)));
    }
    // Back-propagate braking distance through the seam and reserve turn-in space.
    for (let i = 2 * n - 1; i >= 0; i--) {
      const j = i % n,
        k = (j + 1) % n;
      const ds = (p[k]!.s || length) - p[j]!.s;
      goals[j] = Math.min(goals[j]!, Math.sqrt(goals[k]! ** 2 + 2 * ds * (4.5 + 9 * p[j]!.grade)));
    }
  }
  drive(v: Readonly<VehicleSnapshot>, loc: TrackPosition, lateralTarget = 0) {
    const { points: p, length } = this.track,
      n = p.length,
      speed = v.speedMs;
    let j = loc.index;
    const look = Math.max(6, 4 + speed * 0.43);
    const s = (loc.s + look) % length;
    while ((p[(j + 1) % n]!.s || length) < s || p[j]!.s > s) j = (j + 1) % n;
    const a = p[j]!,
      b = p[(j + 1) % n]!,
      f = (s - a.s) / ((b.s || length) - a.s);
    const offset = lateralTarget + 0.13 * Math.sin(loc.s * 0.018 + this.seed);
    const x = a.x + f * (b.x - a.x) + offset * a.rx - v.position.x,
      z = a.z + f * (b.z - a.z) + offset * a.rz - v.position.z;
    const yaw = yawFromQuat(v.rotation) + v.yawRateRadS * 0.16 * smoothstep(22, 38, speed);
    const k = (2 * (z * Math.sin(yaw) - x * Math.cos(yaw))) / Math.max(x * x + z * z, 1);
    const wheelbase = this.spec.frontAxleZM + this.spec.rearAxleZM;
    const norm =
      Math.atan(k * (wheelbase + 0.0018 * speed * speed)) /
      computeMaxSteerAngleRad(speed, this.spec.assist);
    let command = clamp(norm, -1, 1);
    for (let i = 0; i < 5; i++)
      command = clamp(
        norm / (1 + 1.45 * smoothstep(8, 15, speed) * (1 - Math.abs(command)) ** 3),
        -1,
        1,
      );
    this.input.steer = command;
    const target = Math.min(this.targets[loc.index]!, this.targets[(loc.index + 1) % n]!);
    this.input.throttle = clamp((target - speed) * 0.48 + 0.11, 0, 1);
    this.input.brake = clamp((speed - target) * 0.55, 0, 1);
    return this.input;
  }
}
