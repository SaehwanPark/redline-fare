import type { Track, TrackPosition } from './track';

export function forwardRange(speed: number) {
  return 150 + Math.min(250, Math.max(0, (speed - 10) * 6.25));
}
// HUD coordinates in a 210 × 148 drawing. One scratch window per mounted
// map. Each stored vertex lies on the selected route in station order.
export class CourseWindow {
  // parseTrack requires >= 0.5 m spacing. At most 400 m ahead + 120 m behind.
  readonly distances = new Float64Array(1100);
  readonly x = new Float32Array(1100);
  readonly y = new Float32Array(1100);
  count = 0;
  split = 0;
  here = 0;
  ahead = 0;
  from = 0;
  to = 0;
  start = 0;
  finish = 0;
  rx = 1;
  rz = 0;
  private ox = 0;
  private oz = 0;
  private scale = 1;
  private cx = 105;
  private cy = 102;
  px = 0;
  py = 0;

  constructor(readonly track: Track) {}

  private floor(s: number) {
    const p = this.track.points;
    let lo = 0,
      hi = p.length;
    while (lo + 1 < hi) {
      const m = (lo + hi) >>> 1;
      if (p[m]!.s <= s) lo = m;
      else hi = m;
    }
    return lo;
  }

  // Interpolate the authoritative course distance, never the closest road
  // in plan view. Adjacent hairpins can be vertically separated by metres.
  private sample(s: number, origin = false) {
    const { points: p, length, closed } = this.track;
    const lap = closed ? Math.floor(s / length) : 0,
      local = s - lap * length;
    const i = this.floor(local),
      a = p[i]!,
      b = p[i + 1] ?? (closed ? p[0]! : a);
    const f = a === b ? 0 : (local - a.s) / ((i + 1 === p.length ? length : b.s) - a.s);
    const x = a.x + f * (b.x - a.x),
      z = a.z + f * (b.z - a.z);
    if (origin) {
      this.ox = x;
      this.oz = z;
      const rx = a.rx + f * (b.rx - a.rx),
        rz = a.rz + f * (b.rz - a.rz),
        len = Math.hypot(rx, rz) || 1;
      this.rx = rx / len;
      this.rz = rz / len;
    }
    this.project(x, z);
    return i + lap * p.length;
  }

  project(x: number, z: number) {
    const dx = x - this.ox,
      dz = z - this.oz;
    this.px = this.cx + (this.rx * dx + this.rz * dz) * this.scale;
    this.py = this.cy + (this.rx * dz - this.rz * dx) * this.scale;
  }
  // Keep signed distances in one continuous interval around the driver.
  // A gate behind the line is near a car in the final metres of a lap.
  nearest(s: number) {
    const { length, closed } = this.track;
    return closed ? s - length * Math.round((s - this.here) / length) : s;
  }
  at(s: number) {
    s = this.nearest(s);
    if (s < this.from || s > this.to) return false;
    this.sample(s);
    return true;
  }
  private append(s: number) {
    this.x[this.count] = this.px;
    this.y[this.count] = this.py;
    this.distances[this.count++] = s;
  }
  private path(from: number, to: number) {
    const p = this.track.points;
    let i = this.sample(from) + 1;
    if (this.count === 0) this.append(from);
    while (this.track.closed || i < p.length) {
      const lap = Math.floor(i / p.length),
        point = p[i - lap * p.length]!;
      const s = lap * this.track.length + point.s;
      if (s >= to) break;
      this.project(point.x, point.z);
      this.append(s);
      i++;
    }
    if (to > from) {
      this.sample(to);
      this.append(to);
    }
  }
  update(loc: Readonly<TrackPosition>, speed: number, start: number, finish: number) {
    const { points, closed } = this.track;
    const s = (this.here = closed
      ? loc.s
      : Math.max(points[0]!.s, Math.min(loc.s, points[points.length - 1]!.s)));
    this.ahead = forwardRange(speed);
    this.from = s - this.ahead * 0.3;
    this.to = s + this.ahead;
    if (!closed) {
      this.from = Math.max(points[0]!.s, this.from);
      this.to = Math.min(points[points.length - 1]!.s, this.to);
    }
    this.start = start;
    this.finish = finish;
    this.cx = this.cy = this.count = 0;
    this.scale = 1;
    this.sample(s, true);
    this.path(this.from, s);
    this.split = this.count - 1;
    this.path(s, this.to);
    let left = 0,
      right = 0,
      top = 0,
      bottom = 0;
    for (let i = 0; i < this.count; i++) {
      left = Math.min(left, this.x[i]!);
      right = Math.max(right, this.x[i]!);
      top = Math.min(top, this.y[i]!);
      bottom = Math.max(bottom, this.y[i]!);
    }
    // Fit the whole distance window, even when multiple bends fold into
    // a small area. Cap magnification as the remaining road runs out.
    this.scale = Math.min(264 / this.ahead, 180 / (right - left || 1), 118 / (bottom - top || 1));
    this.cx = Math.max(15 - left * this.scale, Math.min(105, 195 - right * this.scale));
    this.cy = Math.max(15 - top * this.scale, Math.min(102, 133 - bottom * this.scale));
    for (let i = 0; i < this.count; i++) {
      this.x[i] = this.cx + this.x[i]! * this.scale;
      this.y[i] = this.cy + this.y[i]! * this.scale;
    }
    this.at(s);
  }
}
