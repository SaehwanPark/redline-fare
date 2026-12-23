import { cloneVehiclePreset, VEHICLE_PRESETS, type VehiclePreset } from '../presets';

// The ID of the donor selects existing chassis defaults only. Circuit records
// and the body builder use the independent, fixed specification below.
export const legends = ['gt2', 'gt3', 'idr', 'one'] as const;
export type Legend = (typeof legends)[number];
export const records: Record<Legend, number> = {
  gt2: 403.3,
  gt3: 405.389,
  idr: 365.336,
  one: 389.09,
};
export function legendPreset(model: Legend): VehiclePreset {
  if (model === 'one') return sixHybrid();
  if (model === 'idr') return electricPrototype();
  const turbo = model === 'gt2';
  const p = cloneVehiclePreset(VEHICLE_PRESETS.rr_classic);
  p.name = turbo ? 'Flat Six Turbo · 2021' : 'Flat Six RS · 2026';
  p.massKg = turbo ? 1550 : 1530;
  p.halfWidthM = turbo ? 0.94 : 0.95;
  p.halfHeightM = 0.39;
  p.halfLengthM = turbo ? 2.2745 : 2.286;
  p.frontAxleZM = 1.21;
  p.rearAxleZM = (turbo ? 2.453 : 2.457) - p.frontAxleZM;
  p.halfTrackM = 0.795;
  p.wheelRadiusM = 0.356;
  p.comOffsetZM = 0.22;
  p.comOffsetYM = -0.135;
  p.brakeForceMaxN = 35000;
  p.frontBrakeBias = 0.63;
  p.dragAreaCdA = 0.92;
  p.rollingResistanceN = 174;
  p.bodyColorHex = turbo ? 0xffbb23 : 0x36d9bc;
  const area = (kg: number, kmh: number) => (kg * 9.81) / (0.6125 * (kmh / 3.6) ** 2);
  p.track = {
    model,
    powerKW: turbo ? 515 : 386,
    frontLiftArea: turbo ? area(70, 200) : area(390, 285),
    rearLiftArea: turbo ? area(200, 200) : area(640, 285),
    frontDropM: 0,
    rearDropM: 0,
    cgHeightM: 0.265,
    bumpStopRate: 285000,
  };
  Object.assign(p.tire, {
    peakMu: turbo ? 1.76 : 1.79,
    loadSensitivity: 0.01,
    frontGripBias: 0.97,
    refWheelLoadN: 3800,
    slipAnglePlateauStartRad: 0.08,
    lateralStiffness: 1.42,
  });
  Object.assign(p.suspension, {
    restLengthM: 0.185,
    maxTravelM: 0.15,
    springRateNm: 158000,
    bumpDampingNsM: 6900,
    reboundDampingNsM: 8200,
    antiRollFrontNm: 20500,
    antiRollRearNm: 15500,
    pitchRadPerG: 0.009,
    rollRadPerG: 0.014,
  });
  p.drivetrain = {
    ...p.drivetrain,
    gearRatios: turbo
      ? [3.91, 2.29, 1.58, 1.18, 0.94, 0.79, 0.67]
      : [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84],
    finalDriveRatio: turbo ? 3.96 : 4.27,
    peakTorqueNm: turbo ? 750 : 465,
    maxRpm: turbo ? 7400 : 9000,
    upshiftRpm: turbo ? 7180 : 8840,
    downshiftRpm: turbo ? 3900 : 5650,
    redlineRpm: turbo ? 7200 : 8900,
    drivetrainEfficiency: 0.95,
    liftOffOversteerFactor: 0.19,
  };
  return p;
}

