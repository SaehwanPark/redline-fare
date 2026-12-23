import { cloneVehiclePreset, VEHICLE_PRESETS, type VehiclePreset } from '../presets';

// The ID of the donor selects existing chassis defaults only. Circuit records
// and the body builder use the independent, fixed specification below.
export const legends = ['gt2', 'gt3'] as const;
export type Legend = (typeof legends)[number];
export const records: Record<Legend, number> = { gt2: 403.3, gt3: 405.389 };
export function legendPreset(model: Legend): VehiclePreset {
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
