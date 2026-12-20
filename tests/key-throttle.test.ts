import { expect, it, vi, afterEach } from 'vitest';
import { HeadlessSimulation } from '../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { keyThrottle } from '../src/input/key-throttle';
import { InputAdapter } from '../src/input/input-adapter';
import { makeInput } from '../dev/headless/scenarios';
import { CURB_STOP_THROTTLE_CANCEL_THRESHOLD } from '../src/dispatch/curb-stop';
afterEach(() => vi.unstubAllGlobals());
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
    adapter.advancePedal(frame, v);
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
    for (let i = 1; i < 120; i++) adapter.advancePedal(frame, v);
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
