import type { Quat, Vec3 } from '../types';
import type { WorldLayout } from '../world-layout';

export interface Station extends Vec3 {
  s: number;
  left: number;
  right: number;
  bank: number;
  runoff: number;
  kerb: boolean;
  concrete: boolean;
  rx: number;
  rz: number;
  grade: number;
}
export interface Track {
  closed: boolean;
  direction: 'forward' | 'reverse';
  id: string;
  version: number;
  points: Station[];
  length: number;
  gates: number[];
  recovery: number[];
  sectors: number[];
  landmarks: [string, number][];
}
function invalid(): never {
  throw new Error('Invalid circuit data');
}
export function parseTrack(raw: unknown, id: string): Track {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('points' in raw) ||
    !Array.isArray(raw.points) ||
    raw.points.length < 100 ||
    raw.points.length > 12000 ||
    !('id' in raw) ||
    raw.id !== id ||
    !('version' in raw) ||
    raw.version !== 1 ||
    !('landmarks' in raw) ||
    !Array.isArray(raw.landmarks) ||
    !('sectors' in raw) ||
    !('gates' in raw) ||
    !('recovery' in raw)
  )
    invalid();
  const closed = 'closed' in raw ? raw.closed : true;
  if (typeof closed !== 'boolean') invalid();
  const points: Station[] = [];
  for (const row of raw.points) {
    if (!Array.isArray(row) || row.length !== 10 || !row.every(Number.isFinite)) invalid();
    const [s, x, y, z, left, right, bank, runoff, k, c] = row;
    if (
      Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 10000 ||
      Math.min(left, right) < 3 ||
      Math.max(left, right) > 12 ||
      Math.abs(bank) > 0.6 ||
      runoff < 1 ||
      runoff > 30 ||
      ![0, 1].includes(k) ||
      ![0, 1].includes(c)
    )
      invalid();
    const last = points.at(-1);
    if (last) {
      const d = Math.hypot(x - last.x, y - last.y, z - last.z);
      if (d < 0.5 || d > 8 || Math.abs(s - last.s - d) > 0.01 || Math.abs(y - last.y) > 0.3 * d)
        invalid();
    } else if (s !== 0) invalid();
    points.push({
      s,
      x,
      y,
      z,
      left,
      right,
      bank,
      runoff,
      kerb: !!k,
      concrete: !!c,
      rx: 0,
      rz: 0,
      grade: 0,
    });
  }
  const end = closed ? points.pop()! : points.at(-1)!;
  const n = points.length;
  const seam = raw.points[n];
  if (closed && raw.points[0].slice(1).some((v: number, i: number) => v !== seam[i + 1])) invalid();
  for (let i = 0; i < n; i++) {
    const a = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!,
      b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!,
      p = points[i]!;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 0.5) invalid();
    p.rx = (a.z - b.z) / d;
    p.rz = (b.x - a.x) / d;
    p.grade = (b.y - a.y) / d;
  }
  const index = (v: number) => Number.isInteger(v) && v >= 0 && v < n;
  function indices(v: unknown): number[] {
    if (!Array.isArray(v) || !v.length || !v.every((x, i) => index(x) && (!i || x > v[i - 1])))
      invalid();
    return v;
  }
  const gates = indices(raw.gates),
    recovery = indices(raw.recovery),
    sectors = indices(raw.sectors);
  if (
    (closed
      ? gates[0] !== 0
      : !gates[0] ||
        gates.at(-1)! >= n - 1 ||
        recovery.at(-1)! !== n - 1 ||
        sectors[0]! <= gates[0] ||
        sectors[1]! >= gates.at(-1)!) ||
    recovery[0] !== 0 ||
    sectors.length !== 2 ||
    !sectors[0] ||
    !raw.landmarks.length ||
    !raw.landmarks.every(
      (v) => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && index(v[1]),
    )
  )
    invalid();
  // Approach and deceleration are real road outside the measured interval.
  if (!closed) {
    const origin = points[gates[0]!]!.s;
    for (const p of points) p.s -= origin;
  }
  return {
    closed,
    direction: 'forward',
    id,
    version: raw.version,
    points,
    length: closed ? end.s : points[gates.at(-1)!]!.s,
    gates,
    recovery,
    sectors,
    landmarks: raw.landmarks,
  };
}

