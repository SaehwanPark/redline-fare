import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core/simulation';
import { SkillsTest } from '../../src/core/skills-test';
import { CENTER_SEED, skillsLayout } from '../../src/data/skills-course';
import { driveSkills } from './skills-driver';
export async function skillsFrames() {
  const sim = await HeadlessSimulation.create({ layout: skillsLayout(), seed: CENTER_SEED });
  try {
    const test = new SkillsTest(sim);
    const { frames } = driveSkills(test);
    assert(test.passed);
    return frames;
  } finally {
    sim.dispose();
  }
}
