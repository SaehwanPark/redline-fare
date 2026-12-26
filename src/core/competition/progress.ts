import type { CleanRun } from '../../shared/circuit/clean-run';
import type { ImpactSample } from '../../shared/types';
import type { Disqualification } from '../../shared/circuit/battle';
import { TrackPosition, type Track } from '../../shared/circuit/track';
import type { RunningCar } from './driver';
import { gap } from './driver';

// One progress counter per entrant. Accept only sequential, forward crossings
// on the local deck. Do not credit a start-line oscillation as another lap.
export class GateProgress {
  private readonly wheel: TrackPosition;
  private previous = 0;
  private backwards = 0;
  private air = 0;
  private readonly gates: number[];
  private readonly perLap: number;
  completed = 0;
  lastLine = -1;
  distance = 0;
  gate = 0;
  inside = true;
  fault: Disqualification | null = null;
  start = -1;
  finish = -1;
  constructor(
    readonly track: Track,
    readonly from: number,
    readonly length: number,
    readonly laps = 1,
    readonly clean?: CleanRun,
  ) {
    this.wheel = new TrackPosition(track, 0);
    this.gates = [0];
    for (const index of track.gates) {
      const d = track.points[index]!.s - from;
      if (d > 0 && d < length) this.gates.push(d);
    }
    this.perLap = this.gates.length;
    for (let lap = 1; lap < laps; lap++) {
      for (let j = 0; j < this.perLap; j++) this.gates.push(lap * length + this.gates[j]!);
    }
    this.gates.push(length * laps);
  }
  reset(s: number) {
    this.clean?.stop('reset');
    this.previous = s;
    this.distance = this.track.closed ? gap(this.from, s, this.track.length) : s - this.from;
    this.backwards = this.air = this.gate = 0;
    this.completed = 0;
    this.start = this.finish = this.lastLine = -1;
    this.fault = null;
    this.inside = true;
  }
  tick(tick: number, car: RunningCar) {
    const { state: v, loc: p } = car;
    this.air = v.groundedWheels ? 0 : this.air + 1;
    let inside = !v.groundedWheels && this.air < 72 && Math.abs(p.lateral) <= p.width;
    for (let i = 0; !inside && i < 4; i++) {
      const w = v.wheels[i]!;
      if (!w.grounded) continue;
      const q = this.wheel.update(w.worldPos, p.index);
      inside = Math.abs(q.lateral) <= q.width && Math.abs(q.height) < 1;
    }
    this.advance(tick, p.s, inside, p.height, v.impact);
  }
  advance(
    tick: number,
    s: number,
    inside: boolean,
    height: number,
    impacts?: Readonly<ImpactSample>,
  ) {
    if (this.fault || this.finish >= 0) return;
    const ds = this.track.closed ? gap(this.previous, s, this.track.length) : s - this.previous;
    this.previous = s;
    this.inside = inside && height > 0.25 && height < 3;

    this.clean?.sample(tick, this.inside, impacts);
    this.backwards = Math.max(0, this.backwards - ds);
    if (!Number.isFinite(ds + height) || Math.abs(ds) >= 2.5 || height <= 0.25 || height >= 3) {
      this.clean?.stop('shortcut', tick);
      this.fault = 'shortcut';
      return;
    }
    if (this.backwards > 3) {
      this.clean?.stop('reverse', tick);
      this.fault = 'reverse';
      return;
    }
    const before = this.distance;
    // Sum only to choose the lap. Take the station directly so an exact
    // zero at the line cannot drift a few ulps short of the next gate.
    const local = s - this.from;
    const turn = this.track.closed ? Math.round((before + ds - local) / this.track.length) : 0;
    this.distance = turn * this.track.length + local;
    const gate = this.gates[this.gate]!;
    if (ds <= 0 || before >= gate || this.distance < gate) return;
    // Intermediate gates follow continuous progress through the runoff.
    // Start, lap and finish lines still require a wheel on the course.
    if (!this.inside && (this.gate % this.perLap === 0 || this.gate === this.gates.length - 1)) {
      this.clean?.stop('shortcut', tick);
      this.fault = 'shortcut';
      return;
    }
    const crossing = tick - (this.distance - gate) / ds;
    if (this.gate % this.perLap === 0) {
      this.lastLine = crossing;
      if (this.gate === 0) {
        this.start = crossing;
        this.clean?.begin(crossing);
        this.clean?.sample(tick, this.inside, impacts);
      } else {
        this.completed++;
        this.clean?.finish(tick, crossing);
        if (this.completed < this.laps) this.clean?.begin(crossing);
      }
    }
    if (++this.gate === this.gates.length) this.finish = crossing;
  }
}
