import { FIXED_DT } from '../types';
import type { CourseId } from './setup';
import type { Track } from './track';
import type { Fault } from './timing';

export interface Section {
  name: string;
  from: number;
  to: number;
}

// End each drill after the exit curve so stronger acceleration or a wider
// line out of a linked turn is reflected in the timing and final speed.
const turns: Record<CourseId, Section[]> = {
  gp: [
    { name: 'Arena', from: 445, to: 1305 },
    { name: 'Goodyear', from: 2160, to: 2630 },
    { name: 'Schumacher S', from: 2670, to: 3140 },
    { name: 'Schikane', from: 4310, to: 4700 },
  ],
  north: [
    { name: 'Karussell', from: 11825, to: 12295 },
    { name: 'Flugplatz', from: 2070, to: 2640 },
    { name: 'Fuchsröhre', from: 4050, to: 4850 },
    { name: 'Adenauer Forst', from: 4840, to: 5400 },
    { name: 'Pflanzgarten', from: 14740, to: 15590 },
    { name: 'Döttinger Höhe', from: 17820, to: 20240 },
  ],
  south: [
    { name: 'Müllenbach', from: 3740, to: 4175 },
    { name: 'Bränkekopf', from: 820, to: 1810 },
    { name: 'Bocksberg', from: 3370, to: 3760 },
    { name: 'Scharfer Kopf', from: 5390, to: 6065 },
    { name: 'Nordkehre', from: 7040, to: 7585 },
  ],
};

export function validSection(id: CourseId, n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < turns[id].length + 3;
}

export function sections(id: CourseId, map: { length: number; sectors: number[] }) {
  const a = map.sectors[0]!,
    b = map.sectors[1]!;
  return [
    ...turns[id],
    { name: 'S1', from: 0, to: a },
    { name: 'S2', from: a, to: b },
    { name: 'S3', from: b, to: map.length },
  ];
}

// Keep time and speed at the actual gate, including a gate crossed between two physics ticks.
export class PracticeTimer {
  readonly start: number;
  private previous: number;
  private startTick = -1;
  private speed = 0;
  distance: number;
  elapsed = 0;
  entry = 0;
  minimum = Infinity;
  exit = 0;
  fault: Fault | null = null;
  done = false;
  constructor(
    readonly track: Track,
    readonly section: Section,
  ) {
    const target = track.closed
      ? (section.from + track.length - 180) % track.length
      : section.from - 180;
    let start = track.points.length - 1;
    while (start > 0 && track.points[start]!.s > target) start--;
    this.start = track.closed ? start : Math.max(10, start);
    this.previous = track.points[this.start]!.s;
    this.distance = track.closed
      ? -((section.from - this.previous + track.length) % track.length)
      : this.previous - section.from;
  }
  get started() {
    return this.startTick >= 0;
  }
  get length() {
    return this.section.to - this.section.from;
  }
  get remaining() {
    return this.started ? this.length - this.distance : -this.distance;
  }
  advance(tick: number, s: number, speed: number, fault: Fault | null) {
    if (this.done) return;
    const d = s - this.previous;
    const ds = this.track.closed ? d - Math.round(d / this.track.length) * this.track.length : d;
    this.previous = s;
    this.distance += ds;
    this.fault ??= fault;
    if (!this.started && this.distance >= 0 && ds > 0) {
      const f = this.distance / ds;
      this.startTick = tick - f;
      this.entry = this.minimum = speed + (this.speed - speed) * f;
    }
    if (this.started) {
      const finished = this.distance >= this.length && ds > 0;
      const f = finished ? (this.distance - this.length) / ds : 0;
      this.exit = speed + (this.speed - speed) * f;
      this.elapsed = (tick - f - this.startTick) * FIXED_DT;
      this.minimum = Math.min(this.minimum, this.exit);
      this.done = finished;
    }
    this.speed = speed;
  }
}
