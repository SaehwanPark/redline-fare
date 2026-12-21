import type { VehicleSnapshot } from '../../src/shared/types';
import type { Track, TrackPosition } from '../../src/shared/circuit/track';

const deg = 180 / Math.PI;
const fields = [
  'flN',
  'frN',
  'rlN',
  'rrN',
  'flRatio',
  'frRatio',
  'rlRatio',
  'rrRatio',
  'flDeg',
  'frDeg',
  'rlDeg',
  'rrDeg',
  'balanceDeg',
  'yawErrorDegS',
  'correctionsHz',
  'lateralM',
  'speedKmh',
  'rollPitchDegS',
  'chassisSlipDeg',
] as const;
type Field = (typeof fields)[number];
type Range = [number, number, number];
type Summary = Record<Field, Range>;

// Keep full precision until the percentiles are selected. Summaries are
// [nearest-rank median, p95, worst high]. Zero means no contact for loads.
function describe(data: Float64Array): Range {
  data.sort();
  return [
    data[Math.ceil(data.length * 0.5) - 1]!,
    data[Math.ceil(data.length * 0.95) - 1]!,
    data[data.length - 1]!,
  ];
}

// Count purposeful changes of direction in front wheel angle. Ignore small
// tremors and continue the rolling 1 s window across landmark boundaries.
class Corrections {
  private readonly history = new Uint8Array(120);
  private cursor = 0;
  private total = 0;
  private direction = 0;
  private extreme = 0;
  update(angle: number) {
    this.total -= this.history[this.cursor]!;
    this.history[this.cursor] = 0;
    const delta = angle - this.extreme;
    if (this.direction * delta > 0) this.extreme = angle;
    else if (Math.abs(delta) >= 0.5) {
      if (this.direction) {
        this.history[this.cursor] = 1;
        this.total++;
      }
      this.direction = Math.sign(delta);
      this.extreme = angle;
    }
    this.cursor = (this.cursor + 1) % 120;
    return this.total;
  }
}

// Tangent is (rz,-rx). Positive chassis yaw points to the driver's left
// whereas a positive XZ cross product describes a right-hand bend.
export function yawReference({ points: p, length }: Track) {
  const k = new Float64Array(p.length);
  for (let i = 0; i < p.length; i++) {
    const a = p[(i + p.length - 3) % p.length]!,
      b = p[(i + 3) % p.length]!;
    k[i] =
      -Math.atan2(a.rx * b.rz - a.rz * b.rx, a.rx * b.rx + a.rz * b.rz) /
      ((b.s - a.s + length) % length);
  }
  return k;
}

