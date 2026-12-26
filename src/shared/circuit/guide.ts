import type { Track, TrackPosition } from './track';

export interface GuideOptions {
  guide: boolean;
  guideDetail: boolean;
}
export type GuideMode = 'off' | 'compact' | 'detail';
export function guideMode(s: GuideOptions): GuideMode {
  return !s.guide ? 'off' : s.guideDetail ? 'detail' : 'compact';
}
export function chooseGuide(s: GuideOptions, mode: GuideMode): GuideOptions {
  return {
    guide: mode !== 'off',
    guideDetail: mode === 'detail' || (mode === 'off' && s.guideDetail),
  };
}
function severity(curve: number) {
  const k = Math.abs(curve);
  // Heading change per metre. These shape labels never affect the pace plan.
  return k >= 1 / 30 ? 3 : k >= 1 / 75 ? 2 : k >= 1 / 165 ? 1 : 0;
}

export const guidePaces = ['safe', 'sport', 'limit'] as const;
export type GuidePace = (typeof guidePaces)[number];
export interface GuideProfile {
  // Alternating actual speed (m/s) and measured acceleration (m/s²).
  lateral: readonly number[];
  braking: readonly number[];
  launch: number;
}

const margins = {
  safe: { turn: 0.48, stop: 0.46, reaction: 0.8 },
  sport: { turn: 0.64, stop: 0.6, reaction: 0.56 },
  limit: { turn: 0.8, stop: 0.74, reaction: 0.36 },
};

// Never extrapolate extra grip above the last rolling test.
export function acceleration(curve: readonly number[], speed: number) {
  if (speed <= curve[0]!) return curve[1]!;
  for (let i = 2; i < curve.length; i += 2) {
    if (speed > curve[i]!) continue;
    const t = (speed - curve[i - 2]!) / (curve[i]! - curve[i - 2]!);
    return curve[i - 1]! + t * (curve[i + 1]! - curve[i - 1]!);
  }
  return curve[curve.length - 1]!;
}

export function guidePlan(track: Track, profile: GuideProfile, pace: GuidePace) {
  const { points: p, length, closed } = track,
    n = p.length;
  const signed = new Float32Array(n);
  const limits = new Float32Array(n);
  const unload = new Float32Array(n);
  const { turn, stop } = margins[pace];
  // Change of heading over about 20 m. A rising outside bank helps, a
  // crest removes normal load. No bonus for compressions or for a dip.
  for (let i = 0; i < n; i++) {
    const a = p[closed ? (i + n - 3) % n : Math.max(0, i - 3)]!,
      b = p[closed ? (i + 3) % n : Math.min(n - 1, i + 3)]!,
      station = p[i]!;
    const span = closed ? (b.s - a.s + length) % length : b.s - a.s;
    const k = Math.atan2(a.rx * b.rz - a.rz * b.rx, a.rx * b.rx + a.rz * b.rz) / span;
    signed[i] = k;
    const bank = -9.81 * Math.sign(k) * station.bank;
    const crest = Math.max(0, (a.grade - b.grade) / span);
    unload[i] = crest;
    const loadLoss = (crest * profile.lateral[1]!) / 9.81;
    let low = 0,
      high = 120;
    for (let step = 0; step < 14; step++) {
      const v = (low + high) / 2;
      const support = (acceleration(profile.lateral, v) - loadLoss * v * v) * turn + bank;
      if (v * v * Math.abs(k) <= support) low = v;
      else high = v;
    }
    limits[i] = low;
  }
  // Leave room to reverse the lateral load in a quick change of direction.
  // The closer and stronger the opposing bend, the larger the reserve.
  for (let i = 0; i < n; i++) {
    const k = signed[i]!,
      v = limits[i]!;
    if (Math.abs(k) < 0.0008) continue;
    const reach = Math.min(65, v * 1.4);
    let reversal = 0;
    for (let direction = -1; direction <= 1; direction += 2) {
      let j = (i + n + direction) % n;
      while (j !== i && (closed || (j - i) * direction > 0)) {
        const distance = closed
          ? ((p[j]!.s - p[i]!.s) * direction + length) % length
          : Math.abs(p[j]!.s - p[i]!.s);
        if (distance >= reach) break;
        if (signed[j]! * k < 0)
          reversal = Math.max(reversal, Math.abs(signed[j]!) * (1 - distance / reach));
        j = (j + n + direction) % n;
      }
    }
    const demand = (reversal * v * v) / acceleration(profile.lateral, v);
    limits[i] = v * (1 - Math.min(0.15, 0.46 * demand));
  }
  // Two passes let a linked corner set the exit speed even across the
  // timing line. Straight-line braking already includes aerodynamic drag.
  for (let i = closed ? 2 * n - 1 : n - 2; i >= 0; i--) {
    const j = i % n,
      next = (j + 1) % n;
    const d = (closed ? p[next]!.s || length : p[next]!.s) - p[j]!.s;
    const v = limits[next]!;
    const used = (Math.abs(signed[next]!) * v * v) / acceleration(profile.lateral, v);
    const reserve = Math.sqrt(Math.max(0.1, 1 - used * used));
    const support = Math.max(0.35, 1 - (unload[j]! * v * v) / 9.81);
    const brake = acceleration(profile.braking, v) * stop * reserve * support + 9.81 * p[j]!.grade;
    limits[j] = Math.min(limits[j]!, Math.sqrt(v * v + 2 * d * Math.max(0.5, brake)));
  }
  // Blend back into acceleration while unwinding the steering. A sudden
  // fall in curvature cannot turn into an instant jump to straight-line speed.
  const exit = limits.slice();
  for (let i = 0; i < n; i++) {
    const v = limits[i]!;
    if (v > 90 || Math.abs(signed[i]!) < 0.0012) continue;

    for (let j = (i + 1) % n; j !== i && (closed || j > i); j = (j + 1) % n) {
      const d = closed ? (p[j]!.s - p[i]!.s + length) % length : p[j]!.s - p[i]!.s;
      if (d > 50) break;
      const coast = Math.max(0, (d - 12) / 38);
      const launch = closed ? profile.launch : Math.max(0.25, profile.launch - 9.81 * p[i]!.grade);
      const unwind = Math.sqrt(v * v + 2 * launch * d) + 120 * coast * coast;
      exit[j] = Math.min(exit[j]!, unwind);
    }
  }
  return { signed, limits: exit };
}

