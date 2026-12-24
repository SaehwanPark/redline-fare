import { clamp, clamp01, expDamp } from '../shared/math';
import type { DrivetrainConfig, DrivingModeParams } from '../shared/presets';

export interface DrivetrainState {
  gear: number; // -1 = R, 0 = N, forward gears
  engineRpm: number;
  frontShare: number;
  shiftCooldownSec: number;
  tcsFactor: number; // smoothed 0.35..1.0 torque modulation to prevent tick-to-tick chatter
}

export interface DrivetrainOutput {
  frontLeftTorqueNm: number;
  frontRightTorqueNm: number;
  rearLeftTorqueNm: number;
  rearRightTorqueNm: number;
  engineBrakeRearExtraN: number;
  tcsActive: boolean;
  shiftedFrom: number;
  shiftedTo: number;
}

/**
 * Broad simcade torque curve normalized to [0, 1] across [idleRpm, maxRpm].
 * Gives strong mid-range pull and clean taper near redline.
 */
export function evaluateTorqueCurve(rpm: number, config: Readonly<DrivetrainConfig>): number {
  const curve = config.torqueCurve;
  if (curve) {
    if (rpm <= curve[0]![0]) return curve[0]![1] / config.peakTorqueNm;
    for (let i = 1; i < curve.length; i++) {
      const a = curve[i - 1]!,
        b = curve[i]!;
      if (rpm <= b[0])
        return (a[1] + (b[1] - a[1]) * ((rpm - a[0]) / (b[0] - a[0]))) / config.peakTorqueNm;
    }
    return 0;
  }
  if (config.gearRatios.length === 1 && config.idleRpm === 0)
    return clamp01((config.maxRpm - rpm) / (config.maxRpm - config.redlineRpm));
  const norm = clamp01((rpm - config.idleRpm) / Math.max(config.maxRpm - config.idleRpm, 1));
  if (rpm >= config.maxRpm) return 0.05;
  // Peak around norm = 0.62 with 0.62 baseline torque off idle
  const bell = 1.0 - Math.pow((norm - 0.62) / 0.72, 2);
  const redlineTaper =
    rpm > config.redlineRpm
      ? 1.0 -
        0.55 * clamp01((rpm - config.redlineRpm) / Math.max(config.maxRpm - config.redlineRpm, 1))
      : 1.0;
  return clamp(0.58 + 0.42 * bell, 0.25, 1.0) * redlineTaper;
}

export function gearRatioFor(gear: number, config: Readonly<DrivetrainConfig>): number {
  if (gear === -1) return -config.reverseRatio;
  if (gear >= 1 && gear <= config.gearRatios.length) {
    return config.gearRatios[gear - 1] ?? config.gearRatios[0];
  }
  return 0;
}

export function createDrivetrainState(config: Readonly<DrivetrainConfig>): DrivetrainState {
  return {
    gear: 1,
    engineRpm: config.idleRpm,
    frontShare: config.frontTorqueSplit,
    shiftCooldownSec: 0,
    tcsFactor: 1.0,
  };
}

/**
 * Updates automatic/manual gearbox, RPM, torque split across FF/FR/AWD/RR,
 * TCS slip limiting, and lift-off engine braking for RR personality.
 */
