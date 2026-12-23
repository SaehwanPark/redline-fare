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
  ) {
    this.wheel = new TrackPosition(track, 0);
    this.gates = [0];
    for (const index of track.gates) {
      const d = track.points[index]!.s - from;
      if (d > 0 && d < length) this.gates.push(d);
    }
    this.gates.push(length);
  }
  reset(s: number) {
    this.previous = s;
    this.distance = gap(this.from, s, this.track.length);
    this.backwards = this.air = this.gate = 0;
    this.start = this.finish = -1;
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
    this.advance(tick, p.s, inside, p.height);
  }
  advance(tick: number, s: number, inside: boolean, height: number) {
    if (this.fault || this.finish >= 0) return;
    const ds = gap(this.previous, s, this.track.length);
    this.previous = s;
    this.inside = inside && height > 0.25 && height < 3;
    this.backwards = Math.max(0, this.backwards - ds);
    if (!Number.isFinite(ds + height) || Math.abs(ds) >= 2.5 || height <= 0.25 || height >= 3) {
      this.fault = 'shortcut';
      return;
    }
    if (this.backwards > 3) {
      this.fault = 'reverse';
      return;
    }
    const before = this.distance;
    this.distance += ds;
    const gate = this.gates[this.gate]!;
    if (ds <= 0 || before >= gate || this.distance < gate) return;
    if (!this.inside) {
      this.fault = 'shortcut';
      return;
    }
    const crossing = tick - (this.distance - gate) / ds;
    if (this.gate === 0) this.start = crossing;
    if (++this.gate === this.gates.length) this.finish = crossing;
  }
}
