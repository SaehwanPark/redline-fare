import { HeadlessSimulation } from '../../src/core';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { FIXED_DT, type RawInputFrame } from '../../src/shared';

const NEUTRAL_INPUT: RawInputFrame = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  mouseSteerNorm: 0,
  freelookYaw: 0,
  freelookPitch: 0,
  isDigitalSteer: true,
  gearShiftRequest: 0,
};

async function main(): Promise<void> {
  const sim = await HeadlessSimulation.create({
    layout: WHITEBOX_TEST_TRACK,
    seed: 1001,
    presetId: 'ff_compact',
    drivingMode: 'Comfort',
  });

  const initialBoxY = sim.getSnapshot().testBoxPosition.y;
  const ticks = 360; // 3.0 seconds at 120Hz
  const startMs = performance.now();
  for (let i = 0; i < ticks; i += 1) {
    sim.step(NEUTRAL_INPUT, FIXED_DT);
  }
  const elapsedMs = performance.now() - startMs;
  const snap = sim.getSnapshot();

  const boxSettled =
    Number.isFinite(snap.testBoxPosition.y) &&
    snap.testBoxPosition.y < initialBoxY - 3.5 &&
    snap.testBoxPosition.y > 0.3 &&
    snap.testBoxPosition.y < 0.75;
  const carStable =
    Number.isFinite(snap.position.y) &&
    snap.groundedWheels === 4 &&
    snap.uprightDot > 0.99 &&
    snap.speedKmh < 0.5;

  console.log(
    JSON.stringify(
      {
        status: boxSettled && carStable ? 'PASS' : 'FAIL',
        ticks,
        simTimeSec: Number(snap.simTimeSec.toFixed(3)),
        wallMs: Number(elapsedMs.toFixed(2)),
        testBox: {
          initialY: initialBoxY,
          finalY: Number(snap.testBoxPosition.y.toFixed(4)),
          settled: boxSettled,
        },
        vehicle: {
          positionY: Number(snap.position.y.toFixed(4)),
          groundedWheels: snap.groundedWheels,
          uprightDot: Number(snap.uprightDot.toFixed(4)),
          speedKmh: Number(snap.speedKmh.toFixed(3)),
          stable: carStable,
        },
      },
      null,
      2,
    ),
  );

  sim.dispose();
  if (!boxSettled || !carStable) {
    process.exit(1);
  }
}

void main();
