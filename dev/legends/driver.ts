import { computeMaxSteerAngleRad } from '../../src/physics/input-assist';
import { clamp, smoothstep, yawFromQuat } from '../../src/shared/math';
import type { Track, TrackPosition } from '../../src/shared/circuit/track';
import type { VehiclePreset } from '../../src/shared/presets';
import type { VehicleSnapshot } from '../../src/shared/types';
import { makeInput } from '../headless/scenarios';

// Smooth adjacent changes in heading while keeping a full car and margin
// inside the asphalt. Cyclic coordinates avoid a kink at the timing line.
function line(track: Track, width: number) {
  const p = track.points,
    n = p.length;
  const offsets = new Float64Array(n);
  const x = Float64Array.from(p, (a) => a.x),
    z = Float64Array.from(p, (a) => a.z);
  for (let iteration = 0; iteration < 480; iteration++) {
    const step = iteration < 100 ? 10 : iteration < 220 ? 5 : iteration < 360 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const l = (i + n - step) % n,
        r = (i + step) % n,
        a = p[i]!;
      const dx = x[l]! + x[r]! - 2 * x[i]!,
        dz = z[l]! + z[r]! - 2 * z[i]!;
      const ll = (i + n - step * 2) % n,
        rr = (i + step * 2) % n;
      const ddx = 4 * dx - x[ll]! - x[rr]! + 2 * x[i]!;
      const ddz = 4 * dz - z[ll]! - z[rr]! + 2 * z[i]!;
      const delta = (ddx * a.rx + ddz * a.rz) * 0.14;
      const d = clamp(offsets[i]! + delta, width - a.left, a.right - width);
      offsets[i] = d;
      x[i] = a.x + a.rx * d;
      z[i] = a.z + a.rz * d;
    }
  }
  return { offsets, x, z };
}

export function gripAt(spec: VehiclePreset, speed: number, entry = false) {
  const { track, tire, massKg } = spec;
  if (!track) throw new Error('Missing track configuration');
  // Allow for a straight with both V4 aero surfaces unloaded before
  // turn-in. A brake request restores full load on its first tick.
  const unload =
    entry && track.model === 'evo' ? track.electric!.loadReduction * smoothstep(35, 50, speed) : 0;
  const load =
    9.81 +
    (0.6125 * (track.frontLiftArea + track.rearLiftArea) * speed ** 2 * (1 - unload)) / massKg;
  return (
    tire.peakMu *
    load *
    clamp(
      1 - (((load * massKg) / 4 - tire.refWheelLoadN) * tire.loadSensitivity) / 1000,
      0.72,
      1.18,
    )
  );
}
export class LimitDriver {
  readonly input = makeInput(0, 0, 0, 0, false);
  readonly targets: Float64Array;
  readonly path: ReturnType<typeof line>;
  target = 0;
  constructor(
    readonly track: Track,
    readonly spec: VehiclePreset,
    readonly seed: number,
    readonly pace = 1,
  ) {
    const { points: p, length } = track,
      n = p.length;
    const { x, z } = (this.path = line(track, spec.halfWidthM + 1.55));
    const goals = (this.targets = new Float64Array(n));
    const curve = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i + n - 4) % n,
        b = (i + 4) % n;
      const ax = x[i]! - x[a]!,
        az = z[i]! - z[a]!,
        bx = x[b]! - x[i]!,
        bz = z[b]! - z[i]!;
      const k =
        (Math.atan2(ax * bz - az * bx, ax * bx + az * bz) * 2) /
        (Math.hypot(ax, az) + Math.hypot(bx, bz));
      curve[i] = Math.abs(k);
      const bank = -Math.sign(k) * p[i]!.bank;
      // Unloading on crests reduces the lateral force available to turn.
      const crest = Math.max(
        0,
        (p[a]!.grade - p[b]!.grade) / (Math.hypot(ax, az) + Math.hypot(bx, bz)),
      );
      let low = 0,
        high = 117;
      for (let j = 0; j < 15; j++) {
        const v = (high + low) * 0.5;
        // A V4 that arrives below its plan also loses aerodynamic load.
        // Budget for the lower dynamic pressure at the chosen entry pace.
        const approach = spec.track?.model === 'evo' ? v * Math.min(1, pace) : v;
        if (
          v * v * (Math.abs(k) + 0.45 * spec.tire.peakMu * crest) <=
          gripAt(spec, approach, true) * 0.78 * pace ** 2 + bank * 8
        )
          low = v;
        else high = v;
      }
      goals[i] = low;
    }
    for (let i = 2 * n - 1; i >= 0; i--) {
      const j = i % n,
        b = (j + 1) % n,
        ds = (p[b]!.s || length) - p[j]!.s;
      const v = goals[b]!,
        g = gripAt(spec, v);
      const brake = Math.min(g, spec.brakeForceMaxN / spec.massKg);
      const reserve = Math.sqrt(Math.max(0.16, 1 - ((curve[b]! * v * v) / g) ** 2));
      const decel =
        brake * 0.65 * pace * reserve +
        9.81 * p[j]!.grade +
        (0.6125 * spec.dragAreaCdA * v * v) / spec.massKg;
      goals[j] = Math.min(goals[j]!, Math.sqrt(v * v + 2 * ds * decel));
    }
  }
  targetAt(index: number) {
    return Math.min(this.targets[index]!, this.targets[(index + 1) % this.targets.length]!);
  }
  drive(v: Readonly<VehicleSnapshot>, loc: TrackPosition) {
    const { points: p, length } = this.track,
      n = p.length,
      speed = v.speedMs;
    const look = 5 + speed * 0.41;
    const s = (loc.s + look) % length;
    let j = loc.index;
    while ((p[(j + 1) % n]!.s || length) < s || p[j]!.s > s) j = (j + 1) % n;
    const b = (j + 1) % n,
      a = p[j]!,
      f = (s - a.s) / ((p[b]!.s || length) - a.s);
    const offset = 0.05 * Math.sin(loc.s * 0.013 + this.seed);
    const x = this.path.x[j]! * (1 - f) + this.path.x[b]! * f + a.rx * offset - v.position.x;
    const z = this.path.z[j]! * (1 - f) + this.path.z[b]! * f + a.rz * offset - v.position.z;
    const yaw =
      yawFromQuat(v.rotation) +
      v.yawRateRadS * 0.075 -
      Math.atan2(v.lateralSpeedMs, Math.max(5, v.forwardSpeedMs)) * 0.72;
    const curvature = (2 * (z * Math.sin(yaw) - x * Math.cos(yaw))) / Math.max(1, x * x + z * z);
    const norm =
      Math.atan(curvature * (this.spec.frontAxleZM + this.spec.rearAxleZM + 0.0007 * speed ** 2)) /
      computeMaxSteerAngleRad(speed, this.spec.assist);
    let command = clamp(norm, -1, 1);
    for (let i = 0; i < 7; i++)
      command = clamp(
        norm / (1 + 1.45 * smoothstep(8, 15, speed) * (1 - Math.abs(command)) ** 3),
        -1,
        1,
      );
    const u = this.input;
    u.steer = command;
    this.target = this.targetAt(loc.index);
    u.throttle = clamp((this.target - speed) * 0.8 + 0.2, 0, 1);
    u.brake = clamp((speed - this.target) * 0.8, 0, 1);
    return u;
  }
}
