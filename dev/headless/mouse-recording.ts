import assert from 'node:assert/strict';
import { RoadExam } from '../../src/core/road-exam';
import { HeadlessSimulation } from '../../src/core/simulation';
import { SkillsTest } from '../../src/core/skills-test';
import { CENTER_SEED, skillsLayout } from '../../src/data/skills-course';
import { keyThrottle } from '../../src/input/key-throttle';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { MouseSteering, MOUSE_STEP } from '../../src/input/mouse-steering';
import { applyMouseSteerCurve } from '../../src/shared/mouse-curve';
import { skillsCommand } from './skills-driver';
import { roadCommand } from './road-driver';
import { detectSnapshotAnomalies, makeInput } from './scenarios';
import { firstRide, newShift } from './first-ride';
import { driveInTraffic } from './route-driver';
import { createInitialProgression } from '../../src/shared/progression';
import type { RawInputFrame } from '../../src/shared/types';

export interface MouseFrame {
  dx: number;
  key: string;
}

// Convert the desired steering angle back to integer device motion, then
// integrate that motion before feeding the stock nonlinear curve to physics.
function mouse(sim: HeadlessSimulation, step: (input: RawInputFrame) => void) {
  const { mouseSteerSensitivity: s, mouseSteerExponent: e } = sim.getPreset().assist;
  const frames: MouseFrame[] = [];
  const axis = new MouseSteering();
  let pedal = 0;
  const sensitivity = DEFAULT_SETTINGS.mouse / 100;
  const scale = MOUSE_STEP * sensitivity;
  function advance({ turn, gas, brake }: { turn: number; gas: boolean; brake: boolean }) {
    const desired = (-Math.sign(turn) * Math.abs(turn) ** (1 / e)) / s;
    const dx = Math.round((desired - axis.position) / scale);
    axis.move(dx, sensitivity);
    const input = makeInput(0, Number(brake), 0, 0, false);
    frames.push({ dx, key: brake ? 'S' : gas ? 'W' : '' });
    for (let i = 0; i < 6; i++) {
      axis.advance();
      input.mouseSteerNorm = axis.position;
      input.steer = applyMouseSteerCurve(-axis.position, s, e);
      pedal = gas && !brake ? keyThrottle(pedal, sim.getSnapshot(), input.steer) : 0;
      input.throttle = pedal;
      step(input);
    }
  }
  return { frames, advance };
}

function record(sim: HeadlessSimulation, exam: SkillsTest | RoadExam) {
  const { frames, advance } = mouse(sim, (input) => exam.step(input));
  while (!exam.passed && !exam.fault && frames.length < 6000) {
    advance(exam instanceof SkillsTest ? skillsCommand(exam, false) : roadCommand(exam, false));
  }
  assert(exam.passed, 'Mouse course failed at ' + exam.fault);
  assert.equal(sim.getPoseRevision(), 0);
  return { score: exam.score, frames };
}

async function firstTrip() {
  const city = await newShift({ ...createInitialProgression(), license: 'issued' });
  try {
    const offer = firstRide(city);
    const { frames, advance } = mouse(city.sim, (input) => {
      city.step(input);
      assert.equal(detectSnapshotAnomalies(city.getVehicleSnapshot()).length, 0);
    });
    while (city.dispatch.getPhase() !== 'settled' && frames.length < 12000) {
      const u = driveInTraffic(city);
      advance({ turn: u.steer, gas: u.throttle > 0.1, brake: u.brake > 0.05 });
    }
    const report = city.dispatch.getSnapshot().lastSettlement;
    assert(report && report.callId === offer.callId);
    assert.equal(city.getProgression().completedCalls, 1);
    assert.equal(city.getProgression().wallet, report.totalPayout);
    assert.equal(city.sim.getPoseRevision(), 0);
    frames[0]!.key += 'F';
    return { offer, frames, report, progression: city.getProgression() };
  } finally {
    city.dispose();
  }
}

export async function mouseRecording() {
  const trip = await firstTrip();
  const sim = await HeadlessSimulation.create({ layout: skillsLayout(), seed: CENTER_SEED });
  try {
    const skills = record(sim, new SkillsTest(sim));
    const exam = await RoadExam.create();
    try {
      exam.accept();
      return { trip, skills, road: record(exam.city.sim, exam) };
    } finally {
      exam.city.dispose();
    }
  } finally {
    sim.dispose();
  }
}
