import type { VehicleSnapshot } from '../types';
import type { CourseId } from './setup';
import type { Disqualification } from './battle';

export const standardLaps: Record<CourseId, number> = { gp: 3, north: 1, south: 2 };
export const lapLimit = 5;
export function validLaps(n: number, limit = lapLimit) {
  return Number.isInteger(n) && n >= 1 && n <= limit;
}
export interface RacePosition {
  readonly distance: number;
  readonly completed: number;
  readonly gate: number;
  readonly finish: number;
  readonly fault: Disqualification | null;
}

// The finish timestamp is measured from green, including the grid run-up.
// Drivers with the same interpolated time share a place, e.g. 1, 1, 3, 4.
function compare(a: RacePosition, b: RacePosition) {
  if (a.fault || b.fault) return Number(!!a.fault) - Number(!!b.fault);
  if (a.finish >= 0 && b.finish >= 0) return a.finish - b.finish;
  if (a.finish >= 0 || b.finish >= 0) return a.finish >= 0 ? -1 : 1;
  return b.gate - a.gate || b.distance - a.distance;
}
export class RaceBoard {
  readonly order: Uint8Array;
  readonly rank: Uint8Array;
  pending = 0;
  constructor(
    readonly cars: readonly RacePosition[],
    readonly laps: number,
  ) {
    if (!validLaps(laps)) throw RangeError('Invalid lap count');
    this.order = new Uint8Array(cars.length);
    this.rank = new Uint8Array(cars.length);
    this.update();
  }
  update() {
    const { order, rank, cars } = this;
    this.pending = 0;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i]!;
      if (!car.fault && car.finish < 0) this.pending++;
      let j = i;
      while (j > 0 && compare(car, cars[order[j - 1]!]!) < 0) {
        order[j] = order[j - 1]!;
        j--;
      }
      order[j] = i;
    }
    for (let i = 0; i < cars.length; i++) {
      const slot = order[i]!,
        c = cars[slot]!;
      const previous = order[i - 1];
      rank[slot] = c.fault
        ? 0
        : previous !== undefined && c.finish >= 0 && c.finish === cars[previous]!.finish
          ? rank[previous]!
          : i + 1;
    }
  }
  get nextFinisher() {
    for (let i = 0; i < this.order.length; i++) {
      const slot = this.order[i]!;
      const car = this.cars[slot]!;
      if (car.finish < 0 && !car.fault) return slot;
    }
    return 0;
  }
  gap(side: -1 | 1) {
    const slot = this.order.indexOf(0);
    const neighbour = this.order[slot + side];
    if (neighbour === undefined || this.cars[neighbour]!.fault) return null;
    return Math.abs(this.cars[0]!.distance - this.cars[neighbour]!.distance);
  }
}

export type Alongside = 'left' | 'right' | 'both' | null;
interface NearbyCar {
  readonly spec: { halfLengthM: number; halfWidthM: number };
  readonly state: Pick<VehicleSnapshot, 'position' | 'rotation'>;
  readonly withdrawn?: boolean;
}
// A visual race-radio cue in the driver's local frame. Ignore a car on
// another deck, in an adjacent bend or already removed from the field.
export function alongside(cars: readonly NearbyCar[]): Alongside {
  const me = cars[0]!,
    { position: p, rotation: q } = me.state;
  const rx = 1 - 2 * (q.y * q.y + q.z * q.z),
    rz = 2 * (q.x * q.z - q.y * q.w);
  let left = false,
    right = false;
  for (let i = 1; i < cars.length; i++) {
    const c = cars[i]!,
      b = c.state.position;
    if (c.withdrawn || Math.abs(b.y - p.y) > 2) continue;
    const x = b.x - p.x,
      z = b.z - p.z;
    const side = x * rx + z * rz;
    if (
      Math.abs(x * rz - z * rx) > me.spec.halfLengthM + c.spec.halfLengthM ||
      Math.abs(side) > me.spec.halfWidthM + c.spec.halfWidthM + 1.8
    )
      continue;
    if (side < 0) left = true;
    else right = true;
  }
  return left ? (right ? 'both' : 'left') : right ? 'right' : null;
}
