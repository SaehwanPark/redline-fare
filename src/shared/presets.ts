import type { Legend } from './circuit/legends';
import type { DrivingMode, DrivetrainType, VehicleId, MountainSpec } from './types';

export type { DrivingMode, DrivetrainType, VehicleId };

export interface TireConfig {
  /** Base peak grip coefficient (mu) on dry asphalt before load sensitivity. */
  peakMu: number;
  /** Slip angle (rad) where grip reaches the plateau start. */
  slipAnglePlateauStartRad: number;
  /** Slip angle (rad) where grip begins gently falling off. */
  slipAnglePlateauEndRad: number;
  /** Remaining grip fraction far past the plateau (simcade forgiving floor). */
  slipAngleFloorFactor: number;
  /** Slip ratio (0..1) where longitudinal grip enters plateau. */
  slipRatioPlateauStart: number;
  /** Slip ratio (0..1) where longitudinal grip leaves plateau. */
  slipRatioPlateauEnd: number;
  /** Longitudinal grip floor fraction under full lockup/wheelspin. */
  slipRatioFloorFactor: number;
  /** Cornering stiffness multiplier for crisp initial turn-in. */
  lateralStiffness: number;
  /** Load sensitivity drop-off per kN above reference wheel load. */
  loadSensitivity: number;
  /** Reference vertical wheel load (N). */
  refWheelLoadN: number;
  /** Relative grip bias on front vs rear (>1 gives sharper front/oversteer). */
  frontGripBias: number;
}

export interface SuspensionConfig {
  restLengthM: number;
  maxTravelM: number;
  springRateNm: number;
  bumpDampingNsM: number;
  reboundDampingNsM: number;
  antiRollFrontNm: number;
  antiRollRearNm: number;
  /** Visual-only pitch/roll exaggeration multiplier (1.3 - 1.5 per SSOT). */
  visualExaggeration: number;
  /** Physical weight transfer pitch sensitivity (rad per G). */
  pitchRadPerG: number;
  /** Physical weight transfer roll sensitivity (rad per G). */
  rollRadPerG: number;
}

export interface DrivetrainConfig {
  type: DrivetrainType;
  /** Front axle torque split (0 = pure RWD, 1 = pure FWD, 0.4-0.55 = AWD). */
  frontTorqueSplit: number;
  activeCenter?: boolean;
  torqueCurve?: readonly (readonly [number, number])[];
  peakTorqueNm: number;
  idleRpm: number;
  redlineRpm: number;
  maxRpm: number;
  upshiftRpm: number;
  downshiftRpm: number;
  finalDriveRatio: number;
  gearRatios:
    | readonly [number]
    | readonly [number, number, number, number, number]
    | readonly [number, number, number, number, number, number, number?];
  reverseRatio: number;
  drivetrainEfficiency: number;
  /** Engine braking torque factor when off-throttle (creates RR lift-off oversteer). */
  liftOffOversteerFactor: number;
}

export interface AssistConfig {
  /** Max steering angle at standstill (deg). */
  lowSpeedMaxSteerDeg: number;
  /** Max steering angle at high speed (deg). */
  highSpeedMaxSteerDeg: number;
  /** Speed (m/s) at which steering angle transitions fully to highSpeedMaxSteerDeg. */
  steerSpeedRefMs: number;
  /** Keyboard steering ramp-in rate (norm/sec). */
  steerRiseRate: number;
  /** Keyboard steering return rate (norm/sec). */
  steerReturnRate: number;
  /** Automatic countersteer strength (0..1). */
  autoCountersteerGain: number;
  /** Maximum chassis slip angle enforced by drift stability cap (deg). */
  maxDriftAngleDeg: number;
  /** Mouse steering nonlinear exponent (ETS2 feel). */
  mouseSteerExponent: number;
  /** Mouse steering sensitivity multiplier. */
  mouseSteerSensitivity: number;
}

export interface DrivingModeParams {
  readonly mode: DrivingMode;
  readonly absStrength: number; // 0..1
  readonly tcsStrength: number; // 0..1
  readonly stabilityStrength: number; // 0..1 yaw damping assist
  readonly countersteerScale: number; // multiplier on preset countersteer
  readonly driftCapScaleDeg: number; // added deg allowance on max drift angle
  readonly riskBonusMultiplier: number;
}

/** Circuit-only coefficients. Areas include their dimensionless coefficients. */
export interface ElectricSpec {
  readonly capacityKWh: number;
  readonly initialKWh: number;
  readonly chargeKW: number;
  readonly recovery: number;
  readonly efficiency: number;
  readonly dragReduction: number;
  readonly loadReduction: number;
}

export interface HybridSpec {
  readonly gearTorque: readonly [number, number, number, number, number, number, number];
  readonly cylinders: number;
  readonly engineKW: number;
  readonly crankKW: number;
  readonly frontKW: number;
  readonly generatorKW: number;
  readonly electricCompressor: boolean;
  readonly frontFlapRad: number;
  readonly temporaryBoost?: boolean;
  readonly frontRatio: number;
  readonly frontTorqueNm: number;
  readonly crankNm: number;
  readonly limiterKmh: number;
  readonly reserveKWh: number;
}

