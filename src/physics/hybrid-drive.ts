import type { TrackDynamics } from './track-dynamics';
import { clamp01 } from '../shared/math';
import type { HybridSpec, VehiclePreset } from '../shared/presets';
import type { HybridTelemetry } from '../shared/types';
import type { ElectricDrive } from './electric-drive';
import type { DrivetrainOutput } from './drivetrain';

// The front machines drive through a fixed reduction. The crank motor uses
// the selected rear gear. The turbine machine never drives the wheels.
export class HybridDrive implements HybridTelemetry {
  engineKW = 0;
  crankKW = 0;
  frontKW = 0;
  generatorKW = 0;
  compressorKW = 0;
  outputKW = 0;
  governor = 1;
  ventRad = 0;
  boost = 0;
  private clutch = 1;
  constructor(
    readonly spec: HybridSpec,
    readonly electric: ElectricDrive,
  ) {
    this.ventRad = spec.frontFlapRad;
  }
  deliver(
    p: VehiclePreset,
    out: DrivetrainOutput,
    input: Readonly<TrackDynamics['input']>,
    dt: number,
  ) {
    const { speed, throttle, rpm, brake, lateral, traction } = input;
    const h = this.spec,
      e = this.electric,
      gearbox = p.drivetrain;
    const omega = Math.abs(speed) / p.wheelRadiusM;
    const reverse = out.shiftedTo < 0;
    const efficiency = gearbox.drivetrainEfficiency;
    // The governor withdraws demand before the top speed. It neither
    // overwrites velocity nor shares a branch with the safety limit.
    this.governor = h.limiterKmh ? clamp01((h.limiterKmh - speed * 3.6) / 0.6) : 1;
    const pedal = throttle * traction * this.governor;
    const gearing = h.gearTorque[out.shiftedTo - 1] ?? 1;
    // Gearbox interruption affects only the rear axle. The fixed-ratio
    // front motors can continue pulling during an upshift.
    this.clutch = out.shiftedTo !== out.shiftedFrom ? 0 : Math.min(1, this.clutch + dt / 0.12);
    const rear = gearing * this.clutch;
    const frontRpm = (omega * h.frontRatio * 30) / Math.PI;
    e.begin(speed, throttle, brake, lateral, frontRpm, dt);
    // The V4 moves the lip of its front diffuser together with the wing.
    this.ventRad = h.frontFlapRad * (1 - e.opening);
    const demand = pedal * clamp01((rpm - 1500) / 2000);
    const spool = Math.max(0, demand - this.boost);
    const reserve = clamp01(e.energyKWh / h.reserveKWh);
    const compressor =
      !h.electricCompressor || reverse || brake > 0 || spool < 0.003
        ? 0
        : spool * reserve * h.generatorKW * 0.36;
    const rate = demand > this.boost ? 4.8 + compressor * 0.28 : 10;
    this.boost += (demand - this.boost) * (1 - Math.exp(-dt * rate));
    const raw = (2 * (out.frontLeftTorqueNm + out.rearLeftTorqueNm)) / efficiency;
    const cap = 1000 / Math.max(omega, 0.001);
    const engine =
      rear *
      Math.min(
        Math.abs(raw) * (0.68 + 0.32 * this.boost) * this.governor,
        h.engineKW * pedal * cap,
      );
    this.engineKW = Math.min(h.engineKW, (engine * omega) / 1000);
    // At tip-in the turbo consumes power. Once spooled it can harvest
    // exhaust energy. These two actions are mutually exclusive.
    this.generatorKW =
      compressor === 0 && brake === 0 && !reverse
        ? e.harvest(h.generatorKW * this.boost * (this.engineKW / h.engineKW), dt)
        : 0;
    let assist = reverse || brake > 0 ? 0 : pedal * reserve;
    if (h.temporaryBoost && assist > 0) {
      // Reserve energy for filling turbo and shift gaps and overcoming drag.
      // Use a fixed low-drag reference to avoid a feedback loop with DRS.
      const roadPower = 0.6125 * p.dragAreaCdA * (1 - e.spec.dragReduction) * speed ** 3;
      const load = clamp01((roadPower / (1000 * h.engineKW) - 0.45) / 0.6);
      const fraction = Math.max(1 - this.clutch, 1 - this.boost, 0.15 + 0.85 * load);
      // In sustained high-g turns share the demand before the rears
      // saturate, even at part throttle. No front drive under braking.
      const transfer = clamp01((Math.abs(lateral) / 9.81 - 3.1) / 1.1);
      const straight = clamp01((pedal - 0.7) / 0.3) * fraction;
      assist = (straight + transfer * (pedal - straight)) * reserve;
    }
    const front =
      assist *
      gearing *
      Math.min(h.frontTorqueNm * h.frontRatio, h.frontKW * cap) *
      clamp01((50000 - frontRpm) / 1500);
    const ratio = (gearbox.gearRatios[out.shiftedTo - 1] ?? 0) * gearbox.finalDriveRatio;
    const crank = assist * rear * Math.min(h.crankNm * ratio, h.crankKW * cap);

    const available = e.supply(((front + crank) * omega) / 1000 + compressor, dt);
    this.frontKW = Math.min(h.frontKW, (front * available * omega) / 1000);
    this.crankKW = Math.min(h.crankKW, (crank * available * omega) / 1000);
    this.compressorKW = compressor * available;
    this.outputKW = this.engineKW + this.frontKW + this.crankKW;
    out.frontLeftTorqueNm = out.frontRightTorqueNm = (front * available * efficiency) / 2;
    out.rearLeftTorqueNm = out.rearRightTorqueNm =
      (((reverse ? -engine : engine) + crank * available) * efficiency) / 2;
  }
}
