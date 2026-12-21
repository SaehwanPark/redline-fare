import assert from 'node:assert/strict';
import { CENTER_SEED, skillsLayout } from '../../src/data/skills-course';
import { HeadlessSimulation } from '../../src/core/simulation';
import { SkillsTest } from '../../src/core/skills-test';
import { driveSkills } from './skills-driver';
import { makeInput } from './scenarios';

for (const digital of [true, false]) {
  const sim = await HeadlessSimulation.create({ seed: CENTER_SEED, layout: skillsLayout() });
  const test = new SkillsTest(sim);
  try {
    const v = sim.getSnapshot();
    const { surfaces, frames } = driveSkills(test, digital);
    console.log({
      digital,
      section: test.section,
      index: test.index,
      score: test.score,
      time: test.elapsed,
      fault: test.fault,
      x: v.position.x,
      z: v.position.z,
      kmh: v.speedKmh,
      surfaces,
      frames: frames.length,
    });
    assert(test.passed);
    assert.equal(surfaces.size, 3);
    assert.equal(sim.getPoseRevision(), 0);
    test.restart();
    for (let i = 0; i < 1000 && !test.fault; i++) test.step(makeInput(1));
    assert(test.fault);
    const failed = test.section;
    test.restart();
    assert.equal(test.section, failed);
    driveSkills(test, digital);
    assert(test.passed);
  } finally {
    sim.dispose();
  }
}