export interface TrackSpec {
  readonly hybrid?: HybridSpec;
  readonly electric?: ElectricSpec;
  readonly model?: Legend;
  readonly frontLiftArea: number;
  readonly rearLiftArea: number;
  readonly frontDropM: number;
  readonly rearDropM: number;
  readonly cgHeightM: number;
  readonly bumpStopRate: number;
  readonly powerKW: number;
}

export interface VehiclePreset {
  mountain?: MountainSpec;
  track?: TrackSpec;
  id: VehicleId;
  name: string;
  description: string;
  massKg: number;
  halfWidthM: number;
  halfHeightM: number;
  halfLengthM: number;
  wheelRadiusM: number;
  halfTrackM: number;
  frontAxleZM: number; // positive distance forward from origin (-Z direction)
  rearAxleZM: number; // positive distance behind origin (+Z direction)
  /** Negative Z shifts CoM forward (FF), positive Z shifts CoM rear (RR). */
  comOffsetZM: number;
  comOffsetYM: number;
  brakeForceMaxN: number;
  /** Front brake bias (0.58 - 0.68). */
  frontBrakeBias: number;
  handbrakeForceN: number;
  dragAreaCdA: number;
  rollingResistanceN: number;
  antiFlipStrength: number;
  maxAngularSpeedRadS: number;
  bodyColorHex: number;
  tire: TireConfig;
  suspension: SuspensionConfig;
  drivetrain: DrivetrainConfig;
  assist: AssistConfig;
}

// Equal suspension travel on staggered tyres needs the smaller wheel's
// top mount lowered by the difference in rolling radii.
export function wheelRadius(p: Readonly<VehiclePreset>, i: number) {
  return i < 2 ? (p.mountain?.frontTyre?.radius ?? p.wheelRadiusM) : p.wheelRadiusM;
}
export function wheelHalfTrack(p: Readonly<VehiclePreset>, i: number) {
  const size = p.mountain?.frontTyre;
  return size ? (i < 2 ? size.frontTrack : size.rearTrack) * 0.5 : p.halfTrackM;
}
export function wheelMount(p: Readonly<VehiclePreset>, i: number) {
  const track = p.track;
  const drop = track ? 0.28 + (i < 2 ? track.frontDropM : track.rearDropM) : 0.08;
  return -p.halfHeightM + drop + (wheelRadius(p, i) - p.wheelRadiusM);
}
export function tyreWidthScale(p: Readonly<VehiclePreset>, i: number) {
  if (!p.mountain) return 1;
  return (
    (i < 2 ? (p.mountain.frontTyre?.width ?? p.mountain.tyreWidthM) : p.mountain.tyreWidthM) / 0.21
  );
}
export const DRIVING_MODES: Readonly<Record<DrivingMode, DrivingModeParams>> = {
  Comfort: {
    mode: 'Comfort',
    absStrength: 0.92,
    tcsStrength: 0.88,
    stabilityStrength: 0.85,
    countersteerScale: 1.0,
    driftCapScaleDeg: 0,
    riskBonusMultiplier: 1.0,
  },
  Sport: {
    mode: 'Sport',
    absStrength: 0.55,
    tcsStrength: 0.45,
    stabilityStrength: 0.42,
    countersteerScale: 0.85,
    driftCapScaleDeg: 14,
    riskBonusMultiplier: 1.3,
  },
  Drift: {
    mode: 'Drift',
    absStrength: 0.15,
    tcsStrength: 0.08,
    stabilityStrength: 0.12,
    countersteerScale: 0.95,
    driftCapScaleDeg: 28,
    riskBonusMultiplier: 1.75,
  },
};

export const DRIVING_MODE_ORDER: readonly DrivingMode[] = ['Comfort', 'Sport', 'Drift'];

const BASE_ASSIST: AssistConfig = {
  lowSpeedMaxSteerDeg: 35,
  highSpeedMaxSteerDeg: 6.5,
  steerSpeedRefMs: 36,
  steerRiseRate: 4.8,
  steerReturnRate: 7.2,
  autoCountersteerGain: 0.55,
  maxDriftAngleDeg: 30,
  mouseSteerExponent: 1.65,
  mouseSteerSensitivity: 1.1,
};

