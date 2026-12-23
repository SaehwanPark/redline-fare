import { HybridDrive } from './hybrid-drive';
import { ElectricDrive } from './electric-drive';
import { clamp } from '../shared/math';
import type { TrackSpec, VehiclePreset } from '../shared/presets';
import type { TrackTelemetry } from '../shared/types';
import type { DrivetrainOutput } from './drivetrain';
import { computeEffectiveMu } from './tire-model';

export function aerodynamicLoads(
  spec: TrackSpec,
  dragArea: number,
  speedSq: number,
  out: TrackTelemetry,
) {
  const pressure = 0.5 * 1.225 * speedSq;
  const opening = out.electric?.opening ?? 0;
  const load = pressure * (1 - opening * (spec.electric?.loadReduction ?? 0));
  out.frontDownN = load * spec.frontLiftArea;
  out.rearDownN = load * spec.rearLiftArea;
  out.dragN = pressure * dragArea * (1 - opening * (spec.electric?.dragReduction ?? 0));
}

export function bumpForce(compression: number, travel: number, rate: number) {
  const excess = Math.max(0, compression - 0.78);
  return (rate * travel * excess * excess) / 0.22;
}

// Reserve lateral headroom before lockup. Each valve releases independently
// and restores pressure over ~80 ms so a landing can't lock the light wheel.
export class TrackDynamics implements TrackTelemetry {
  boost = 0;
  cylinders = 6;
  frontDownN = 0;
  rearDownN = 0;
  dragN = 0;
  axleFrontNm = 0;
  axleRearNm = 0;
  absMask = 0;
  angularLimits = 0;
  private readonly pressure = new Float64Array(4).fill(1);
  readonly electric?: ElectricDrive;
  readonly hybrid?: HybridDrive;
  constructor(readonly spec: TrackSpec) {
    if (spec.electric) {
      this.electric = new ElectricDrive(spec.electric);
      this.cylinders = spec.hybrid?.cylinders ?? 0;
      if (spec.hybrid) this.hybrid = new HybridDrive(spec.hybrid, this.electric);
    }
  }
  // Keep floating inputs in the same numeric slots. Passing them as
  // individual arguments through the axle and hybrid calls boxed them in V8.
  readonly input = { speed: 0, throttle: 0, rpm: 0, brake: 0, lateral: 0, traction: 1 };
  drive(p: VehiclePreset, out: DrivetrainOutput, dt: number) {
    const { speed, throttle, rpm, brake, lateral } = this.input;
    if (this.hybrid) {
      this.hybrid.deliver(p, out, this.input, dt);
      this.boost = this.hybrid.boost;
      this.axleFrontNm = 2 * out.frontLeftTorqueNm;
      this.axleRearNm = 2 * out.rearLeftTorqueNm;
      this.absMask = 0;
      return;
    }
    const turbo = this.spec.model === 'gt2';
    const demandBoost = turbo ? throttle * clamp((rpm - 1300) / 1300, 0, 1) : 0;
    this.boost +=
      (demandBoost - this.boost) * (1 - Math.exp(-dt * (demandBoost > this.boost ? 5 : 11)));
    const response = turbo
      ? 0.63 + 0.37 * this.boost
      : this.spec.model === 'gt3'
        ? 0.8 + 0.2 * clamp(rpm / 6500, 0, 1)
        : 1;
    out.frontLeftTorqueNm *= response;
    out.rearLeftTorqueNm *= response;
    const omega = Math.abs(speed) / p.wheelRadiusM;
    const demand = 2 * Math.abs(out.frontLeftTorqueNm + out.rearLeftTorqueNm);
    let ratio = Math.min(
      1,
      (throttle * 1000 * this.spec.powerKW * p.drivetrain.drivetrainEfficiency) /
        Math.max(1, demand * omega),
    );
    if (this.electric) {
      this.electric.begin(speed, throttle, brake, lateral, rpm, dt);
      const kw = Math.min(
        this.spec.powerKW,
        (demand * omega * ratio) / (1000 * p.drivetrain.drivetrainEfficiency),
      );
      ratio *= this.electric.supply(kw, dt);
    }
    out.frontRightTorqueNm = out.frontLeftTorqueNm *= ratio;
    out.rearRightTorqueNm = out.rearLeftTorqueNm *= ratio;
    this.axleFrontNm = 2 * out.frontLeftTorqueNm;
    this.axleRearNm = 2 * out.rearLeftTorqueNm;
    this.absMask = 0;
  }
  limit(
    i: number,
    p: VehiclePreset,
    load: number,
    surface: number,
    slip: number,
    request: number,
    service: number,
    speed: number,
    dt: number,
  ) {
    const mu = computeEffectiveMu(p.tire, surface, load, i < 2);
    const lateral = Math.min(
      1,
      (Math.abs(slip) * p.tire.lateralStiffness) / p.tire.slipAnglePlateauStartRad,
    );
    const budget = mu * load * Math.cos(lateral * 1.48);
    let pressure = 1;
    if (speed > 3 && service > 0) {
      pressure = Math.min(1, this.pressure[i]! + dt * 12, (0.94 * budget) / service);
      if (pressure < 0.99) this.absMask |= 1 << i;
    }
    this.pressure[i] = pressure;
    return clamp(request + (speed > 3 ? service * (1 - pressure) : 0), -budget, budget);
  }
}
