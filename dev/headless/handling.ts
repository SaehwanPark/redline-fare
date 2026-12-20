import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import {
  DEFAULT_UPGRADE_LOADOUT,
  UPGRADE_SLOTS,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
  applyUpgradeLoadout,
  type VehicleId,
  type UpgradeLoadout,
  type SurfaceTag,
} from '../../src/shared';
import { makeInput, detectSnapshotAnomalies } from './scenarios';
import { measureComfort } from './comfort';

const seed = 20261219;
const sequence = [
  ['turn', 120, 0.22, 0.25],
  ['reverseSteer', 120, 0.22, -0.3],
  ['exit', 120, 1, -0.18],
  ['lift', 90, 0, -0.18],
  ['limit', 84, 0, 0.92],
] as const;

async function measure(presetId: VehicleId, loadout: UpgradeLoadout, baseSurface: SurfaceTag) {
  const layout = { ...WHITEBOX_TEST_TRACK, baseSurface, surfacePads: [], curbs: [], cones: [] };
  const sim = await HeadlessSimulation.create({ layout, seed, presetId, drivingMode: 'Comfort' });
  const spec = applyUpgradeLoadout(VEHICLE_PRESETS[presetId], loadout);
  sim.loadPreset(spec.preset, false);
  sim.setWetRailGripMult(spec.comfort.wetRailGripMult);
  const v = sim.getSnapshot();
  function approach() {
    sim.teleportToPose(0, 140, 0);
    for (let i = 0; i < 1200 && v.speedMs < 12; i++)
      sim.step(makeInput(Math.min(0.8, Math.max(0.24, (12 - v.speedMs) * 0.6)), 0, 0, 0, false));
    assert(
      Math.abs(v.speedMs - 12) < 0.06 && v.dominantSurface === baseSurface,
      'entry speed or surface',
    );
    return v.speedMs;
  }
  try {
    const entry = approach();
    const phases = sequence.map(([phase, ticks, throttle, steer]) => {
      let peakSlipDeg = 0,
        peakRollRad = 0,
        driveSlip = 0,
        wheelSamples = 0,
        absoluteSlip = 0,
        cappedSamples = 0,
        yawAt100ms = 0,
        peakYaw = 0;
      const u = makeInput(throttle, 0, steer, 0, false);
      for (let i = 0; i < ticks; i++) {
        sim.step(u);
        assert.equal(detectSnapshotAnomalies(v).length, 0);
        assert.equal(v.dominantSurface, baseSurface);
        if (i === 11) yawAt100ms = v.yawRateRadS;
        peakSlipDeg = Math.max(peakSlipDeg, Math.abs(v.slipAngleDeg));
        peakRollRad = Math.max(peakRollRad, Math.abs(v.weightTransfer.rollRad));
        peakYaw = Math.max(peakYaw, Math.abs(v.yawRateRadS));
        for (const wheel of v.wheels) {
          const split = spec.preset.drivetrain.frontTorqueSplit;
          if (wheel.grounded && (wheel.index < 2 ? split > 0 : split < 1)) {
            const slip = Math.abs(wheel.slipRatio);
            driveSlip = Math.max(driveSlip, slip);
            absoluteSlip += slip;
            if (slip >= 1.2 - 1e-6) cappedSamples++;
            wheelSamples++;
          }
        }
      }
      assert(wheelSamples > 0 && Number.isFinite(absoluteSlip));
      return {
        phase,
        speedMs: v.speedMs,
        steerRad: v.wheels[0].steerAngleRad,
        yawRate: v.yawRateRadS,
        yawAt100ms,
        peakYaw,
        peakSlipDeg,
        peakRollRad,
        driveSlip,
        // Peaks often hit the solver's clamp. Report duration and magnitude too.
        meanAbsDriveSlip: absoluteSlip / wheelSamples,
        cappedDriveSlipFraction: cappedSamples / wheelSamples,
        radiusM: Math.abs(v.yawRateRadS) > 0.001 ? v.speedMs / Math.abs(v.yawRateRadS) : null,
      };
    });
    const brakingEntry = approach();
    let absTicks = 0,
      brakingM = 0;
    const brake = makeInput(0, 1, 0);
    for (let i = 0; i < 1200 && v.speedMs > 1; i++) {
      sim.step(brake);
      assert.equal(detectSnapshotAnomalies(v).length, 0);
      assert.equal(v.dominantSurface, baseSurface);
      brakingM += Math.hypot(v.position.x - v.prevPosition.x, v.position.z - v.prevPosition.z);
      if (v.absActive) absTicks++;
    }
    assert(v.speedMs <= 1 && brakingM > 0);
    const gripRatio =
      (spec.preset.tire.peakMu / VEHICLE_PRESETS[presetId].tire.peakMu) *
      spec.comfort.wetRailGripMult;
    assert(Math.abs(gripRatio - [1, 1.034, 1.032][loadout.tires]!) < 1e-6);
    return {
      presetId,
      loadout,
      baseSurface,
      entry,
      phases,
      brakingEntry,
      brakingM,
      absTicks,
      gripRatio,
      comfort: spec.comfort,
    };
  } finally {
    sim.dispose();
  }
}
const results = [];
const deductions: Awaited<ReturnType<typeof measureComfort>>[] = [];
for (const id of VEHICLE_PRESET_ORDER) {
  const setups = [DEFAULT_UPGRADE_LOADOUT];
  for (const slot of UPGRADE_SLOTS)
    for (const tier of [1, 2] as const) setups.push({ ...DEFAULT_UPGRADE_LOADOUT, [slot]: tier });
  for (const setup of setups) {
    deductions.push(await measureComfort(id, setup, seed));
    for (const surface of ['asphalt', 'cobblestone', 'trolley_rail'] as const)
      results.push(await measure(id, setup, surface));
  }
  const rows = deductions.filter((r) => r.presetId === id);
  const stock = rows[0]!;
  for (const [slot, metric] of [
    ['suspension', 'pothole'],
    ['suspension', 'cobbles'],
    ['turbo', 'launch'],
    ['brakes', 'braking'],
  ] as const) {
    const one = rows.find((r) => r.upgrades[slot] === 1)!;
    const two = rows.find((r) => r.upgrades[slot] === 2)!;
    assert(
      stock[metric] < one[metric] && one[metric] < two[metric],
      id + ' ' + metric + ' ' + [stock[metric], one[metric], two[metric]].join(','),
    );
  }
}
mkdirSync('artifacts', { recursive: true });
writeFileSync(
  'artifacts/handling.json',
  JSON.stringify({ seed, sequence, results, deductions }, null, 2),
);
console.table(
  results
    .filter((r) => r.baseSurface === 'asphalt' && r.loadout === DEFAULT_UPGRADE_LOADOUT)
    .map((r) => ({
      id: r.presetId,
      radius: r.phases[0]?.radiusM,
      exit: r.phases[2]?.speedMs,
      liftYaw: r.phases[3]?.peakYaw,
      brakingM: r.brakingM,
      absTicks: r.absTicks,
    })),
);
console.log(results.length, 'runs');