export function reverseRoute(track: Track): Track {
  if (track.closed) throw Error('Expected a point-to-point route');
  const last = track.points.length - 1;
  const flip = (indices: number[]) => indices.map((i) => last - i).reverse();
  return {
    ...track,
    direction: track.direction === 'forward' ? 'reverse' : 'forward',
    points: track.points
      .map((p) => ({
        ...p,
        s: track.length - p.s,
        left: p.right,
        right: p.left,
        rx: -p.rx,
        rz: -p.rz,
        grade: -p.grade,
        bank: -p.bank,
      }))
      .reverse(),
    gates: flip(track.gates),
    recovery: flip(track.recovery),
    sectors: flip(track.sectors),
    landmarks: track.landmarks.map(([name, i]): [string, number] => [name, last - i]).reverse(),
  };
}

export function trackRotation(p: Station): Quat {
  const yaw = Math.atan2(-p.rz, p.rx) / 2,
    pitch = Math.atan(p.grade) / 2,
    roll = Math.atan(p.bank * Math.cos(2 * pitch)) / 2;
  const sy = Math.sin(yaw),
    cy = Math.cos(yaw),
    sx = Math.sin(pitch),
    cx = Math.cos(pitch),
    sz = Math.sin(roll),
    cz = Math.cos(roll);
  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz - sx * sy * cz,
    w: cx * cy * cz + sx * sy * sz,
  };
}
export function circuitLayout(track: Track, start: number): WorldLayout {
  const p = track.points[start]!;
  return {
    name: track.id,
    circuit: track,
    spawnPos: p,
    spawnYawRad: Math.atan2(-p.rz, p.rx),
    halfExtentM: 10000,
    baseSurface: 'asphalt',
    testBoxSpawnPos: { x: 0, y: -100, z: 0 },
    cones: [],
    walls: [],
    curbs: [],
    laneMarkers: [],
    surfacePads: [],
  };
}

// A local 3D projection keeps adjacent lanes and different bridge decks separate.
export class TrackPosition {
  s = 0;
  lateral = 0;
  height = 0;
  width = 0;
  error = 0;
  constructor(
    readonly track: Track,
    public index: number,
  ) {}
  update(pos: Readonly<Vec3>, hint = this.index) {
    const { points, length, closed } = this.track,
      n = points.length;
    let best = Infinity;
    for (let j = -4; j <= 4; j++) {
      if (!closed && (hint + j < 0 || hint + j >= n - 1)) continue;
      const i = (hint + j + n) % n,
        a = points[i]!,
        b = points[(i + 1) % n]!;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        dz = b.z - a.z;
      const x = pos.x - a.x,
        y = pos.y - a.y,
        z = pos.z - a.z;
      const t = Math.min(1, Math.max(0, (x * dx + z * dz) / (dx * dx + dz * dz)));
      const rx = x - t * dx,
        rz = z - t * dz;
      const side = rx * (a.rx + t * (b.rx - a.rx)) + rz * (a.rz + t * (b.rz - a.rz));
      const h = y - t * dy - side * (a.bank + t * (b.bank - a.bank));
      const dist = rx * rx + rz * rz + h * h;
      if (dist >= best) continue;
      best = dist;
      this.index = i;
      this.s = a.s + t * ((closed ? b.s || length : b.s) - a.s);
      this.lateral = side;
      this.height = h;
      this.width = side < 0 ? a.left + t * (b.left - a.left) : a.right + t * (b.right - a.right);
    }
    // Both faces can share the nearest endpoint. The clock, HUD and the next
    // turn lookup must agree on the first metre of the new lap.
    if (closed && this.s === length) {
      this.s = 0;
      this.index = 0;
    }
    this.error = best;
    return this;
  }
}