export const VEHICLE_PRESETS: Readonly<Record<VehicleId, VehiclePreset>> = {
  ff_compact: {
    id: 'ff_compact',
    name: 'Civic Hatch (FF)',
    description: 'Stable front-drive starter. Gentle understeer on throttle, predictable braking.',
    massKg: 1220,
    halfWidthM: 0.89,
    halfHeightM: 0.42,
    halfLengthM: 2.15,
    wheelRadiusM: 0.32,
    halfTrackM: 0.78,
    frontAxleZM: 1.32,
    rearAxleZM: 1.24,
    comOffsetZM: -0.22,
    comOffsetYM: -0.24,
    brakeForceMaxN: 14200,
    frontBrakeBias: 0.68,
    handbrakeForceN: 9500,
    dragAreaCdA: 0.68,
    rollingResistanceN: 190,
    antiFlipStrength: 8.5,
    maxAngularSpeedRadS: 4.2,
    bodyColorHex: 0x3b82f6,
    tire: {
      peakMu: 1.06,
      slipAnglePlateauStartRad: 0.12,
      slipAnglePlateauEndRad: 0.32,
      slipAngleFloorFactor: 0.78,
      slipRatioPlateauStart: 0.1,
      slipRatioPlateauEnd: 0.28,
      slipRatioFloorFactor: 0.74,
      lateralStiffness: 1.08,
      loadSensitivity: 0.024,
      refWheelLoadN: 3100,
      frontGripBias: 0.96,
    },
    suspension: {
      restLengthM: 0.46,
      maxTravelM: 0.34,
      springRateNm: 34000,
      bumpDampingNsM: 3600,
      reboundDampingNsM: 4500,
      antiRollFrontNm: 7600,
      antiRollRearNm: 4200,
      visualExaggeration: 1.4,
      pitchRadPerG: 0.032,
      rollRadPerG: 0.044,
    },
    drivetrain: {
      type: 'FF',
      frontTorqueSplit: 1.0,
      peakTorqueNm: 260,
      idleRpm: 850,
      redlineRpm: 6600,
      maxRpm: 7200,
      upshiftRpm: 6100,
      downshiftRpm: 2500,
      finalDriveRatio: 3.9,
      gearRatios: [3.4, 2.08, 1.44, 1.08, 0.86, 0.71],
      reverseRatio: 3.2,
      drivetrainEfficiency: 0.9,
      liftOffOversteerFactor: 0.15,
    },
    assist: { ...BASE_ASSIST },
  },
  ff_exec: {
    id: 'ff_exec',
    name: 'Center City Sedan (FF)',
    description: 'Plush executive front-drive sedan tuned for VIP smoothness and highway cruising.',
    massKg: 1480,
    halfWidthM: 0.94,
    halfHeightM: 0.43,
    halfLengthM: 2.38,
    wheelRadiusM: 0.34,
    halfTrackM: 0.81,
    frontAxleZM: 1.44,
    rearAxleZM: 1.38,
    comOffsetZM: -0.18,
    comOffsetYM: -0.23,
    brakeForceMaxN: 15800,
    frontBrakeBias: 0.66,
    handbrakeForceN: 9800,
    dragAreaCdA: 0.65,
    rollingResistanceN: 205,
    antiFlipStrength: 8.8,
    maxAngularSpeedRadS: 4.0,
    bodyColorHex: 0x1e293b,
    tire: {
      peakMu: 1.09,
      slipAnglePlateauStartRad: 0.13,
      slipAnglePlateauEndRad: 0.34,
      slipAngleFloorFactor: 0.81,
      slipRatioPlateauStart: 0.11,
      slipRatioPlateauEnd: 0.3,
      slipRatioFloorFactor: 0.77,
      lateralStiffness: 1.1,
      loadSensitivity: 0.022,
      refWheelLoadN: 3700,
      frontGripBias: 0.95,
    },
    suspension: {
      restLengthM: 0.48,
      maxTravelM: 0.36,
      springRateNm: 36000,
      bumpDampingNsM: 4100,
      reboundDampingNsM: 5000,
      antiRollFrontNm: 7200,
      antiRollRearNm: 4800,
      visualExaggeration: 1.34,
      pitchRadPerG: 0.027,
      rollRadPerG: 0.036,
    },
    drivetrain: {
      type: 'FF',
      frontTorqueSplit: 1.0,
      peakTorqueNm: 325,
      idleRpm: 780,
      redlineRpm: 6300,
      maxRpm: 6800,
      upshiftRpm: 5800,
      downshiftRpm: 2300,
      finalDriveRatio: 3.65,
      gearRatios: [3.35, 2.05, 1.42, 1.06, 0.84, 0.68],
      reverseRatio: 3.15,
      drivetrainEfficiency: 0.9,
      liftOffOversteerFactor: 0.12,
    },
    assist: { ...BASE_ASSIST },
  },
  fr_coupe: {
    id: 'fr_coupe',
    name: 'Broad St Coupe (FR)',
    description: 'Balanced rear-drive chassis. Crisp turn-in with controllable exit oversteer.',
    massKg: 1360,
    halfWidthM: 0.93,
    halfHeightM: 0.39,
    halfLengthM: 2.25,
    wheelRadiusM: 0.33,
    halfTrackM: 0.81,
    frontAxleZM: 1.38,
    rearAxleZM: 1.32,
    comOffsetZM: -0.05,
    comOffsetYM: -0.26,
    brakeForceMaxN: 16800,
    frontBrakeBias: 0.62,
    handbrakeForceN: 11200,
    dragAreaCdA: 0.64,
    rollingResistanceN: 205,
    antiFlipStrength: 9.0,
    maxAngularSpeedRadS: 4.5,
    bodyColorHex: 0xef4444,
    tire: {
      peakMu: 1.12,
      slipAnglePlateauStartRad: 0.13,
      slipAnglePlateauEndRad: 0.36,
      slipAngleFloorFactor: 0.8,
      slipRatioPlateauStart: 0.11,
      slipRatioPlateauEnd: 0.31,
      slipRatioFloorFactor: 0.76,
      lateralStiffness: 1.14,
      loadSensitivity: 0.022,
      refWheelLoadN: 3400,
      frontGripBias: 1.01,
    },
    suspension: {
      restLengthM: 0.44,
      maxTravelM: 0.32,
      springRateNm: 41000,
      bumpDampingNsM: 4200,
      reboundDampingNsM: 5300,
      antiRollFrontNm: 8200,
      antiRollRearNm: 6800,
      visualExaggeration: 1.42,
      pitchRadPerG: 0.028,
      rollRadPerG: 0.039,
    },
    drivetrain: {
      type: 'FR',
      frontTorqueSplit: 0.0,
      peakTorqueNm: 365,
      idleRpm: 900,
      redlineRpm: 7200,
      maxRpm: 7800,
      upshiftRpm: 6700,
      downshiftRpm: 2700,
      finalDriveRatio: 3.7,
      gearRatios: [3.55, 2.24, 1.54, 1.15, 0.92, 0.74],
      reverseRatio: 3.3,
      drivetrainEfficiency: 0.88,
      liftOffOversteerFactor: 0.28,
    },
    assist: { ...BASE_ASSIST, maxDriftAngleDeg: 34 },
  },
  fr_grand: {
    id: 'fr_grand',
    name: 'Parkway GT (FR)',
    description: 'Long-wheelbase grand tourer built for I-676 pace and sweeping Kelly Drive bends.',
    massKg: 1490,
    halfWidthM: 0.95,
    halfHeightM: 0.38,
    halfLengthM: 2.34,
    wheelRadiusM: 0.34,
    halfTrackM: 0.83,
    frontAxleZM: 1.42,
    rearAxleZM: 1.38,
    comOffsetZM: -0.02,
    comOffsetYM: -0.27,
    brakeForceMaxN: 18600,
    frontBrakeBias: 0.63,
    handbrakeForceN: 11800,
    dragAreaCdA: 0.6,
    rollingResistanceN: 210,
    antiFlipStrength: 9.2,
    maxAngularSpeedRadS: 4.5,
    bodyColorHex: 0x6366f1,
    tire: {
      peakMu: 1.15,
      slipAnglePlateauStartRad: 0.13,
      slipAnglePlateauEndRad: 0.36,
      slipAngleFloorFactor: 0.81,
      slipRatioPlateauStart: 0.11,
      slipRatioPlateauEnd: 0.31,
      slipRatioFloorFactor: 0.77,
      lateralStiffness: 1.18,
      loadSensitivity: 0.021,
      refWheelLoadN: 3750,
      frontGripBias: 1.0,
    },
    suspension: {
      restLengthM: 0.44,
      maxTravelM: 0.33,
      springRateNm: 44000,
      bumpDampingNsM: 4600,
      reboundDampingNsM: 5800,
      antiRollFrontNm: 8600,
      antiRollRearNm: 7200,
      visualExaggeration: 1.38,
      pitchRadPerG: 0.025,
      rollRadPerG: 0.034,
    },
    drivetrain: {
      type: 'FR',
      frontTorqueSplit: 0.0,
      peakTorqueNm: 445,
      idleRpm: 820,
      redlineRpm: 7100,
      maxRpm: 7600,
      upshiftRpm: 6600,
      downshiftRpm: 2600,
      finalDriveRatio: 3.55,
      gearRatios: [3.48, 2.2, 1.5, 1.13, 0.89, 0.71],
      reverseRatio: 3.25,
      drivetrainEfficiency: 0.89,
      liftOffOversteerFactor: 0.24,
    },
    assist: { ...BASE_ASSIST, maxDriftAngleDeg: 33 },
  },
  awd_hatch: {
    id: 'awd_hatch',
    name: 'Schuylkill AWD',
    description: 'All-wheel traction king on cobblestone and wet trolley rails.',
    massKg: 1410,
    halfWidthM: 0.92,
    halfHeightM: 0.42,
    halfLengthM: 2.18,
    wheelRadiusM: 0.33,
    halfTrackM: 0.8,
    frontAxleZM: 1.34,
    rearAxleZM: 1.28,
    comOffsetZM: -0.1,
    comOffsetYM: -0.24,
    brakeForceMaxN: 17500,
    frontBrakeBias: 0.64,
    handbrakeForceN: 11000,
    dragAreaCdA: 0.72,
    rollingResistanceN: 225,
    antiFlipStrength: 9.2,
    maxAngularSpeedRadS: 4.3,
    bodyColorHex: 0x10b981,
    tire: {
      peakMu: 1.15,
      slipAnglePlateauStartRad: 0.13,
      slipAnglePlateauEndRad: 0.35,
      slipAngleFloorFactor: 0.82,
      slipRatioPlateauStart: 0.12,
      slipRatioPlateauEnd: 0.32,
      slipRatioFloorFactor: 0.79,
      lateralStiffness: 1.16,
      loadSensitivity: 0.02,
      refWheelLoadN: 3500,
      frontGripBias: 0.98,
    },
    suspension: {
      restLengthM: 0.47,
      maxTravelM: 0.36,
      springRateNm: 39000,
      bumpDampingNsM: 4300,
      reboundDampingNsM: 5400,
      antiRollFrontNm: 8000,
      antiRollRearNm: 6200,
      visualExaggeration: 1.36,
      pitchRadPerG: 0.029,
      rollRadPerG: 0.04,
    },
    drivetrain: {
      type: 'AWD',
      frontTorqueSplit: 0.42,
      peakTorqueNm: 390,
      idleRpm: 900,
      redlineRpm: 6900,
      maxRpm: 7500,
      upshiftRpm: 6400,
      downshiftRpm: 2600,
      finalDriveRatio: 3.9,
      gearRatios: [3.48, 2.18, 1.5, 1.14, 0.9, 0.73],
      reverseRatio: 3.2,
      drivetrainEfficiency: 0.85,
      liftOffOversteerFactor: 0.18,
    },
    assist: { ...BASE_ASSIST },
  },
  awd_rally: {
    id: 'awd_rally',
    name: 'Fairmount Turbo (AWD)',
    description:
      'High-boost rally AWD hatchback that rockets out of hairpins on any Philly surface.',
    massKg: 1380,
    halfWidthM: 0.94,
    halfHeightM: 0.41,
    halfLengthM: 2.2,
    wheelRadiusM: 0.34,
    halfTrackM: 0.82,
    frontAxleZM: 1.34,
    rearAxleZM: 1.3,
    comOffsetZM: -0.06,
    comOffsetYM: -0.25,
    brakeForceMaxN: 19200,
    frontBrakeBias: 0.63,
    handbrakeForceN: 12400,
    dragAreaCdA: 0.71,
    rollingResistanceN: 220,
    antiFlipStrength: 9.5,
    maxAngularSpeedRadS: 4.6,
    bodyColorHex: 0x0ea5e9,
    tire: {
      peakMu: 1.2,
      slipAnglePlateauStartRad: 0.13,
      slipAnglePlateauEndRad: 0.36,
      slipAngleFloorFactor: 0.83,
      slipRatioPlateauStart: 0.12,
      slipRatioPlateauEnd: 0.32,
      slipRatioFloorFactor: 0.8,
      lateralStiffness: 1.22,
      loadSensitivity: 0.02,
      refWheelLoadN: 3450,
      frontGripBias: 1.0,
    },
    suspension: {
      restLengthM: 0.46,
      maxTravelM: 0.35,
      springRateNm: 45500,
      bumpDampingNsM: 4800,
      reboundDampingNsM: 5900,
      antiRollFrontNm: 8400,
      antiRollRearNm: 7600,
      visualExaggeration: 1.38,
      pitchRadPerG: 0.027,
      rollRadPerG: 0.036,
    },
    drivetrain: {
      type: 'AWD',
      frontTorqueSplit: 0.38,
      peakTorqueNm: 470,
      idleRpm: 950,
      redlineRpm: 7200,
      maxRpm: 7800,
      upshiftRpm: 6750,
      downshiftRpm: 2800,
      finalDriveRatio: 4.05,
      gearRatios: [3.52, 2.22, 1.52, 1.15, 0.91, 0.74],
      reverseRatio: 3.2,
      drivetrainEfficiency: 0.86,
      liftOffOversteerFactor: 0.25,
    },
    assist: { ...BASE_ASSIST, maxDriftAngleDeg: 35 },
  },
  rr_targa: {
    id: 'rr_targa',
    name: 'Rittenhouse S (RR)',
    description:
      'Accessible rear-engine sports targa with playful lift-off turn-in and strong traction.',
    massKg: 1300,
    halfWidthM: 0.91,
    halfHeightM: 0.37,
    halfLengthM: 2.18,
    wheelRadiusM: 0.33,
    halfTrackM: 0.8,
    frontAxleZM: 1.31,
    rearAxleZM: 1.26,
    comOffsetZM: 0.2,
    comOffsetYM: -0.28,
    brakeForceMaxN: 18400,
    frontBrakeBias: 0.6,
    handbrakeForceN: 11600,
    dragAreaCdA: 0.61,
    rollingResistanceN: 195,
    antiFlipStrength: 9.4,
    maxAngularSpeedRadS: 4.6,
    bodyColorHex: 0x14b8a6,
    tire: {
      peakMu: 1.16,
      slipAnglePlateauStartRad: 0.12,
      slipAnglePlateauEndRad: 0.35,
      slipAngleFloorFactor: 0.79,
      slipRatioPlateauStart: 0.11,
      slipRatioPlateauEnd: 0.31,
      slipRatioFloorFactor: 0.76,
      lateralStiffness: 1.19,
      loadSensitivity: 0.022,
      refWheelLoadN: 3250,
      frontGripBias: 1.03,
    },
    suspension: {
      restLengthM: 0.43,
      maxTravelM: 0.31,
      springRateNm: 42000,
      bumpDampingNsM: 4350,
      reboundDampingNsM: 5450,
      antiRollFrontNm: 7600,
      antiRollRearNm: 7900,
      visualExaggeration: 1.44,
      pitchRadPerG: 0.03,
      rollRadPerG: 0.037,
    },
    drivetrain: {
      type: 'RR',
      frontTorqueSplit: 0.0,
      peakTorqueNm: 380,
      idleRpm: 920,
      redlineRpm: 7300,
      maxRpm: 7900,
      upshiftRpm: 6800,
      downshiftRpm: 2750,
      finalDriveRatio: 3.68,
      gearRatios: [3.58, 2.24, 1.56, 1.18, 0.93, 0.76],
      reverseRatio: 3.3,
      drivetrainEfficiency: 0.89,
      liftOffOversteerFactor: 0.56,
    },
    assist: { ...BASE_ASSIST, maxDriftAngleDeg: 35 },
  },
  rr_classic: {
    id: 'rr_classic',
    name: '911 Heritage (RR)',
    description:
      'Rear-engine pendulum with ferocious traction out of corners and lift-off rotation.',
    massKg: 1260,
    halfWidthM: 0.91,
    halfHeightM: 0.36,
    halfLengthM: 2.16,
    wheelRadiusM: 0.33,
    halfTrackM: 0.8,
    frontAxleZM: 1.3,
    rearAxleZM: 1.24,
    comOffsetZM: 0.24,
    comOffsetYM: -0.29,
    brakeForceMaxN: 18200,
    frontBrakeBias: 0.59,
    handbrakeForceN: 11800,
    dragAreaCdA: 0.59,
    rollingResistanceN: 195,
    antiFlipStrength: 9.5,
    maxAngularSpeedRadS: 4.8,
    bodyColorHex: 0xf59e0b,
    tire: {
      peakMu: 1.18,
      slipAnglePlateauStartRad: 0.12,
      slipAnglePlateauEndRad: 0.34,
      slipAngleFloorFactor: 0.77,
      slipRatioPlateauStart: 0.11,
      slipRatioPlateauEnd: 0.3,
      slipRatioFloorFactor: 0.74,
      lateralStiffness: 1.2,
      loadSensitivity: 0.023,
      refWheelLoadN: 3200,
      frontGripBias: 1.05,
    },
    suspension: {
      restLengthM: 0.42,
      maxTravelM: 0.3,
      springRateNm: 43000,
      bumpDampingNsM: 4400,
      reboundDampingNsM: 5600,
      antiRollFrontNm: 7400,
      antiRollRearNm: 8200,
      visualExaggeration: 1.45,
      pitchRadPerG: 0.031,
      rollRadPerG: 0.037,
    },
    drivetrain: {
      type: 'RR',
      frontTorqueSplit: 0.0,
      peakTorqueNm: 405,
      idleRpm: 950,
      redlineRpm: 7500,
      maxRpm: 8100,
      upshiftRpm: 7000,
      downshiftRpm: 2900,
      finalDriveRatio: 3.62,
      gearRatios: [3.6, 2.25, 1.58, 1.19, 0.94, 0.77],
      reverseRatio: 3.3,
      drivetrainEfficiency: 0.89,
      liftOffOversteerFactor: 0.65,
    },
    assist: { ...BASE_ASSIST, maxDriftAngleDeg: 36 },
  },
};

