import assert from 'node:assert/strict';
import { RoadExam } from '../../src/core/road-exam';
import { HeadlessSimulation } from '../../src/core/simulation';
import { SkillsTest } from '../../src/core/skills-test';
import { CENTER_SEED, skillsLayout } from '../../src/data/skills-course';
import { keyThrottle } from '../../src/input/key-throttle';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { clamp } from '../../src/shared/math';
import { applyMouseSteerCurve } from '../../src/shared/mouse-curve';
import { skillsCommand } from './skills-driver';
import { roadCommand } from './road-driver';
import { makeInput } from './scenarios';

export interface MouseFrame {
  dx: number;
  key: string;
}

// Convert the desired steering angle back to integer device motion, then
// integrate that motion before feeding the stock nonlinear curve to physics.
function record(sim: HeadlessSimulation, exam: SkillsTest | RoadExam) {
  const { mouseSteerSensitivity: s, mouseSteerExponent: e } = sim.getPreset().assist;
  const frames: MouseFrame[] = [];
  let axis = 0,
    held = 0;
  const sensitivity = DEFAULT_SETTINGS.mouse / 100;
  const scale = 0.0024 * sensitivity;
  while (!exam.passed && !exam.fault && frames.length < 6000) {
    const command =
      exam instanceof SkillsTest ? skillsCommand(exam, false) : roadCommand(exam, false);
    const target = command.turn;
    const desired = (-Math.sign(target) * Math.abs(target) ** (1 / e)) / s;
    const dx = Math.round((desired - axis) / scale);
    axis = clamp(axis + dx * 0.0024 * sensitivity, -1, 1);
    const { gas, brake } = command;
    const input = makeInput(0, Number(brake), applyMouseSteerCurve(-axis, s, e), 0, false);
    frames.push({ dx, key: brake ? 'S' : gas ? 'W' : '' });
    for (let i = 0; i < 6; i++) {
      held = gas && !brake ? held + 1 : 0;
      input.throttle = keyThrottle(held);
      exam.step(input);
    }
  }
  assert(exam.passed, 'Mouse course failed at ' + exam.fault);
  assert.equal(sim.getPoseRevision(), 0);
  return { score: exam.score, frames };
}

export async function mouseRecording() {
  const sim = await HeadlessSimulation.create({ layout: skillsLayout(), seed: CENTER_SEED });
  try {
    const skills = record(sim, new SkillsTest(sim));
    const exam = await RoadExam.create();
    try {
      exam.accept();
      return { skills, road: record(exam.city.sim, exam) };
    } finally {
      exam.city.dispose();
    }
  } finally {
    sim.dispose();
  }
}
