import type { Track, TrackPosition } from './track';

// This coach only reads the track. No suggested speed or line feeds the car.
export class CornerGuide {
  readonly limits: Float32Array;
  private readonly signed: Float32Array;
  private readonly corners: Uint16Array;
  direction = 0;
  targetKmh = 0;
  distance = 0;
  brake = false;
  constructor(
    readonly track: Track,
    public enabled: boolean,
  ) {
    const { points: p, length } = track,
      n = p.length;
    const signed = (this.signed = new Float32Array(n));
    const limits = (this.limits = new Float32Array(n));
    const apex = new Uint16Array(n);
    // Measure direction change over ~20 metres to avoid a succession of tiny bends.
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 3) % n]!,
        b = p[(i + 3) % n]!,
        station = p[i]!;
      const turn = Math.atan2(a.rx * b.rz - a.rz * b.rx, a.rx * b.rx + a.rz * b.rz);
      const curvature = turn / ((b.s - a.s + length) % length);
      const support = 5.5 - 8 * Math.sign(turn) * station.bank;
      signed[i] = curvature;
      limits[i] = Math.min(80, Math.sqrt(support / Math.max(0.0001, Math.abs(curvature))));
      apex[i] = i;
    }
    // Propagate each corner's braking distance up the preceding grade.
    for (let i = 2 * n - 1; i >= 0; i--) {
      const j = i % n,
        next = (j + 1) % n;
      const d = (p[next]!.s || length) - p[j]!.s;
      const before = Math.sqrt(limits[next]! ** 2 + 2 * d * (4.8 + 9.81 * p[j]!.grade));
      if (before < limits[j]!) {
        limits[j] = before;
        apex[j] = apex[next]!;
      }
    }
    const choices: number[] = [];
    for (let i = 0; i < n; i++) {
      if (apex[i] !== i || limits[i]! > 43) continue;
      let local = true;
      for (let j = -10; j <= 10; j++)
        if (limits[(i + n + j) % n]! < limits[i]!) {
          local = false;
          break;
        }
      if (!local) continue;
      const last = choices.at(-1);
      if (last !== undefined && i - last < 26 && signed[last]! * signed[i]! > 0) {
        if (limits[i]! < limits[last]!) choices[choices.length - 1] = i;
      } else choices.push(i);
    }
    this.corners = new Uint16Array(choices);
  }
  update(loc: Readonly<TrackPosition>, speed: number) {
    this.direction = 0;
    if (!this.enabled || !this.corners.length) return;
    const { points, length } = this.track;
    let i = 0;
    while (i < this.corners.length && points[this.corners[i]!]!.s < loc.s) i++;
    const k = this.corners[i % this.corners.length]!;
    const d = (points[k]!.s - loc.s + length) % length;
    if (d > Math.max(145, Math.min(485, speed * 8.8))) return;
    this.direction = Math.sign(this.signed[k]!);
    this.targetKmh = Math.max(20, Math.round((this.limits[k]! * 3.6) / 5) * 5);
    this.distance = Math.ceil(d / 5) * 5;
    const preview = (loc.index + Math.ceil((speed * 0.6) / 3.2)) % points.length;
    this.brake = speed > this.limits[preview]! + 0.8 || speed > this.limits[loc.index]! + 0.8;
  }
}