export function stepDrivetrain(
  state: DrivetrainState,
  config: Readonly<DrivetrainConfig>,
  mode: Readonly<DrivingModeParams>,
  throttle: number,
  brake: number,
  forwardSpeedMs: number,
  wheelRadiusM: number,
  avgDrivenSlipRatio: number,
  shiftRequest: -1 | 0 | 1,
  dt: number,
  out: DrivetrainOutput,
  rearSlip = 0,
): DrivetrainOutput {
  out.shiftedFrom = state.gear;
  out.shiftedTo = state.gear;
  out.tcsActive = false;

  if (state.shiftCooldownSec > 0) {
    state.shiftCooldownSec = Math.max(0, state.shiftCooldownSec - dt);
  }

  // Handle seamless reverse/forward auto direction switch when nearly stopped
  if (state.gear >= 1 && forwardSpeedMs < 0.8 && brake > 0.35 && throttle < 0.05) {
    state.gear = -1;
    state.shiftCooldownSec = 0.25;
  } else if (state.gear === -1 && forwardSpeedMs > -0.8 && throttle > 0.2) {
    state.gear = 1;
    state.shiftCooldownSec = 0.25;
  }

  const absForwardSpeed = Math.abs(forwardSpeedMs);
  const wheelOmega = absForwardSpeed / Math.max(wheelRadiusM, 0.1);
  const currentRatio = Math.abs(gearRatioFor(state.gear, config));
  const coupledRpm =
    currentRatio > 0
      ? (wheelOmega * currentRatio * config.finalDriveRatio * 60) / (Math.PI * 2)
      : config.idleRpm;

  // Target RPM blends clutch slip near standstill with locked driveline at speed
  const launchSlipRpm = config.idleRpm + throttle * 2100 * clamp01(1 - absForwardSpeed / 6);
  const targetRpm = clamp(
    Math.max(coupledRpm, launchSlipRpm, config.idleRpm),
    config.idleRpm,
    config.maxRpm,
  );
  state.engineRpm =
    config.gearRatios.length === 1 && config.idleRpm === 0
      ? coupledRpm
      : expDamp(state.engineRpm, targetRpm, 18, dt);

  // Automatic or requested shifts for forward gears
  if (state.gear >= 1 && state.shiftCooldownSec <= 0) {
    if (shiftRequest === 1 && state.gear < config.gearRatios.length) {
      state.gear += 1;
      state.shiftCooldownSec = 0.22;
    } else if (shiftRequest === -1 && state.gear > 1) {
      state.gear -= 1;
      state.shiftCooldownSec = 0.22;
    } else if (
      state.engineRpm >= config.upshiftRpm &&
      state.gear < config.gearRatios.length &&
      throttle > 0.1
    ) {
      state.gear += 1;
      state.shiftCooldownSec = 0.28;
    } else if (state.engineRpm <= config.downshiftRpm && state.gear > 1 && forwardSpeedMs > 1.5) {
      state.gear -= 1;
      state.shiftCooldownSec = 0.22;
    }
  }

  out.shiftedTo = state.gear;

  // In reverse, the brake pedal acts as reverse throttle while throttle applies service brake.
  const effectiveDriveThrottle =
    state.gear === -1
      ? forwardSpeedMs < -0.5 && throttle > 0.1
        ? 0
        : clamp01(brake)
      : clamp01(throttle);

  // Smoothed Traction Control System (TCS) holds tires near the Wide Slip Plateau without 60Hz chatter
  const tcsTriggerSlip = 0.14;
  let targetTcsFactor = 1.0;
  if (
    effectiveDriveThrottle > 0.05 &&
    avgDrivenSlipRatio > tcsTriggerSlip &&
    mode.tcsStrength > 0.01
  ) {
    const excess = clamp01((avgDrivenSlipRatio - tcsTriggerSlip) / 0.45);
    targetTcsFactor = 1.0 - excess * mode.tcsStrength * 0.48;
  }
  const tcsRate = targetTcsFactor < state.tcsFactor ? 24 : 7.5;
  state.tcsFactor = clamp(expDamp(state.tcsFactor, targetTcsFactor, tcsRate, dt), 0.45, 1.0);
  out.tcsActive = state.tcsFactor < 0.94;

  const ratio = gearRatioFor(state.gear, config);
  const engineTorqueNm =
    evaluateTorqueCurve(state.engineRpm, config) *
    config.peakTorqueNm *
    effectiveDriveThrottle *
    state.tcsFactor;
  const totalWheelTorqueNm =
    engineTorqueNm * ratio * config.finalDriveRatio * config.drivetrainEfficiency;

  // Rear-drive bias with gradual centre-clutch engagement. Use last tick's
  // rear slip only. Front wheelspin must never reinforce the request.
  if (config.activeCenter) {
    const demand = state.gear > 0 && throttle > 0.02 ? clamp01(throttle) : 0;
    const target = Math.min(0.5, demand * (0.12 + 1.9 * Math.max(0, rearSlip - 0.035)));
    state.frontShare += clamp(target - state.frontShare, -0.009, 0.018);
  } else state.frontShare = config.frontTorqueSplit;
  const frontTotal = totalWheelTorqueNm * state.frontShare;
  const rearTotal = totalWheelTorqueNm * (1.0 - state.frontShare);

  out.frontLeftTorqueNm = frontTotal * 0.5;
  out.frontRightTorqueNm = frontTotal * 0.5;
  out.rearLeftTorqueNm = rearTotal * 0.5;
  out.rearRightTorqueNm = rearTotal * 0.5;

  // Off-throttle lift-off oversteer cue (pronounced on RR classics)
  const offThrottle = state.gear >= 1 && throttle < 0.08 && forwardSpeedMs > 8;
  out.engineBrakeRearExtraN = offThrottle
    ? config.liftOffOversteerFactor * clamp01((forwardSpeedMs - 8) / 22) * 1400
    : 0;

  return out;
}

// Resolve the final wheel request against current load, after pedal and turn assist.
// At 1.15 of peak the Civic's estimated slip is 0.254, inside the wide plateau.
// Reserve more lateral force near full lock. Never scale down an already smaller request.
export function availableDriveForce(
  request: number,
  peak: number,
  steer: number,
  slipAngle: number,
  mode: DrivingModeParams,
): number {
  if (mode.mode !== 'Comfort' || request <= 0) return request;
  const turning =
    clamp01((Math.abs(steer) - 0.55) / 0.4) * clamp01((Math.abs(slipAngle) - 0.04) / 0.1);
  return Math.min(request, peak * (1.15 - 0.55 * turning));
}

// AYC approximation. Positive steering is a left turn, so positive yaw
// demand transfers rear torque to the right. Never add drive or brake torque.
export function vectorRear(
  out: DrivetrainOutput,
  speed: number,
  steer: number,
  yaw: number,
  wheelbase: number,
) {
  const total = out.rearLeftTorqueNm + out.rearRightTorqueNm;
  if (total <= 0 || speed <= 4 || Math.abs(steer) < 0.005) return;
  const desired = clamp((Math.tan(steer) * speed) / wheelbase, -10 / speed, 10 / speed);
  const share = clamp((desired - yaw) * 0.72, -0.15, 0.15);
  out.rearRightTorqueNm = total * (0.5 + share);
  out.rearLeftTorqueNm = total - out.rearRightTorqueNm;
}
