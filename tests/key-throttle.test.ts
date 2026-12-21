import { expect, it, vi, afterEach } from 'vitest';
import { HeadlessSimulation } from '../src/core/simulation';
import { CENTER_SEED, skillsLayout, start } from '../src/data/skills-course';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { keyThrottle } from '../src/input/key-throttle';
import { InputAdapter } from '../src/input/input-adapter';
import { makeInput } from '../dev/headless/scenarios';
import { CURB_STOP_THROTTLE_CANCEL_THRESHOLD } from '../src/dispatch/curb-stop';
afterEach(() => vi.unstubAllGlobals());

it('eases back into drive while moving, then follows the lightest driven tire through a bend', async ({
  onTestFinished,
}) => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  onTestFinished(() => sim.dispose());
  const v = {
    ...sim.getSnapshot(),
    forwardSpeedMs: 20,
    tractionThrottle: 1,
    wheelThrottleLimit: 1.5,
  };
  let pedal = keyThrottle(0, v, 0);
  expect(pedal).toBeCloseTo(0.1);
  for (let i = 1; i < 15; i++) pedal = keyThrottle(pedal, v, 0);
  expect(pedal).toBeGreaterThan(0.25);
  expect(pedal).toBeLessThan(0.3);
  for (let i = 15; i < 120; i++) pedal = keyThrottle(pedal, v, 0);
  expect(pedal).toBe(1);
  v.wheelThrottleLimit = 0.48;
  for (let i = 0; i < 60; i++) pedal = keyThrottle(pedal, v, 0.6);
  expect(pedal).toBeGreaterThan(0.35);
  expect(pedal).toBeLessThan(v.wheelThrottleLimit);
  v.autoStopActive = true;
  expect(keyThrottle(0, v, 0)).toBeGreaterThanOrEqual(CURB_STOP_THROTTLE_CANCEL_THRESHOLD);
});

it('carries a held accelerator through a real corner without a lift or a second keypress', async ({
  onTestFinished,
}) => {
  const sim = await HeadlessSimulation.create({
    layout: { ...WHITEBOX_TEST_TRACK, curbs: [], cones: [], surfacePads: [] },
    presetId: 'ff_compact',
    drivingMode: 'Comfort',
    seed: 20261219,
  });
  onTestFinished(() => sim.dispose());
  const v = sim.getSnapshot();
  let pedal = 0;
  function drive(ticks: number, steer: number) {
    for (let i = 0; i < ticks; i++) {
      pedal = keyThrottle(pedal, v, steer);
      sim.step(makeInput(pedal, 0, steer, 0, true));
      if (v.tireCue !== 'quiet') throw Error(v.tireCue + ' at tick ' + v.tick);
    }
    return pedal;
  }
  for (let i = 0; i < 120; i++) sim.step(makeInput());
  const entry = drive(399, 0);
  expect(v.speedKmh).toBeGreaterThan(49);
  expect(entry).toBeGreaterThan(0.5);
  expect(entry).toBeLessThan(0.75);
  const turning = drive(12, 1);
  expect(turning).toBeLessThan(entry - 0.03);
  expect(turning).toBeGreaterThan(entry * 0.75);
  drive(138, 1);
  expect(Math.abs(v.weightTransfer.latG)).toBeGreaterThan(0.7);
  expect(drive(60, 0)).toBeGreaterThan(entry);
  expect(drive(48, 0)).toBeGreaterThan(0.95);
  expect(v.speedKmh).toBeGreaterThan(58);
  expect(v.totalCollisions).toBe(0);
});

it('backs off under load before 70 km/h and returns to full gas in third on a single press', async ({
  onTestFinished,
}) => {
  const sim = await HeadlessSimulation.create({
    layout: { ...WHITEBOX_TEST_TRACK, curbs: [], cones: [], surfacePads: [] },
    presetId: 'ff_compact',
    drivingMode: 'Comfort',
    seed: 20261219,
  });
  onTestFinished(() => sim.dispose());
  const v = sim.getSnapshot();
  const input = makeInput();
  for (let i = 0; i < 120; i++) sim.step(input);
  let second = 0,
    third = 0,
    peakSlip = 0;
  for (let i = 0; i < 960; i++) {
    input.throttle = keyThrottle(input.throttle, v, 0);
    sim.step(input);
    if (v.tireCue !== 'quiet' || v.tcsActive) throw Error('Grip lost at tick ' + v.tick);
    if (v.gear === 2 && v.speedKmh >= 68 && v.speedKmh < 70) second = input.throttle;
    if (v.gear === 3 && v.speedKmh >= 95) third = input.throttle;
    if (v.speedKmh > 65.5) for (const w of v.wheels) peakSlip = Math.max(peakSlip, w.slipRatio);
  }
  expect(second).toBeGreaterThan(0.9);
  expect(second).toBeLessThan(0.98);
  expect(third).toBe(1);
  expect(peakSlip).toBeLessThan(sim.getPreset().tire.slipRatioPlateauStart);
  expect(v.speedKmh).toBeGreaterThan(100);
  expect(v.totalCollisions).toBe(0);
});

