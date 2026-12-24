import { CircuitDriver } from '../../src/core/competition/driver';
import type { SessionHooks } from '../../src/center-session';
import type { mountainRun } from '../../src/mountain-run';

export function observe(run: Awaited<ReturnType<typeof mountainRun>>, hooks: SessionHooks) {
  const { sim, renderer, step } = hooks;
  const driver = new CircuitDriver(
    run.clock.track,
    41001,
    undefined,
    undefined,
    run.trip ? sim.getPreset() : undefined,
  );
  let start = -1,
    end = -1;
  const v = sim.getSnapshot();
  hooks.step = () => {};
  function drive(distance: number) {
    const cars = [{ state: v, spec: sim.getPreset(), loc: run.clock.loc }];
    let ticks = 0;
    while (!run.done && run.clock.loc.s < run.section.from + distance && ticks++ < 150000) {
      const before = run.clock.loc.s;
      step(driver.drive(cars, 0));
      if (run.trip?.stage === 'braking' && v.gear === -1)
        throw Error('reverse on run-out at ' + v.tick);
      const after = run.clock.loc.s;
      if (before < 0 && after >= 0) start = v.tick - after / (after - before);
      const finish = run.clock.track.length;
      if (before < finish && after >= finish && end < 0)
        end = v.tick - (after - finish) / (after - before);
    }
    renderer.resetVisuals(v);
    hooks.draw(false);
    const guide = renderer.guide;
    return {
      ticks,
      trip: run.trip
        ? {
            stage: run.trip.stage,
            car: sim.getPreset().id,
            seconds: run.time,
            elapsed: end - start,
            at: v.tick,
            gear: v.gear,
            end,
            best: run.trip.best,
            total: run.trip.total,
          }
        : null,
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
      trip: {
        stage: string;
        car: string;
        seconds: number;
        elapsed: number;
        at: number;
        gear: number;
        end: number;
        best: number | null;
        total: number;
      } | null;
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