function corners(track: Track, signed: Float32Array, limits: Float32Array) {
  const choices: number[] = [];
  const n = signed.length;
  for (let i = 0; i < n; i++) {
    if (!track.closed && track.points[i]!.s >= track.length) continue;
    if (Math.abs(signed[i]!) < 0.0012 || limits[i]! > 90) continue;
    // A small change in heading on the braking slope isn't a second turn.
    // Use a local speed minimum, and keep opposite turns of a chicane.
    let peak = true;
    for (let j = -7; j <= 7; j++) {
      if (!track.closed && (i + j < 0 || i + j >= n)) continue;
      const other = (i + n + j) % n;
      if (limits[other]! < limits[i]!) {
        peak = false;
        break;
      }
    }
    if (!peak) continue;
    const last = choices.at(-1);
    if (last !== undefined && i - last < 21 && signed[last]! * signed[i]! > 0) {
      if (limits[i]! < limits[last]!) choices[choices.length - 1] = i;
    } else choices.push(i);
  }
  return new Uint16Array(choices);
}

// Read-only advice. Neither speed targets nor the guide state feed the car.
export class CornerGuide {
  readonly limits: Float32Array;
  private readonly signed: Float32Array;
  private readonly corners: Uint16Array;
  private readonly reaction: number;
  private readonly extra: number;
  private lastCorner = -1;
  direction = 0;
  severity = 0;
  nextDirection = 0;
  nextSeverity = 0;
  nextDistance = 0;
  targetKmh = 0;
  distance = 0;
  brake = false;
  constructor(
    readonly track: Track,
    public enabled: boolean,
    profile: GuideProfile,
    readonly pace: GuidePace,
    private readonly finished?: () => boolean,
  ) {
    const { limits, signed } = guidePlan(track, profile, pace);
    this.limits = limits;
    this.signed = signed;
    this.corners = corners(track, signed, limits);
    this.reaction = margins[pace].reaction;
    this.extra = (profile.launch * this.reaction * this.reaction) / 2;
  }

  get visible() {
    return this.enabled && !this.finished?.();
  }

  update(loc: Readonly<TrackPosition>, speed: number) {
    this.severity = this.nextSeverity = this.nextDirection = this.nextDistance = 0;
    this.direction = this.distance = this.targetKmh = 0;
    const braking = this.brake;
    this.brake = false;
    if (!this.visible || !this.corners.length) return;
    const { points, length, closed } = this.track;
    let i = 0;
    while (i < this.corners.length && points[this.corners[i]!]!.s < loc.s) i++;
    if (!closed && (i === this.corners.length || loc.s >= length)) return;
    const k = this.corners[i % this.corners.length]!;
    const d = closed ? (points[k]!.s - loc.s + length) % length : points[k]!.s - loc.s;
    const reaction = speed * this.reaction + this.extra;
    let limit = this.limits[loc.index]!;
    // Use real station spacing and retain a short apex inside the window.
    let j = (loc.index + 1) % points.length;
    while (
      j !== loc.index &&
      (closed
        ? (points[j]!.s - loc.s + length) % length <= reaction
        : j > loc.index && points[j]!.s - loc.s <= reaction)
    ) {
      limit = Math.min(limit, this.limits[j]!);
      j = (j + 1) % points.length;
    }
    const target = this.limits[k]!;
    // Avoid carrying the previous turn's warning across its apex into an
    // accelerating exit. Hold a small dead band only for the same corner.
    const approach = limit < this.limits[loc.index]! || d <= reaction;
    const threshold = braking && k === this.lastCorner ? 0.15 : 0.65;
    this.lastCorner = k;
    this.brake = approach && speed > Math.max(target, limit) + threshold;
    if (!this.brake && d > Math.max(145, Math.min(485, speed * 8.8))) return;
    this.direction = Math.sign(this.signed[k]!);
    this.targetKmh = Math.max(1, Math.round(target * 3.6));
    this.distance = Math.ceil(d / 5) * 5;
    this.severity = severity(this.signed[k]!);
    if (this.corners.length < 2 || (!closed && i + 1 >= this.corners.length)) return;
    const next = this.corners[(i + 1) % this.corners.length]!;
    const gap = points[next]!.s - points[k]!.s;
    this.nextDirection = Math.sign(this.signed[next]!);
    this.nextSeverity = severity(this.signed[next]!);
    this.nextDistance = Math.ceil((gap < 0 ? length + gap : gap) / 5) * 5;
  }
}