function electricPrototype(): VehiclePreset {
  const p = cloneVehiclePreset(VEHICLE_PRESETS.awd_hatch);
  p.name = 'Electric Prototype · 2019';
  p.massKg = 1090;
  p.halfWidthM = 1.175;
  p.halfHeightM = 0.33;
  p.halfLengthM = 2.6095;
  p.frontAxleZM = 1.385;
  p.rearAxleZM = 1.465;
  p.halfTrackM = 0.966;
  p.wheelRadiusM = 0.36;
  p.comOffsetZM = 0.075;
  p.comOffsetYM = -0.165;
  p.brakeForceMaxN = 46000;
  p.frontBrakeBias = 0.57;
  p.dragAreaCdA = 0.78;
  p.rollingResistanceN = 140;
  p.bodyColorHex = 0x51bcff;
  p.track = {
    model: 'idr',
    powerKW: 500,
    frontLiftArea: 1.86,
    rearLiftArea: 2.24,
    frontDropM: 0,
    rearDropM: 0,
    cgHeightM: 0.21,
    bumpStopRate: 480000,
    electric: {
      // Session energy allowance for consecutive flying laps. The historical
      // single-lap battery's usable capacity has not been published.
      capacityKWh: 165,
      initialKWh: 165,
      chargeKW: 320,
      recovery: 0.84,
      efficiency: 0.96,
      dragReduction: 0.2,
      loadReduction: 0.2,
    },
  };
  Object.assign(p.tire, {
    peakMu: 1.96,
    loadSensitivity: 0.012,
    frontGripBias: 0.972,
    refWheelLoadN: 3200,
    slipAnglePlateauStartRad: 0.08,
    lateralStiffness: 1.46,
  });
  Object.assign(p.suspension, {
    restLengthM: 0.16,
    maxTravelM: 0.134,
    springRateNm: 208000,
    bumpDampingNsM: 6900,
    reboundDampingNsM: 8600,
    antiRollFrontNm: 24000,
    antiRollRearNm: 21000,
    pitchRadPerG: 0.005,
    rollRadPerG: 0.008,
  });
  p.drivetrain = {
    type: 'AWD',
    frontTorqueSplit: 0.43,
    gearRatios: [1],
    reverseRatio: 1,
    finalDriveRatio: 8.4,
    peakTorqueNm: 650,
    idleRpm: 0,
    maxRpm: 15800,
    upshiftRpm: 15800,
    downshiftRpm: 0,
    redlineRpm: 14900,
    drivetrainEfficiency: 0.97,
    liftOffOversteerFactor: 0,
  };
  return p;
}

function sixHybrid(): VehiclePreset {
  const p = cloneVehiclePreset(VEHICLE_PRESETS.awd_rally);
  p.name = 'V6 Hybrid · 2024';
  p.massKg = 1770;
  p.halfWidthM = 1.005;
  p.halfHeightM = 0.38;
  p.halfLengthM = 2.378;
  p.frontAxleZM = 1.31;
  p.rearAxleZM = 1.41;
  p.halfTrackM = 0.843;
  p.wheelRadiusM = 0.348;
  p.comOffsetZM = 0.132;
  p.comOffsetYM = -0.131;
  p.brakeForceMaxN = 44800;
  p.frontBrakeBias = 0.61;
  p.dragAreaCdA = 0.968;
  p.rollingResistanceN = 198;
  p.bodyColorHex = 0xef5638;
  p.track = {
    model: 'one',
    powerKW: 782,
    frontLiftArea: 1.17,
    rearLiftArea: 1.57,
    frontDropM: 0.037,
    rearDropM: 0.03,
    cgHeightM: 0.241,
    bumpStopRate: 410000,
    electric: {
      capacityKWh: 8.4,
      initialKWh: 8.4,
      efficiency: 0.96,
      recovery: 0.8,
      chargeKW: 240,
      dragReduction: 0.18,
      loadReduction: 0.2,
    },
    hybrid: {
      gearTorque: [0.64, 0.754, 0.785, 0.79, 0.8, 0.826, 1],
      cylinders: 6,
      engineKW: 422,
      crankKW: 120,
      frontKW: 240,
      frontRatio: 18,
      frontTorqueNm: 145,
      crankNm: 166,
      generatorKW: 90,
      limiterKmh: 352,
      reserveKWh: 2.25,
    },
  };
  Object.assign(p.tire, {
    peakMu: 1.855,
    loadSensitivity: 0.011,
    frontGripBias: 0.97,
    refWheelLoadN: 4300,
    slipAnglePlateauStartRad: 0.08,
    lateralStiffness: 1.43,
  });
  Object.assign(p.suspension, {
    restLengthM: 0.169,
    maxTravelM: 0.142,
    springRateNm: 218000,
    bumpDampingNsM: 8150,
    reboundDampingNsM: 9600,
    antiRollFrontNm: 26000,
    antiRollRearNm: 21000,
    pitchRadPerG: 0.006,
    rollRadPerG: 0.01,
  });
  p.drivetrain = {
    type: 'AWD',
    frontTorqueSplit: 0.307,
    peakTorqueNm: 478,
    idleRpm: 1250,
    redlineRpm: 10400,
    maxRpm: 11000,
    upshiftRpm: 10400,
    downshiftRpm: 6320,
    gearRatios: [3.19, 2.27, 1.797, 1.456, 1.218, 1.04, 0.908],
    reverseRatio: 2.99,
    finalDriveRatio: 4.1,
    drivetrainEfficiency: 0.953,
    liftOffOversteerFactor: 0.14,
  };
  return p;
}
