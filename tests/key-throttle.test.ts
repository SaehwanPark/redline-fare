import { expect, it, vi, afterEach } from 'vitest';
import { InputAdapter } from '../src/input/input-adapter';
import { makeInput } from '../dev/headless/scenarios';
import { CURB_STOP_THROTTLE_CANCEL_THRESHOLD } from '../src/dispatch/curb-stop';
afterEach(() => vi.unstubAllGlobals());
it('ramps by physics tick and releases immediately across focus and pedal changes', () => {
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
    adapter.advancePedal(frame);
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
    for (let i = 1; i < 48; i++) adapter.advancePedal(frame);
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
