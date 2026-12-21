import type { TrackPosition } from '../../src/shared/circuit/track';
import type { VehicleSnapshot } from '../../src/shared/types';
import type { Driver } from './driver';
import type { CourseId } from '../../src/shared/circuit/setup';
import { clamp, smoothstep } from '../../src/shared/math';

export type Task = 'brake' | 'late' | 'step' | 'exit' | 'kerb';
export interface Exercise {
  kind: Task;
  track: CourseId;
  start: number;
  event: number;
  finish: number;
  direction?: number;
}

// All starts are standing. The thresholds are in course metres, except for
// the 130 km/h braking trigger. No placement once the car is moving.
export const calibration: Exercise[] = [
  { kind: 'brake', track: 'north', start: 17880, event: 130, finish: 19500 },
  { kind: 'late', track: 'gp', start: 4110, event: 4250, finish: 4720 },
  { kind: 'step', track: 'north', start: 18250, event: 18420, finish: 18565, direction: 1 },
  { kind: 'exit', track: 'gp', start: 2270, event: 2524, finish: 2630 },
  { kind: 'kerb', track: 'gp', start: 2250, event: 2470, finish: 2630, direction: -1 },
];
export const holdout: Exercise[] = [
  { kind: 'brake', track: 'south', start: 6050, event: 130, finish: 7070 },
  { kind: 'late', track: 'south', start: 6810, event: 6975, finish: 7510 },
  { kind: 'step', track: 'south', start: 6170, event: 6340, finish: 6485, direction: -1 },
  { kind: 'exit', track: 'north', start: 5080, event: 5318, finish: 5420 },
  { kind: 'kerb', track: 'north', start: 5030, event: 5210, finish: 5420, direction: 1 },
];

export function trigger(
  e: Exercise,
  loc: TrackPosition,
  v: Readonly<VehicleSnapshot>,
  wouldBrake: number,
) {
  if (e.kind === 'brake') return v.speedKmh >= e.event;
  if (e.kind === 'late') return loc.s >= e.event && wouldBrake > 0.16;
  return loc.s >= e.event - (e.kind === 'kerb' ? 52 : 0);
}

export function command(
  driver: Driver,
  e: Exercise,
  loc: TrackPosition,
  v: Readonly<VehicleSnapshot>,
  eventTick: number,
) {
  const s = loc.s,
    d = s - e.event;
  const envelope = smoothstep(-59, -13, d) * (1 - smoothstep(11, 61, d));
  const drift = e.kind === 'kerb' ? (e.direction ?? 1) * (loc.width - 0.12) * envelope : 0;
  const u = driver.drive(v, loc, drift);
  const active = eventTick >= 0 || trigger(e, loc, v, u.brake);
  const age = eventTick < 0 ? 0 : v.tick - eventTick;
  switch (e.kind) {
    case 'brake':
      u.throttle = active ? 0 : 1;
      u.brake = active ? 1 : 0;
      break;
    case 'late':
      if (active && age < 30) {
        u.throttle = 0;
        u.brake = 0;
      }
      break;
    case 'exit':
      if (d >= -6) {
        u.throttle = active ? 1 : 0;
        u.brake = 0;
      }
      break;
    case 'step':
      if (active && age < 12) u.steer = 0.18 * (e.direction ?? 1);
      break;
    case 'kerb': {
      const target = 11.5;
      u.throttle = clamp((target - v.speedMs) * 0.52 + 0.11, 0, 1);
      u.brake = clamp((v.speedMs - target) * 0.56, 0, 1);
      break;
    }
  }
  return active;
}
