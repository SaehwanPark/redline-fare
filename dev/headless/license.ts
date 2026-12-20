import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { SkillsTest } from '../../src/core/skills-test';
import { RoadExam, checkpoints } from '../../src/core/road-exam';
import { firstRide, newShift } from './first-ride';
import { CENTER_SEED, skillsLayout } from '../../src/data/skills-course';
import { ProgressionStore, SAVE_KEY } from '../../src/progression-store';
import { decodeBackup, encodeBackup } from '../../src/shared/save-backup';
import { driveSkills } from './skills-driver';
import { collisionFrames, driveRoad } from './road-driver';
import { makePilot } from './route-driver';
import { detectSnapshotAnomalies, makeInput } from './scenarios';
import { sourceRevision } from './revision';

const data = new Map<string, string>();
const open = () =>
  new ProgressionStore(() => ({
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  }));
const store = open();
const learner = store.load();
assert.equal(learner.license, 'learner');
assert.equal(store.completeExam(learner, 'road'), learner);
const sim = await HeadlessSimulation.create({
  seed: CENTER_SEED,
  layout: skillsLayout(),
  presetId: 'ff_compact',
  drivingMode: 'Comfort',
});
const skills = new SkillsTest(sim);
try {
  for (let i = 0; i < 1200 && !skills.fault; i++) skills.step(makeInput(1));
  assert.equal(skills.fault, 'fast');
  assert(!skills.passed && !data.has(SAVE_KEY));
  const section = skills.section;
  skills.restart();
  assert.equal(skills.section, section);
  driveSkills(skills);
  assert(skills.passed);
  assert.deepEqual(store.completeExam(learner, 'skills'), { ...learner, license: 'skills' });
} finally {
  sim.dispose();
}

const next = open();
const eligible = next.load();
assert.equal(eligible.license, 'skills');
const exam = await RoadExam.create();
let settlements = 0;
exam.city.sim.eventBus.subscribe((e) => {
  if (e.type === 'settlement') settlements++;
});
try {
  exam.accept();
  collisionFrames(exam);
  assert.equal(exam.fault, 'collision');
  assert.equal(exam.count, 2);
  assert(!exam.passed);
  assert.deepEqual(open().load(), eligible);
  exam.restart();
  assert.equal(exam.count, 2);
  driveRoad(exam);
  assert(exam.passed);
  assert.equal(exam.count, checkpoints.length);
  assert.equal(settlements, 0);
  assert.deepEqual(next.completeExam(eligible, 'road'), { ...learner, license: 'issued' });
} finally {
  exam.city.dispose();
}

// Import the earned license into a fresh store and make a real first trip from spawn.
const backup = await decodeBackup(await encodeBackup(open().load()));
assert(backup.ok && backup.progress.license === 'issued');
data.clear();
const restored = open();
restored.load();
assert.equal(restored.restore(backup.progress), null);
const issued = restored.load();
assert.deepEqual(issued, backup.progress);
const city = await newShift(issued);
try {
  city.sim.eventBus.subscribe((e) => {
    if (e.type === 'settlement') {
      settlements++;
      restored.save(city.getProgression());
    }
  });
  const offer = firstRide(city);
  const pilot = makePilot([]);
  const v = city.getVehicleSnapshot();
  while (v.tick < 600 * 120 && city.dispatch.getPhase() !== 'settled') {
    city.step(pilot(city));
    assert.equal(detectSnapshotAnomalies(v).length, 0);
  }
  const report = city.dispatch.getSnapshot().lastSettlement;
  assert(report && report.callId === offer.callId);
  assert.equal(settlements, 1);
  assert.equal(city.sim.getPoseRevision(), 0);
  const saved = open().load();
  assert.deepEqual(saved, city.getProgression());
  assert.equal(saved.completedCalls, 1);
  assert.equal(saved.wallet, report.totalPayout);
  assert.equal(saved.license, 'issued');
  const result = {
    commit: sourceRevision(),
    seed: CENTER_SEED,
    skills: skills.score,
    road: exam.score,
    failures: ['fast', 'collision'],
    checkpoints: exam.count,
    settlements,
    offer,
    report,
    ticks: v.tick,
    saved,
  };
  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/license.json', JSON.stringify(result, null, 2) + '\n');
  console.log(
    'Skills',
    skills.score,
    'Road',
    exam.score,
    'First trip',
    v.tick,
    'ticks',
    saved.wallet,
    'USD',
  );
} finally {
  city.dispose();
}
