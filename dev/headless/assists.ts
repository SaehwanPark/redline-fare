import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { DRIVING_MODE_ORDER, VEHICLE_PRESET_ORDER } from '../../src/shared';
import { STOCK_ASSISTS, type DriverAssists } from '../../src/shared/driver-settings';
import { makeInput } from './scenarios';

const seed = 20261219;
const sim = await HeadlessSimulation.create({
  layout: {
    ...WHITEBOX_TEST_TRACK,
    halfExtentM: 1000,
    curbs: [],
    walls: [],
    surfacePads: [],
    cones: [],
  },
  seed,
});
const v = sim.getSnapshot();
function run(assists: DriverAssists) {
  sim.reset(seed);
  sim.teleportToPose(0, 700, 0);
  for (let i = 0; i < 3500 && v.speedKmh < 90; i++) sim.step(makeInput(1));
  assert(v.speedKmh >= 90);
  let initial = 0,
    peakCounter = 0,
    peakSlip = 0;
  for (let i = 0; i < 360; i++) {
    const input = makeInput(0.22, 0, i < 65 ? 1 : i < 130 ? -1 : 0, i < 65 ? 0.6 : 0, false);
    input.assists = assists;
    sim.step(input);
    if (i === 5) initial = v.steeringAngleRad;
    peakCounter = Math.max(peakCounter, Math.abs(v.countersteerRad));
    peakSlip = Math.max(peakSlip, Math.abs(v.slipAngleDeg));
    assert(v.uprightDot > 0.9 && Number.isFinite(v.speedKmh));
  }
  return { initial, peakCounter, peakSlip, x: v.position.x };
}
try {
  for (const id of VEHICLE_PRESET_ORDER) {
    sim.setPresetById(id);
    for (const mode of DRIVING_MODE_ORDER) {
      sim.setDrivingMode(mode);
      const stock = run(STOCK_ASSISTS);
      const slow = run({ ...STOCK_ASSISTS, response: 50 });
      const manual = run({ ...STOCK_ASSISTS, countersteer: 0 });
      const loose = run({ ...STOCK_ASSISTS, stability: 0 });
      assert(slow.initial < stock.initial && slow.initial > 0);
      assert(stock.peakCounter > 0 && Math.abs(manual.x - stock.x) > 0.001);
      assert(Math.abs(loose.x - stock.x) > 0.001);
      assert.equal(v.presetId, id);
      assert.equal(v.drivingMode, mode);
      console.log(
        id,
        mode,
        stock.initial,
        slow.initial,
        stock.peakCounter,
        manual.peakCounter,
        stock.peakSlip,
        loose.peakSlip,
      );
    }
  }
} finally {
  sim.dispose();
}
