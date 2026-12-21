import { clamp, clamp01, degToRad, expDamp, sign, smoothstep } from '../shared/math';
export { applyMouseSteerCurve } from '../shared/mouse-curve';
import type { AssistConfig, DrivingModeParams } from '../shared/presets';
import type { ProcessedInputFrame, RawInputFrame } from '../shared/types';

export interface InputAssistState {
  smoothedSteerNorm: number;
  smoothedFreelookYaw: number;
  smoothedFreelookPitch: number;
  absFactor: number;
  heldSteerSec: number;
  torqueReduction: number;
}

export function createInputAssistState(): InputAssistState {
  return {
    smoothedSteerNorm: 0,
    smoothedFreelookYaw: 0,
    smoothedFreelookPitch: 0,
    absFactor: 1.0,
    heldSteerSec: 0,
    torqueReduction: 0,
  };
}

/**
 * Speed-sensitive maximum wheel steering angle (rad):
 * ~35 deg at low speed transitioning smoothly to ~5-8 deg at highway speed.
 */
export function computeMaxSteerAngleRad(speedMs: number, config: Readonly<AssistConfig>): number {
  const t = smoothstep(2.0, Math.max(config.steerSpeedRefMs, 5.0), Math.abs(speedMs));
  const deg =
    config.lowSpeedMaxSteerDeg + (config.highSpeedMaxSteerDeg - config.lowSpeedMaxSteerDeg) * t;
  // A turn at the lateral grip limit needs roughly atan(wheelbase * a / v²)
  // plus the tyre slip angle. Keep parking lock and blend out the extra
  // angle at the preset's highway reference speed.
  const speed = Math.abs(speedMs);
  const geometric = Math.atan((2.625 * 8) / Math.max(1, speed * speed));
  const limit = degToRad(config.highSpeedMaxSteerDeg) + geometric * (1 - t);
  return (
    degToRad(deg) + (Math.min(limit, degToRad(deg)) - degToRad(deg)) * smoothstep(6.5, 13.5, speed)
  );
}

// Small disturbances in straight running can grow into lift-off oversteer
// long before the slide assist engages. Fade out once the car is turning.
export function straightStability(
  steerAngleRad: number,
  slipRad: number,
  yawRate: number,
  rollingGrip: number,
): number {
  return (
    (1 - rollingGrip) *
    (1 - smoothstep(0, 0.04, Math.abs(slipRad))) *
    (1 - smoothstep(0, 0.04, Math.abs(steerAngleRad))) *
    (1 - smoothstep(0.1, 0.4, Math.abs(yawRate)))
  );
}

/**
 * Pure input-assist pipeline converting raw keyboard/mouse/gamepad controls
 * into smoothed wheel steering, auto countersteer, drift-angle cap, and ABS modulation.
 * Writes directly into `out` (zero allocation).
 */