it.for([124, 1800])(
  'stays straight on the cobbled practice lane after waiting %i ticks at rest',
  async (wait, { onTestFinished }) => {
    const sim = await HeadlessSimulation.create({
      layout: skillsLayout('cobblestone'),
      presetId: 'ff_compact',
      drivingMode: 'Comfort',
      seed: CENTER_SEED,
    });
    onTestFinished(() => sim.dispose());
    const v = sim.getSnapshot();
    const input = makeInput();
    for (let i = 0; i < wait; i++) sim.step(input);
    let offset = 0;
    for (let i = 0; i < 16 * 120; i++) {
      input.throttle = keyThrottle(input.throttle, v, 0);
      sim.step(input);
      offset = Math.max(offset, Math.abs(v.position.x - start.x));
      if (v.tireCue !== 'quiet') throw Error(v.tireCue + ' at tick ' + v.tick);
    }
    expect(v.speedKmh).toBeGreaterThan(125);
    expect(offset).toBeLessThan(0.5);
    expect(v.totalCollisions).toBe(0);
  },
);

it('ramps by physics tick and releases immediately across focus and pedal changes', async ({
  onTestFinished,
}) => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  onTestFinished(() => sim.dispose());
  const v = sim.getSnapshot();
  const target = new EventTarget();
  const keys = (code: string, type = 'keydown', repeat = false) =>
    target.dispatchEvent(Object.assign(new Event(type), { code, repeat }));
  let trigger = 0;
  vi.stubGlobal('window', target);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('navigator', {
    getGamepads: () => [{ connected: true, axes: [], buttons: { 7: { value: trigger } } }],
  });
  const adapter = new InputAdapter(document as unknown as HTMLElement);
  const frame = makeInput();
  function tick() {
    adapter.readInto(frame, 1 / 60);
    adapter.advanceTick(frame, v);
    return frame.throttle;
  }
  for (const scheme of ['keyboard', 'mouse_steer'] as const) {
    adapter.setScheme(scheme);
    keys('KeyW');
    const tap = tick();
    expect(tap).toBeGreaterThanOrEqual(CURB_STOP_THROTTLE_CANCEL_THRESHOLD);
    expect(tap).toBeLessThan(0.2);
    expect(tick()).toBeGreaterThan(tap);
    keys('KeyW', 'keyup');
    keys('ArrowUp');
    expect(tick()).toBe(tap);
    for (let i = 1; i < 120; i++) adapter.advanceTick(frame, v);
    expect(frame.throttle).toBe(1);
    keys('KeyS');
    expect(tick()).toBe(0);
    keys('KeyS', 'keyup');
    expect(tick()).toBe(tap);
    target.dispatchEvent(new Event('blur'));
    expect(tick()).toBe(0);
    keys('KeyW');
    tick();
    adapter.suspend();
    keys('KeyW', 'keydown', true);
    expect(tick()).toBe(0);
    trigger = 0.413;
    expect(tick()).toBe(trigger);
    trigger = 0;
  }
  adapter.dispose();
});

it('meters a held key at loaded wheels, feeds power back on exit and filters bumps', async ({
  onTestFinished,
}) => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  onTestFinished(() => sim.dispose());
  const v = { ...sim.getSnapshot(), forwardSpeedMs: 14, tractionThrottle: 0.65 };
  const straight = keyThrottle(0.65, v, 0);
  const left = keyThrottle(straight, v, 1);
  const right = keyThrottle(straight, v, -1);
  expect(left).toBe(right);
  expect(left).toBeLessThan(straight);
  v.weightTransfer.latG = 0.92;
  expect(keyThrottle(straight, v, 0)).toBeLessThan(left);
  v.weightTransfer.latG = 0;
  expect(keyThrottle(left, v, 0)).toBeGreaterThan(left);
  v.tractionThrottle = 0.7;
  const smooth = keyThrottle(straight, v, 0);
  v.dominantSurface = 'cobblestone';
  expect(keyThrottle(straight, v, 0)).toBeLessThan(smooth);
  v.tractionThrottle = 0.25;
  let pedal = straight;
  for (let i = 0; i < 120; i++) {
    const next = keyThrottle(pedal, v, 0);
    expect(next).toBeGreaterThanOrEqual(pedal - 0.04);
    expect(next).toBeLessThanOrEqual(pedal);
    pedal = next;
  }
  expect(pedal).toBeCloseTo(0.25, 2);
});
