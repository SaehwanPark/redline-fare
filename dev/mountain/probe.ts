import { CircuitDriver } from '../../src/core/competition/driver';
import type { SessionHooks } from '../../src/center-session';
import type { mountainRun } from '../../src/mountain-run';

export function observe(run: Awaited<ReturnType<typeof mountainRun>>, hooks: SessionHooks) {
  const { sim, renderer, step } = hooks;
  const driver = new CircuitDriver(run.clock.track, 41001);
  const v = sim.getSnapshot();
  hooks.step = () => {};
  function drive(distance: number) {
    const cars = [{ state: v, spec: sim.getPreset(), loc: run.clock.loc }];
    let ticks = 0;
    while (!run.done && run.clock.loc.s < run.section.from + distance && ticks++ < 150000)
      step(driver.drive(cars, 0));
    renderer.resetVisuals(v);
    hooks.draw(false);
    const guide = renderer.guide;
    return {
      ticks,
      speed: v.speedKmh,
      wheels: v.groundedWheels,
      entry: run.timer?.entry,
      guide: [guide?.direction, guide?.distance, guide?.targetKmh],
      s: run.clock.loc.s,
      ghost: run.replay?.lap?.time,
      valid: run.clock.valid,
      best: run.clock.best?.time,
      done: run.done,
      fault: run.clock.fault,
    };
  }
  window.mountDrive = drive;
  return hooks;
}
declare global {
  interface Window {
    mountDrive: (distance: number) => {
      ticks: number;
      speed: number;
      wheels: number;
      entry?: number | undefined;
      guide: (number | undefined)[];
      s: number;
      ghost?: number | undefined;
      valid: number;
      best?: number | undefined;
      done: boolean;
      fault: string | null;
    };
  }
}
