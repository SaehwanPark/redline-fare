import { Driver } from './driver';
import type { SessionHooks } from '../../src/center-session';
import type { LapClock } from '../../src/shared/circuit/timing';

export function attach(hooks: SessionHooks, get: () => LapClock) {
  const sim = hooks.sim,
    v = sim.getSnapshot(),
    renderer = hooks.renderer;
  const driver = new Driver(get().track, sim.getPreset(), 71);
  const step = hooks.step;
  hooks.step = () => {};
  window.circuitProbe = {
    drive(lap: number, distance: number) {
      const c = get(),
        limit = v.tick + Math.ceil(c.track.length * 30);
      while ((c.lap < lap || (c.lap === lap && c.loc.s < distance)) && v.tick < limit) {
        step(driver.drive(v, c.loc));
        if (!v.tick) throw Error('No circuit input');
      }
      renderer.resetVisuals(v);
      hooks.draw(false);
      return {
        lap: c.lap,
        s: c.loc.s,
        fault: c.fault,
        lastFault: c.lastFault,
        tick: v.tick,
        valid: c.valid,
        time: c.last,
        best: c.best?.time,
        position: v.position,
      };
    },
    crash() {
      const prior = v.totalCollisions;
      for (let i = 0; i < 600 && v.totalCollisions === prior; i++) {
        driver.input.steer = 1;
        driver.input.throttle = 1;
        driver.input.brake = 0;
        step(driver.input);
      }
      const c = get();
      renderer.resetVisuals(v);
      hooks.draw(false);
      return {
        hits: v.totalCollisions - prior,
        s: c.loc.s,
        lateral: c.loc.lateral,
        grade: c.track.points[c.loc.index]!.grade,
        fault: c.fault,
      };
    },
    stats() {
      return renderer.stats;
    },
    read() {
      return { tick: v.tick, best: get().best?.time, speed: v.speedMs };
    },
  };
}
declare global {
  interface Window {
    circuitProbe: {
      drive: (
        lap: number,
        distance: number,
      ) => {
        lap: number;
        s: number;
        fault: string | null;
        lastFault: string | null;
        tick: number;
        valid: number;
        time: number;
        best: number | undefined;
        position: { x: number; y: number; z: number };
      };
      crash: () => {
        hits: number;
        s: number;
        lateral: number;
        grade: number;
        fault: string | null;
      };
      stats: () => SessionHooks['renderer']['stats'];
      read: () => { tick: number; best: number | undefined; speed: number };
    };
  }
}
