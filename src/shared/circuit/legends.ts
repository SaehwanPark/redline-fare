import { cloneVehiclePreset, VEHICLE_PRESETS, type VehiclePreset } from '../presets';

// The ID of the donor selects existing chassis defaults only. Circuit records
// and the body builder use the independent, fixed specification below.
export const legends = ['gt2', 'gt3', 'idr'] as const;
export type Legend = (typeof legends)[number];
export const records: Record<Legend, number> = { gt2: 403.3, gt3: 405.389, idr: 365.336 };
export function legendPreset(model: Legend): VehiclePreset {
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
