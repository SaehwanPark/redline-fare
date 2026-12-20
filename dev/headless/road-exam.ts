import { RoadExam, roadDistance, checkpoints } from '../../src/core/road-exam';
import { driveRoad } from './road-driver';
import { makeInput } from './scenarios';
import assert from 'node:assert/strict';
const exam = await RoadExam.create();
const city = exam.city,
  v = city.getVehicleSnapshot();
const initial = city.getProgression();
let settlements = 0;
city.sim.eventBus.subscribe((e) => {
  if (e.type === 'settlement') settlements++;
});
try {
  exam.accept();
  const { frames, waiting } = driveRoad(exam);
  console.log(
    roadDistance,
    v.simTimeSec,
    exam.score,
    exam.passed,
    exam.count,
    exam.fault,
    v.position,
    frames.length,
    waiting,
  );
  assert(exam.passed && waiting > 0);
  assert.equal(exam.count, checkpoints.length);
  assert.equal(city.sim.getPoseRevision(), 0);
  assert.equal(initial, city.getProgression());
  exam.restart();
  driveRoad(exam, 1);
  for (let i = 0; i < 1200 && !exam.fault; i++) {
    exam.step(makeInput(v.speedKmh < 32 ? 0.4 : 0));
    if (exam.returning) break;
  }
  console.log(
    'detour',
    exam.count,
    v.position,
    exam.returning,
    exam.fault,
    city.navigation.getTargetAnchor()?.id,
  );
  assert(exam.returning && !exam.passed);
  exam.restart();
  driveRoad(exam);
  console.log('resume', exam.count, v.position, exam.passed, exam.fault);
  assert(exam.passed);
  exam.restart();
  driveRoad(exam, 2);
  for (let i = 0; i < 900 && !exam.fault; i++) exam.step(makeInput(1, 0, 1));
  console.log('impact', v.totalCollisions, v.lastImpulseNs, exam.count, v.position, exam.fault);
  assert.equal(exam.fault, 'collision');
  exam.restart();
  driveRoad(exam);
  assert(exam.passed);
  exam.restart();
  for (let i = 0; i < 3600; i++) exam.step(makeInput());
  assert.equal(exam.score, 100);
  assert.equal(city.traffic.getTimeOfDay(), 'midday');
  assert(city.traffic.getSummary().activeNpcCount <= 12);
  assert.equal(city.traffic.getActiveTroubles().length, 0);
  exam.restart();
  driveRoad(exam, 1);
  const anchor = city.dispatch.getActiveDropoffAnchor()!;
  city.sim.teleportToPose(anchor.pos.x, anchor.pos.z, anchor.yawRad);
  for (let i = 0; i < 360 && !exam.fault; i++) exam.step(makeInput());
  assert.equal(exam.fault, 'route');
  assert.equal(exam.passed, false);
  assert.equal(settlements, 0);
  assert.equal(city.dispatch.getSnapshot().wallet, 0);
  assert.deepEqual(city.getProgression(), initial);
} finally {
  city.dispose();
}
