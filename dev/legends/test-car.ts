import { cloneVehiclePreset, VEHICLE_PRESETS } from '../../src/shared/presets';
export function testCar() {
  const p = cloneVehiclePreset(VEHICLE_PRESETS.awd_rally);
  p.massKg = 1300;
  p.comOffsetZM = 0;
  p.comOffsetYM = -0.14;
  p.dragAreaCdA = 0.79;
  p.brakeForceMaxN = 41000;
  p.frontBrakeBias = 0.59;
  p.rollingResistanceN = 130;
  p.frontAxleZM = p.rearAxleZM = 1.35;
  p.wheelRadiusM = 0.35;
  p.track = {
    powerKW: 630,
    frontLiftArea: 1.35,
    rearLiftArea: 1.65,
    frontDropM: 0,
    rearDropM: 0,
    cgHeightM: 0.29,
    bumpStopRate: 290000,
  };
  Object.assign(p.tire, {
    peakMu: 1.62,
    loadSensitivity: 0.011,
    frontGripBias: 0.98,
    refWheelLoadN: 3200,
    slipAnglePlateauStartRad: 0.078,
    lateralStiffness: 1.4,
  });
  Object.assign(p.suspension, {
    restLengthM: 0.19,
    maxTravelM: 0.15,
    springRateNm: 148000,
    bumpDampingNsM: 6300,
    reboundDampingNsM: 7700,
    antiRollFrontNm: 17500,
    antiRollRearNm: 15500,
  });
  Object.assign(p.drivetrain, {
    gearRatios: [3.6, 2.45, 1.82, 1.44, 1.18, 0.98, 0.81],
    finalDriveRatio: 3.6,
    peakTorqueNm: 830,
    maxRpm: 8500,
    upshiftRpm: 8100,
    downshiftRpm: 5200,
    redlineRpm: 8200,
    drivetrainEfficiency: 0.95,
    frontTorqueSplit: 0.47,
    liftOffOversteerFactor: 0.08,
  });
  return p;
}
