import { expect, it } from 'vitest';
import { HeadlessSimulation } from '../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { makeInput } from '../dev/headless/scenarios';
import { tireCue } from '../src/shared/tire-feedback';

it('separates coasting slides and braking from driven-wheel slip, with distinct release thresholds', async () => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  try {
    for (const [input, expected] of [
      [makeInput(0, 0, 1), 'slide'],
      [makeInput(0, 1), 'lock'],
      [makeInput(0, 0, 0, 1), 'lock'],
    ] as const) {
      sim.reset();
      const v = sim.getSnapshot();
      for (let i = 0; i < 700 && v.speedKmh < 50; i++) sim.step(makeInput(0.55));
      const cues = new Set<string>();
      for (let i = 0; i < 120; i++) {
        sim.step(input);
        cues.add(v.tireCue);
      }
      expect(cues).toContain(expected);
    }
    const v = { ...structuredClone(sim.getSnapshot()) };
    v.speedMs = 10;
    v.engineLoad = 1;
    v.brakingLightsOn = false;
    v.slipAngleDeg = 0;
    v.maxGripUtilization = 1;
    v.tireCue = 'quiet';
    for (const w of v.wheels) {
      w.slipRatio = 0;
      w.slipAngleRad = 0;
    }
    const observed = [0.19, 0.21, 0.19, 0.205, 0.17, 0.14].map((r) => {
      v.wheels[0].slipRatio = r;
      return (v.tireCue = tireCue(v, 1));
    });
    expect(observed).toEqual(['scrub', 'spin', 'spin', 'spin', 'spin', 'scrub']);
  } finally {
    sim.dispose();
  }
});