export const VEHICLE_PRESET_ORDER: readonly VehicleId[] = [
  'ff_compact',
  'ff_exec',
  'fr_coupe',
  'fr_grand',
  'awd_hatch',
  'awd_rally',
  'rr_targa',
  'rr_classic',
];

export function cloneVehiclePreset(preset: VehiclePreset): VehiclePreset {
  return {
    ...preset,
    tire: { ...preset.tire },
    suspension: { ...preset.suspension },
    drivetrain: {
      ...preset.drivetrain,
      gearRatios: [...preset.drivetrain.gearRatios] as DrivetrainConfig['gearRatios'],
    },
    assist: { ...preset.assist },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function isVehicleId(value: unknown): value is VehicleId {
  return (
    value === 'ff_compact' ||
    value === 'ff_exec' ||
    value === 'fr_coupe' ||
    value === 'fr_grand' ||
    value === 'awd_hatch' ||
    value === 'awd_rally' ||
    value === 'rr_targa' ||
    value === 'rr_classic'
  );
}

export function isDrivingMode(value: unknown): value is DrivingMode {
  return value === 'Comfort' || value === 'Sport' || value === 'Drift';
}

function isDrivetrainType(value: unknown): value is DrivetrainType {
  return value === 'FF' || value === 'FR' || value === 'AWD' || value === 'RR';
}

/**
 * Runtime schema guard for imported preset JSON files or MCP load_preset payloads.
 * Rejects malformed values instead of relying on unsafe type assertions.
 */
export function parseVehiclePreset(raw: unknown): VehiclePreset | null {
  // Fixed circuit setups are constructed in code, never loaded as city upgrades.
  if (isRecord(raw) && 'track' in raw) return null;
  if (!isRecord(raw)) return null;
  if (!isVehicleId(raw.id) || typeof raw.name !== 'string' || typeof raw.description !== 'string') {
    return null;
  }
  if (
    !isFiniteInRange(raw.massKg, 400, 4500) ||
    !isFiniteInRange(raw.halfWidthM, 0.4, 2.0) ||
    !isFiniteInRange(raw.halfHeightM, 0.2, 1.5) ||
    !isFiniteInRange(raw.halfLengthM, 1.0, 4.0) ||
    !isFiniteInRange(raw.wheelRadiusM, 0.18, 0.7) ||
    !isFiniteInRange(raw.halfTrackM, 0.4, 1.6) ||
    !isFiniteInRange(raw.frontAxleZM, 0.5, 3.0) ||
    !isFiniteInRange(raw.rearAxleZM, 0.5, 3.0) ||
    !isFiniteInRange(raw.comOffsetZM, -1.0, 1.0) ||
    !isFiniteInRange(raw.comOffsetYM, -0.8, 0.8) ||
    !isFiniteInRange(raw.brakeForceMaxN, 2000, 60000) ||
    !isFiniteInRange(raw.frontBrakeBias, 0.3, 0.9) ||
    !isFiniteInRange(raw.handbrakeForceN, 1000, 40000) ||
    !isFiniteInRange(raw.dragAreaCdA, 0.1, 3.0) ||
    !isFiniteInRange(raw.rollingResistanceN, 10, 2000) ||
    !isFiniteInRange(raw.antiFlipStrength, 0, 40) ||
    !isFiniteInRange(raw.maxAngularSpeedRadS, 1, 15) ||
    !isFiniteInRange(raw.bodyColorHex, 0, 0xffffff)
  ) {
    return null;
  }

  const tire = raw.tire;
  const susp = raw.suspension;
  const drive = raw.drivetrain;
  const assist = raw.assist;
  if (!isRecord(tire) || !isRecord(susp) || !isRecord(drive) || !isRecord(assist)) return null;

  if (
    !isFiniteInRange(tire.peakMu, 0.2, 2.5) ||
    !isFiniteInRange(tire.slipAnglePlateauStartRad, 0.02, 0.8) ||
    !isFiniteInRange(tire.slipAnglePlateauEndRad, 0.05, 1.2) ||
    tire.slipAnglePlateauEndRad < tire.slipAnglePlateauStartRad ||
    !isFiniteInRange(tire.slipAngleFloorFactor, 0.2, 1.0) ||
    !isFiniteInRange(tire.slipRatioPlateauStart, 0.02, 0.6) ||
    !isFiniteInRange(tire.slipRatioPlateauEnd, 0.05, 1.0) ||
    tire.slipRatioPlateauEnd < tire.slipRatioPlateauStart ||
    !isFiniteInRange(tire.slipRatioFloorFactor, 0.2, 1.0) ||
    !isFiniteInRange(tire.lateralStiffness, 0.2, 3.0) ||
    !isFiniteInRange(tire.loadSensitivity, 0, 0.15) ||
    !isFiniteInRange(tire.refWheelLoadN, 500, 15000) ||
    !isFiniteInRange(tire.frontGripBias, 0.5, 1.5)
  ) {
    return null;
  }

  if (
    !isFiniteInRange(susp.restLengthM, 0.15, 1.2) ||
    !isFiniteInRange(susp.maxTravelM, 0.1, 0.8) ||
    !isFiniteInRange(susp.springRateNm, 8000, 150000) ||
    !isFiniteInRange(susp.bumpDampingNsM, 500, 20000) ||
    !isFiniteInRange(susp.reboundDampingNsM, 500, 20000) ||
    !isFiniteInRange(susp.antiRollFrontNm, 0, 40000) ||
    !isFiniteInRange(susp.antiRollRearNm, 0, 40000) ||
    !isFiniteInRange(susp.visualExaggeration, 1.0, 2.0) ||
    !isFiniteInRange(susp.pitchRadPerG, 0, 0.12) ||
    !isFiniteInRange(susp.rollRadPerG, 0, 0.15)
  ) {
    return null;
  }

  if (
    !isDrivetrainType(drive.type) ||
    !isFiniteInRange(drive.frontTorqueSplit, 0, 1) ||
    !isFiniteInRange(drive.peakTorqueNm, 50, 1800) ||
    !isFiniteInRange(drive.idleRpm, 400, 2500) ||
    !isFiniteInRange(drive.redlineRpm, 3000, 14000) ||
    !isFiniteInRange(drive.maxRpm, 3500, 16000) ||
    !isFiniteInRange(drive.upshiftRpm, 2000, 14000) ||
    !isFiniteInRange(drive.downshiftRpm, 800, 9000) ||
    !isFiniteInRange(drive.finalDriveRatio, 1.5, 8.0) ||
    !isFiniteInRange(drive.reverseRatio, 1.0, 8.0) ||
    !isFiniteInRange(drive.drivetrainEfficiency, 0.4, 1.0) ||
    !isFiniteInRange(drive.liftOffOversteerFactor, 0, 1.5) ||
    !Array.isArray(drive.gearRatios) ||
    drive.gearRatios.length !== 6 ||
    !drive.gearRatios.every((ratio) => isFiniteInRange(ratio, 0.3, 8.0))
  ) {
    return null;
  }

  if (
    !isFiniteInRange(assist.lowSpeedMaxSteerDeg, 10, 50) ||
    !isFiniteInRange(assist.highSpeedMaxSteerDeg, 2, 25) ||
    !isFiniteInRange(assist.steerSpeedRefMs, 5, 100) ||
    !isFiniteInRange(assist.steerRiseRate, 0.5, 20) ||
    !isFiniteInRange(assist.steerReturnRate, 0.5, 25) ||
    !isFiniteInRange(assist.autoCountersteerGain, 0, 1.5) ||
    !isFiniteInRange(assist.maxDriftAngleDeg, 5, 75) ||
    !isFiniteInRange(assist.mouseSteerExponent, 1.0, 4.0) ||
    !isFiniteInRange(assist.mouseSteerSensitivity, 0.1, 4.0)
  ) {
    return null;
  }

  const ratios = drive.gearRatios as [number, number, number, number, number, number];
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    massKg: raw.massKg,
    halfWidthM: raw.halfWidthM,
    halfHeightM: raw.halfHeightM,
    halfLengthM: raw.halfLengthM,
    wheelRadiusM: raw.wheelRadiusM,
    halfTrackM: raw.halfTrackM,
    frontAxleZM: raw.frontAxleZM,
    rearAxleZM: raw.rearAxleZM,
    comOffsetZM: raw.comOffsetZM,
    comOffsetYM: raw.comOffsetYM,
    brakeForceMaxN: raw.brakeForceMaxN,
    frontBrakeBias: raw.frontBrakeBias,
    handbrakeForceN: raw.handbrakeForceN,
    dragAreaCdA: raw.dragAreaCdA,
    rollingResistanceN: raw.rollingResistanceN,
    antiFlipStrength: raw.antiFlipStrength,
    maxAngularSpeedRadS: raw.maxAngularSpeedRadS,
    bodyColorHex: raw.bodyColorHex,
    tire: {
      peakMu: tire.peakMu,
      slipAnglePlateauStartRad: tire.slipAnglePlateauStartRad,
      slipAnglePlateauEndRad: tire.slipAnglePlateauEndRad,
      slipAngleFloorFactor: tire.slipAngleFloorFactor,
      slipRatioPlateauStart: tire.slipRatioPlateauStart,
      slipRatioPlateauEnd: tire.slipRatioPlateauEnd,
      slipRatioFloorFactor: tire.slipRatioFloorFactor,
      lateralStiffness: tire.lateralStiffness,
      loadSensitivity: tire.loadSensitivity,
      refWheelLoadN: tire.refWheelLoadN,
      frontGripBias: tire.frontGripBias,
    },
    suspension: {
      restLengthM: susp.restLengthM,
      maxTravelM: susp.maxTravelM,
      springRateNm: susp.springRateNm,
      bumpDampingNsM: susp.bumpDampingNsM,
      reboundDampingNsM: susp.reboundDampingNsM,
      antiRollFrontNm: susp.antiRollFrontNm,
      antiRollRearNm: susp.antiRollRearNm,
      visualExaggeration: susp.visualExaggeration,
      pitchRadPerG: susp.pitchRadPerG,
      rollRadPerG: susp.rollRadPerG,
    },
    drivetrain: {
      type: drive.type,
      frontTorqueSplit: drive.frontTorqueSplit,
      peakTorqueNm: drive.peakTorqueNm,
      idleRpm: drive.idleRpm,
      redlineRpm: drive.redlineRpm,
      maxRpm: drive.maxRpm,
      upshiftRpm: drive.upshiftRpm,
      downshiftRpm: drive.downshiftRpm,
      finalDriveRatio: drive.finalDriveRatio,
      gearRatios: [ratios[0], ratios[1], ratios[2], ratios[3], ratios[4], ratios[5]],
      reverseRatio: drive.reverseRatio,
      drivetrainEfficiency: drive.drivetrainEfficiency,
      liftOffOversteerFactor: drive.liftOffOversteerFactor,
    },
    assist: {
      lowSpeedMaxSteerDeg: assist.lowSpeedMaxSteerDeg,
      highSpeedMaxSteerDeg: assist.highSpeedMaxSteerDeg,
      steerSpeedRefMs: assist.steerSpeedRefMs,
      steerRiseRate: assist.steerRiseRate,
      steerReturnRate: assist.steerReturnRate,
      autoCountersteerGain: assist.autoCountersteerGain,
      maxDriftAngleDeg: assist.maxDriftAngleDeg,
      mouseSteerExponent: assist.mouseSteerExponent,
      mouseSteerSensitivity: assist.mouseSteerSensitivity,
    },
  };
}
