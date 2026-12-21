import { expect, it, vi } from 'vitest';
import { makeInput } from '../dev/headless/scenarios';
import { InputAdapter } from '../src/input/input-adapter';
import { HeadlessSimulation } from '../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../src/data/whitebox-track';
import { MouseSteering } from '../src/input/mouse-steering';

function tick(axis: MouseSteering, ticks: number) {
  for (let i = 0; i < ticks; i++) axis.advance();
  return axis.position;
}

it.each([-1, 1])('returns from lock without crossing zero, direction %i', (direction) => {
  const axis = new MouseSteering();
  axis.move(direction * 600, 0.75);
  expect(tick(axis, 6)).toBe(direction);
  for (let i = 0; i < 90; i++) {
    const previous = direction * axis.position;
    axis.move(0, 0.75); // vertical motion
    axis.advance();
    expect(direction * axis.position).toBeLessThanOrEqual(previous);
    expect(direction * axis.position).toBeGreaterThanOrEqual(0);
  }
  expect(axis.position).toBe(0);
});

it('distinguishes a nudge back from continued motion and a deliberate turn through centre', () => {
  const idle = new MouseSteering();
  const nudged = new MouseSteering();
  for (const axis of [idle, nudged]) axis.move(300, 0.75);
  nudged.move(-3, 0.75);
  expect(tick(nudged, 6)).toBeLessThan(tick(idle, 6) * 0.5);
  expect(tick(nudged, 6)).toBe(0);
  expect(tick(idle, 6)).toBeGreaterThan(0.2);
  idle.move(-600, 0.75);
  const left = idle.position;
  expect(left).toBeLessThan(-0.5);
  expect(tick(idle, 6)).toBe(left);
  idle.move(3, 0.75);
  tick(idle, 3);
  idle.move(-20, 0.75);
  const renewed = idle.position;
  expect(tick(idle, 6)).toBe(renewed);
  idle.reset();
  expect(tick(idle, 1)).toBe(0);
});

it.each([-1, 1])('keeps unwinding during a slow continuous return, direction %i', (direction) => {
  const axis = new MouseSteering();
  axis.move(direction * 300, 0.75);
  for (let i = 0; i < 8 && axis.position; i++) {
    axis.move(-direction, 0.75);
    axis.advance();
    expect(axis.position * direction).toBeGreaterThanOrEqual(0);
  }
  expect(axis.position).toBe(0);
});

it('uses the same return at 20 and 120 Hz, including during a pad override', async ({
  onTestFinished,
}) => {
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  const target = new EventTarget();
  const pad = { connected: true, axes: [0], buttons: [] };
  vi.stubGlobal('window', target);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('navigator', { getGamepads: () => [pad] });
  const adapter = new InputAdapter(target as HTMLElement);
  onTestFinished(() => {
    adapter.dispose();
    sim.dispose();
    vi.unstubAllGlobals();
  });
  const frame = makeInput();
  function sample(ticks: number, padSteer: number) {
    adapter.setScheme('mouse_steer');
    pad.axes[0] = padSteer;
    target.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0, buttons: 1 }));
    target.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 250, buttons: 1 }));
    const positions = [];
    for (let i = 0; i < 120; i++) {
      if (i % ticks === 0) adapter.readInto(frame, ticks / 120);
      adapter.advanceTick(frame, sim.getSnapshot());
      positions.push(frame.mouseSteerNorm);
      if (padSteer) expect(frame.steer).toBe(1);
      else expect(frame.steer).toBeLessThanOrEqual(0);
    }
    return positions;
  }
  const slow = sample(6, 0);
  expect(slow[0]).toBeCloseTo(0.6);
  expect(slow[119]).toBe(0);
  expect(sample(1, 0)).toEqual(slow);
  expect(sample(6, -1)).toEqual(slow);
});
