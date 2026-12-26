import type { CleanRun } from './clean-run';
import { FIXED_DT, type VehicleSnapshot, type ImpactSample } from '../types';
import { TrackPosition, type Track } from './track';

export const PHYSICS_VERSION = 3;
export type Fault = 'outside' | 'reverse' | 'shortcut' | 'recovery' | 'height';
export interface Lap {
  time: number;
  splits: number[];
  trace: number[];
}
export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '–:––.–––';
  const ms = Math.round(seconds * 1000);
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  );
}
export function traceSize(track: Track) {
  return Math.ceil(track.length / 10) + 1;
}
export function timeAt(lap: Lap, s: number, length: number) {
  const i = Math.min(lap.trace.length - 2, Math.floor(s / 10));
  const t = (s - i * 10) / Math.min(10, length - i * 10);
  return lap.trace[i]! * (1 - t) + lap.trace[i + 1]! * t;
}
export class LapClock {
  readonly loc: TrackPosition;
  private readonly wheel: TrackPosition;
  private start = -1;
  private previous: number;
  private reverse = 0;
  private gate = 1;
  private sample = 1;
  private air = 0;
  private readonly trace: Float64Array;
  private readonly splits = [0, 0, 0];
  readonly lastSplits = [0, 0, 0];
  fault: Fault | null = null;
  lastFault: Fault | null = null;
  elapsed = 0;
  sector = 0;
  lap = 0;
  valid = 0;
  last = 0;
  lastTick = -Infinity;
  personal = false;
  best: Lap | null = null;
  constructor(
    readonly track: Track,
    index: number,
    readonly save?: (lap: Lap) => void,
    readonly clean?: CleanRun,
  ) {
    this.loc = new TrackPosition(track, index);
    this.wheel = new TrackPosition(track, index);
    this.previous = this.loc.s = track.points[index]!.s;
    this.trace = new Float64Array(traceSize(track));
  }
  get finished() {
    return !this.track.closed && this.lastTick !== -Infinity;
  }
  get delta() {
    return this.best && this.lap && !this.fault && !this.finished
      ? this.elapsed - timeAt(this.best, this.loc.s, this.track.length)
      : null;
  }
  get split() {
    return this.splits[this.sector - 1] ?? 0;
  }
  sectorTime(i: number) {
    if (this.fault || i < 0 || i >= this.sector) return null;
    return this.splits[i]! - (this.splits[i - 1] ?? 0);
  }
  sectorDelta(i: number) {
    const actual = this.sectorTime(i);
    return actual === null || !this.best ? null : actual - this.best.splits[i]!;
  }
  recover(index: number) {
    this.clean?.stop('recovery');
    this.loc.index = index;
    this.previous = this.loc.s = this.track.points[index]!.s;
    this.fault = 'recovery';
    this.reverse = 0;
    this.air = 0;
  }
  tick(v: Readonly<VehicleSnapshot>) {
    const p = this.loc.update(v.position);
    let inside = false;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!;
      if (!w.grounded) continue;
      const q = this.wheel.update(w.worldPos, p.index);
      if (Math.abs(q.lateral) <= q.width && Math.abs(q.height) < 1) {
        inside = true;
        break;
      }
    }
    this.air = v.groundedWheels ? 0 : this.air + 1;
    this.advance(
      v.tick,
      p.s,
      inside || (!v.groundedWheels && this.air < 72 && Math.abs(p.lateral) <= p.width),
      p.height,
      v.impact,
    );
  }
  // Open routes pass zero on entry and length on exit without a seam.
  advance(
    tick: number,
    s: number,
    inside: boolean,
    height: number,
    impacts?: Readonly<ImpactSample>,
  ) {
    if (this.finished) return;
    const { length, points, gates, sectors, closed } = this.track;
    if (closed && s === length) s = 0;
    const from = this.previous;
    this.previous = s;
    const ds = closed ? s - from - Math.round((s - from) / length) * length : s - from;
    const atHeight = height > 0.25 && height < 3;
    const continuous = Math.abs(ds) < 2.5;
    const clean = this.clean;
    clean?.sample(tick, inside, impacts);
    this.reverse = Math.max(0, this.reverse - ds);
    if (!continuous || !atHeight) clean?.reject(tick, 'shortcut');
    const reversing = this.reverse > 3 || (ds < 0 && s > from);
    if (reversing) clean?.reject(tick, 'reverse');
    if (!continuous) this.fault ??= 'shortcut';
    if (!atHeight) this.fault ??= 'height';
    if (!inside) this.fault ??= 'outside';
    if (reversing) this.fault ??= 'reverse';
    if (this.start >= 0) this.elapsed = (tick - this.start) * FIXED_DT;
    if (ds <= 0 || !continuous) return;
    const end = closed ? from + ds : s;
    if (this.lap) {
      const g = gates[this.gate];
      if (g !== undefined) {
        const d = points[g]!.s;
        // A short excursion already invalidates the personal best. Keep
        // counting sequential crossings for the independent clean run.
        if (from < d && end >= d && atHeight) this.gate++;
        else if (from >= d) {
          this.fault ??= 'shortcut';
          clean?.reject(tick, 'shortcut');
        }
      }
      const sector = sectors[this.sector];
      if (sector !== undefined) {
        const d = points[sector]!.s;
        if (from < d && end >= d)
          this.splits[this.sector++] = this.elapsed - ((end - d) / ds) * FIXED_DT;
      }
      if (this.sample * 10 <= end && this.sample < this.trace.length - 1) {
        this.trace[this.sample] = this.elapsed - ((end - this.sample * 10) / ds) * FIXED_DT;
        this.sample++;
      }
    }
    const line = this.lap && !closed ? length : 0;
    // Missing a line off course must not turn two laps into one clean lap.
    if (closed && s < from && (!atHeight || !inside)) clean?.stop('shortcut', tick);
    if (closed ? s >= from || !atHeight || !inside : from >= line || s < line) return;
    const crossing = tick - (s - line) / ds;
    if (this.lap) {
      if (
        this.gate !== gates.length ||
        this.sector !== 2 ||
        this.sample !== this.trace.length - 1
      ) {
        this.fault ??= 'shortcut';
        clean?.reject(tick, 'shortcut');
      }
      if (!inside || !atHeight) clean?.reject(tick, 'shortcut');
      clean?.finish(tick, crossing);
      this.last = (crossing - this.start) * FIXED_DT;
      this.lastFault = this.fault;
      this.lastTick = tick;
      this.splits[2] = this.last;
      for (let i = 0; i < 3; i++) this.lastSplits[i] = this.splits[i]! - (this.splits[i - 1] ?? 0);
      this.personal = false;
      if (!this.fault) {
        this.valid++;
        if (!this.best || this.last < this.best.time) {
          this.personal = true;
          this.trace[this.sample] = this.last;
          this.best = {
            time: this.last,
            splits: [...this.lastSplits],
            trace: Array.from(this.trace),
          };
          this.save?.(this.best);
        }
      }
    }
    if (clean && (!this.lap || closed)) {
      clean.begin(crossing);
      if (!this.lap) clean.sample(tick, inside, impacts);
      if (!inside || !atHeight) clean.reject(tick, 'shortcut');
    }
    this.lap++;
    this.start = crossing;
    this.elapsed = (tick - crossing) * FIXED_DT;
    this.gate = 1;
    this.sector = 0;
    this.sample = 1;
    this.reverse = 0;
    if (closed) this.fault = null;
  }
}