export function stepInputAssist(
  state: InputAssistState,
  raw: Readonly<RawInputFrame>,
  config: Readonly<AssistConfig>,
  mode: Readonly<DrivingModeParams>,
  forwardSpeedMs: number,
  lateralSpeedMs: number,
  chassisSlipAngleRad: number,
  wheelLockSlipRatio: number,
  dt: number,
  out: ProcessedInputFrame,
  frontSlipRad = 0,
  yawRateRadS = 0,
): ProcessedInputFrame {
  const absSpeed = Math.abs(forwardSpeedMs);
  const rawSteer = clamp(raw.steer, -1, 1);

  const response = (raw.assists?.response ?? 100) / 100;
  if (raw.isDigitalSteer) {
    const rate =
      Math.abs(rawSteer) < Math.abs(state.smoothedSteerNorm) ||
      sign(rawSteer) !== sign(state.smoothedSteerNorm)
        ? config.steerReturnRate
        : config.steerRiseRate;
    // The driver can alter the response time without changing steering
    // lock, the speed curve or a vehicle's stock assist values.
    const maxDelta = rate * dt * ((raw.keyboardResponse ?? 100) / 100) * response;
    const delta = rawSteer - state.smoothedSteerNorm;
    state.smoothedSteerNorm += clamp(delta, -maxDelta, maxDelta);
  } else {
    state.smoothedSteerNorm = expDamp(state.smoothedSteerNorm, rawSteer, 24 * response, dt);
  }

  const maxSteerRad = computeMaxSteerAngleRad(absSpeed, config);
  const command = state.smoothedSteerNorm;
  // Preserve precision corrections around centre as maximum lock falls.
  const boost = raw.isDigitalSteer
    ? 0
    : 1.45 * smoothstep(8, 15, absSpeed) * (1 - Math.abs(command)) ** 3;
  // Signed time prevents a direction change from inheriting the previous turn.
  const digital = raw.isDigitalSteer && Math.abs(rawSteer) === 1;
  state.heldSteerSec = digital
    ? rawSteer * Math.min(1, Math.max(0, rawSteer * state.heldSteerSec) + dt)
    : 0;
  const held = Math.abs(state.heldSteerSec);
  const strength = mode.mode === 'Comfort' ? 1 : mode.mode === 'Sport' ? 0.35 : 0;
  const city = smoothstep(5, 10.8, forwardSpeedMs) * (1 - smoothstep(20, 25, forwardSpeedMs));
  const demand = strength * city * Math.max(0, command * rawSteer);
  const turnDeficit = smoothstep(0, 3, 12 - rawSteer * yawRateRadS * forwardSpeedMs);
  const saturated = smoothstep(degToRad(2), degToRad(5), frontSlipRad);
  const extra = 0.2 * demand * smoothstep(0.35, 0.65, held) * (1 - saturated) * turnDeficit;
  const baseSteerRad = command * (1 + boost + extra) * maxSteerRad;
  const reduction = 0.95 * demand * smoothstep(0.15, 0.42, held) * saturated * turnDeficit;
  const releasing = raw.isDigitalSteer && rawSteer === 0 && raw.throttle > 0;
  state.torqueReduction =
    !strength || (!releasing && held <= 0.15)
      ? 0
      : expDamp(state.torqueReduction, reduction, 14, dt);
  if (state.torqueReduction < 0.0001) state.torqueReduction = 0;

  // Automatic countersteer: nudges wheels toward the velocity vector when rear steps out.
  // Sign check: +X is right and -Z is forward, so turning left shifts velocity right of the nose
  // (lateralSpeedMs > 0). Steering right (-steer) aligns the nose back into the slide.
  let countersteerRad = 0;
  if (forwardSpeedMs > 4.0) {
    const absSlip = Math.abs(chassisSlipAngleRad);
    const slipThreshold = degToRad(4.0);
    if (absSlip > slipThreshold) {
      const effectiveGain =
        config.autoCountersteerGain *
        mode.countersteerScale *
        ((raw.assists?.countersteer ?? 100) / 100);
      const desiredCounter =
        -sign(lateralSpeedMs) * (absSlip - slipThreshold) * effectiveGain * 0.9;
      countersteerRad = clamp(desiredCounter, -maxSteerRad * 0.85, maxSteerRad * 0.85);
    }

    // Soft drift angle ceiling prevents uncontrollable spinouts in keyboard play
    const driftCapRad = degToRad(config.maxDriftAngleDeg + mode.driftCapScaleDeg);
    if (absSlip > driftCapRad) {
      const excess = absSlip - driftCapRad;
      const rescue = -sign(lateralSpeedMs) * clamp(excess * 1.8, 0, degToRad(18));
      countersteerRad = clamp(countersteerRad + rescue, -maxSteerRad, maxSteerRad);
    }
  }

  const totalSteerRad = clamp(baseSteerRad + countersteerRad, -degToRad(40), degToRad(40));

  // Smoothed ABS modulates service brake when wheels approach lockup without chatter
  let targetAbsFactor = 1.0;
  const rawBrake = clamp01(raw.brake);
  if (
    forwardSpeedMs > 3.5 &&
    rawBrake > 0.2 &&
    wheelLockSlipRatio > 0.16 &&
    mode.absStrength > 0.01
  ) {
    const lockExcess = clamp01((wheelLockSlipRatio - 0.16) / 0.42);
    targetAbsFactor = 1.0 - lockExcess * mode.absStrength * 0.48;
  }
  const absRate = targetAbsFactor < state.absFactor ? 24 : 9;
  state.absFactor = clamp(expDamp(state.absFactor, targetAbsFactor, absRate, dt), 0.45, 1.0);
  const brake = rawBrake * state.absFactor;
  const absActive = state.absFactor < 0.94 && rawBrake > 0.2;

  // Smooth freelook return-to-center when offset fades
  state.smoothedFreelookYaw = expDamp(state.smoothedFreelookYaw, raw.freelookYaw, 14, dt);
  state.smoothedFreelookPitch = expDamp(state.smoothedFreelookPitch, raw.freelookPitch, 14, dt);

  out.throttle = clamp01(raw.throttle) * (1 - state.torqueReduction);
  out.brake = brake;
  out.steerAngleRad = totalSteerRad;
  out.steerNorm = maxSteerRad > 1e-4 ? clamp(totalSteerRad / maxSteerRad, -1, 1) : 0;
  out.handbrake = clamp01(raw.handbrake);
  out.absActive = absActive;
  out.tcsActive = false;
  out.countersteerRad = countersteerRad;
  out.freelookYaw = state.smoothedFreelookYaw;
  out.freelookPitch = state.smoothedFreelookPitch;
  return out;
}
