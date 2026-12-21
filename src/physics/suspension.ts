import { clamp, expDamp } from '../shared/math';
import type { SuspensionConfig } from '../shared/presets';

export interface SuspensionForceResult {
  springForceN: number;
  compression: number;
}

/**
 * Pure spring-damper raycast suspension force with separate bump/rebound damping.
 * Positive damper velocity (compressing) uses bump damping; extending uses rebound damping.
 */
export function computeSuspensionForce(
  config: Readonly<SuspensionConfig>,
  currentLengthM: number,
  prevLengthM: number,
  dt: number,
  bumpOffsetM: number,
  out: SuspensionForceResult,
): SuspensionForceResult {
  const effectiveRest = config.restLengthM;
  const rawCompressionDist = clamp(
    effectiveRest - currentLengthM + bumpOffsetM,
    0,
    config.maxTravelM,
  );
  const compressionRatio = rawCompressionDist / Math.max(config.maxTravelM, 1e-4);

  const springVel = (prevLengthM - currentLengthM) / Math.max(dt, 1e-4);
  const dampingCoeff = springVel >= 0 ? config.bumpDampingNsM : config.reboundDampingNsM;

  // Progressive bump-stop stiffness near full travel to prevent bottoming-out glitches
  const bumpStopN =
    compressionRatio > 0.85 ? (compressionRatio - 0.85) * 6.0 * config.springRateNm * 0.14 : 0;
  const forceN = Math.max(
    0,
    rawCompressionDist * config.springRateNm + springVel * dampingCoeff + bumpStopN,
  );

  out.springForceN = forceN;
  out.compression = compressionRatio;
  return out;
}

/**
 * Computes anti-roll bar transfer force between left and right wheels of an axle.
 * Returns force delta added to left wheel and subtracted from right wheel.
 */
export function computeAntiRollForce(
  stiffnessNm: number,
  leftCompression: number,
  rightCompression: number,
  maxTravelM: number,
): number {
  return (leftCompression - rightCompression) * maxTravelM * stiffnessNm;
}

// On a rough road the spring load can alternate every 8 ms. The driven wheel
// responds to sustained load changes (~65 ms at 120 Hz). Loss of contact is
// immediate and a landing must not inherit the old contact's load.
export function nextDriveLoad(previousN: number, currentN: number): number {
  if (previousN <= 0 || currentN <= 0) return currentN;
  return previousN + (currentN - previousN) * 0.12;
}

export interface WeightTransferState {
  pitchRad: number;
  rollRad: number;
  visualPitchRad: number;
  visualRollRad: number;
  longG: number;
  latG: number;
}

/**
 * Updates smoothed weight-transfer pitch/roll state from chassis accelerations.
 * Coordinate convention:
 * - Braking (longG < 0) -> nose-down -> negative pitchRad (around local +X)
 * - Left turn (latG > 0) -> lean right -> negative rollRad (around local +Z)
 * Visual exaggeration (1.3-1.5x) applies strictly to visualPitchRad/visualRollRad.
 */
export function stepWeightTransfer(
  state: WeightTransferState,
  config: Readonly<SuspensionConfig>,
  longAccelMs2: number,
  latAccelMs2: number,
  dt: number,
): void {
  const g = 9.81;
  const targetLongG = clamp(longAccelMs2 / g, -2.2, 2.2);
  const targetLatG = clamp(latAccelMs2 / g, -2.5, 2.5);

  state.longG = expDamp(state.longG, targetLongG, 10, dt);
  state.latG = expDamp(state.latG, targetLatG, 10, dt);

  const targetPitch = clamp(state.longG * config.pitchRadPerG, -0.14, 0.14);
  // Left turn produces negative centripetal latG (-X); negative roll around +Z leans the body right (+X).
  const targetRoll = clamp(state.latG * config.rollRadPerG, -0.18, 0.18);

  state.pitchRad = expDamp(state.pitchRad, targetPitch, 11, dt);
  state.rollRad = expDamp(state.rollRad, targetRoll, 11, dt);

  const exag = clamp(config.visualExaggeration, 1.0, 2.0);
  state.visualPitchRad = clamp(state.pitchRad * exag, -0.22, 0.22);
  state.visualRollRad = clamp(state.rollRad * exag, -0.28, 0.28);
}