// Development-only. One reusable set of columns for each lap. Sort and
// allocate the public report only after the last simulated tick.
export class ManeuverMetrics {
  private readonly columns: Float64Array[];
  private readonly corrections = new Corrections();
  private readonly times: Uint32Array;
  private readonly noContact = new Uint32Array(4);
  private readonly floor = new Float64Array(4).fill(Infinity);
  private samples = 0;
  private abs = 0;
  private tcs = 0;
  private wheelLock = 0;
  private driveSlip = 0;
  private slipPeak = 0;
  private yawTotal = 0;
  private frontTotal = 0;
  private rearTotal = 0;
  private yawErrorPeak = 0;
  private lateralPeak = 0;
  private correctionPeak = 0;
  private minSpeed = Infinity;
  constructor(
    private readonly curve: Float64Array,
    limit: number,
  ) {
    this.columns = fields.map(() => new Float64Array(limit));
    this.times = new Uint32Array(limit);
  }
  sample(v: Readonly<VehicleSnapshot>, loc: TrackPosition) {
    const i = this.samples++,
      c = this.columns;
    if (i >= this.times.length) throw Error('Diagnostic buffer exceeded');
    this.times[i] = v.tick;
    const a = loc.track.points[loc.index]!;
    const j = (loc.index + 1) % this.curve.length;
    const k = this.curve[loc.index]!;
    const fraction = (loc.s - a.s) / ((loc.track.points[j]!.s || loc.track.length) - a.s);
    const reference = (k + fraction * (this.curve[j]! - k)) * v.forwardSpeedMs;
    const error = (v.yawRateRadS - reference) * deg;
    let front = 0,
      rear = 0,
      braking = 0,
      driving = 0;
    for (let w = 0; w < 4; w++) {
      const wheel = v.wheels[w]!;
      const load = wheel.grounded ? wheel.normalLoadN : 0;
      if (!wheel.grounded) this.noContact[w] = this.noContact[w]! + 1;
      this.floor[w] = Math.min(this.floor[w]!, load);
      const slip = wheel.grounded ? wheel.slipRatio : 0;
      const angle = wheel.grounded ? Math.abs(wheel.slipAngleRad) * deg : 0;
      c[w]![i] = load;
      c[w + 4]![i] = Math.abs(slip);
      c[w + 8]![i] = angle;
      braking = Math.max(braking, -slip);
      driving = Math.max(driving, slip);
      if (w < 2) front += angle * 0.5;
      else rear += angle * 0.5;
    }
    if (v.absActive) this.abs++;
    if (v.tcsActive) this.tcs++;
    if (braking > 0.16) this.wheelLock++;
    if (driving > 0.16) this.driveSlip++;
    this.slipPeak = Math.max(this.slipPeak, braking, driving);
    this.yawTotal += Math.abs(v.yawRateRadS) * deg;
    this.frontTotal += front;
    this.rearTotal += rear;
    this.yawErrorPeak = Math.max(this.yawErrorPeak, Math.abs(error));
    this.lateralPeak = Math.max(this.lateralPeak, Math.abs(loc.lateral));
    this.minSpeed = Math.min(this.minSpeed, v.speedKmh);
    const corrections = this.corrections.update(v.steeringAngleRad * deg);
    this.correctionPeak = Math.max(this.correctionPeak, corrections);
    c[12]![i] = front - rear;
    c[13]![i] = Math.abs(error);
    c[14]![i] = corrections;
    c[15]![i] = Math.abs(loc.lateral);
    c[16]![i] = v.speedKmh;
    c[17]![i] = Math.hypot(v.angularVelocity.x, v.angularVelocity.z) * deg;
    c[18]![i] = Math.abs(v.slipAngleDeg);
    if (
      !Number.isFinite(
        error +
          v.speedKmh +
          front +
          rear +
          v.slipAngleDeg +
          braking +
          driving +
          v.steeringAngleRad +
          loc.lateral,
      )
    )
      throw Error('Invalid telemetry at tick ' + v.tick);
  }
  get size() {
    return this.samples;
  }
  summary(from = 0, to = this.samples) {
    if (to <= from || to > this.samples || from < 0) throw Error('Empty diagnostic interval');
    const values = {} as Summary;
    for (let i = 0; i < fields.length; i++) {
      values[fields[i]!] = describe(this.columns[i]!.slice(from, to));
    }
    return {
      ticks: to - from,
      firstTick: this.times[from],
      lastTick: this.times[to - 1],
      ...values,
    };
  }
  totals() {
    const n = this.samples;
    return {
      ticks: n,
      abs: this.abs,
      tcs: this.tcs,
      brakeSlipTicks: this.wheelLock,
      driveSlipTicks: this.driveSlip,
      slipPeak: this.slipPeak,
      airTicks: Array.from(this.noContact),
      minLoad: Array.from(this.floor),
      minSpeed: this.minSpeed,
      maxYawError: this.yawErrorPeak,
      maxLateral: this.lateralPeak,
      maxCorrections: this.correctionPeak,
      yawMean: this.yawTotal / n,
      frontAngleMean: this.frontTotal / n,
      rearAngleMean: this.rearTotal / n,
    };
  }
}
