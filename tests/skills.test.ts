import { expect, it } from 'vitest';
import { grade, SkillsTest } from '../src/core/skills-test';
import { CENTER_SEED, skillsLayout } from '../src/data/skills-course';
import { HeadlessSimulation } from '../src/core/simulation';
import { makeInput } from '../dev/headless/scenarios';

it('requires every gate, rolls back the current section and keeps exact grade boundaries', async () => {
  expect([100, 95, 94, 85, 84, 70, 69, 60, 59].map(grade)).toEqual([
    'S',
    'S',
    'A',
    'A',
    'B',
    'B',
    'C',
    'C',
    'F',
  ]);
  const sim = await HeadlessSimulation.create({ layout: skillsLayout(), seed: CENTER_SEED });
  try {
    const test = new SkillsTest(sim);
    for (let i = 0; i < 2; i++) {
      for (let k = 0; k < 1200 && !test.fault; k++) test.step(makeInput(1));
      expect(test.fault).toBe('fast');
      expect(test.score).toBe(94);
      test.restart();
      expect(test.score).toBe(100);
    }
    expect(test.retries).toBe(2);
    sim.teleportToPose(-280, -331, Math.PI / 2);
    test.step(makeInput());
    expect(test.fault).toBe('miss');
    expect(test.passed).toBe(false);
    const slalom = new SkillsTest(sim, 'slalom');
    for (let i = 0; i < 1800 && !slalom.fault; i++) slalom.step(makeInput(0.25));
    expect(slalom.fault).toBe('miss');
    expect(slalom.passed).toBe(false);
  } finally {
    sim.dispose();
  }
});
