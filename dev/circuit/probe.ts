import { soundCheck } from './sound';
import type { CircuitReplay } from '../../src/circuit-replay';
import { encodeGhost } from '../../src/shared/circuit/ghost';
import { Driver } from './driver';
import type { SessionHooks } from '../../src/center-session';
import type { LapClock } from '../../src/shared/circuit/timing';

export function attach(hooks: SessionHooks, get: () => LapClock, replay: CircuitReplay | null) {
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
    measure(ticks) {
      const c = get(),
        start = v.tick;
      const frames = new Float64Array((ticks * 3 + 300) * 6);
      let n = 0,
        then = 0;
      return new Promise((resolve, reject) => {
        hooks.step = () => {
          if (v.tick < start + ticks) step(driver.drive(v, c.loc));
        };
        const sample = (now: number) => {
          const stats = renderer.stats;
          if (then) {
            frames[n++] = now - then;
            frames[n++] = stats.drawCalls;
            frames[n++] = stats.triangles;
            frames[n++] = stats.drsScale;
            frames[n++] = c.loc.s;
            frames[n++] = stats.jsHeapMb ?? 0;
          }
          then = now;
          if (n >= frames.length || c.fault || !replay?.lap) {
            hooks.step = () => {};
            reject(new Error('invalid budget sample at ' + c.loc.s + ' ' + c.fault));
          } else if (v.tick >= start + ticks) {
            hooks.step = () => {};
            resolve({
              frames: Array.from(frames.subarray(0, n)),
              end: [
                v.tick,
                c.loc.s,
                v.position.x,
                v.position.y,
                v.position.z,
                v.speedKmh,
                c.elapsed,
              ],
            });
          } else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
    },
    ghost() {
      return {
        enabled: replay?.enabled,
        available: replay?.available,
        time: replay?.lap?.time,
        elapsed: replay?.elapsed,
        bytes: replay?.lap ? encodeGhost(replay.lap).byteLength : 0,
      };
    },
    coast(ticks: number) {
      for (let i = 0; i < ticks; i++) {
        const u = driver.drive(v, get().loc);
        u.throttle = 0;
        u.brake = 0.65;
        step(u);
      }
      renderer.resetVisuals(v);
      hooks.draw(false);
    },
    practice(mark?: number) {
      const c = get();
      for (
        let tick = 0;
        tick < 130000 && !hooks.blocked() && (mark === undefined || c.loc.s < mark);
        tick++
      )
        step(driver.drive(v, c.loc));
      if (mark === undefined && !hooks.blocked()) throw Error('No practice result');
      if (mark !== undefined && (hooks.blocked() || Math.abs(c.loc.s - mark) > 0.6))
        throw Error('Missed practice gate');
      renderer.resetVisuals(v);
      hooks.draw(false);
      return { tick: v.tick, s: c.loc.s, speed: v.speedMs };
    },
    stats() {
      return renderer.stats;
    },
    rest() {
      return [
        v.tick,
        v.speedMs,
        v.steeringAngleRad,
        v.freelookYaw,
        v.freelookPitch,
        Number(v.brakingLightsOn),
      ];
    },
    sound: () => soundCheck(v),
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
      measure: (ticks: number) => Promise<{ frames: number[]; end: number[] }>;
      ghost: () => {
        enabled: boolean | undefined;
        available: boolean | undefined;
        time: number | undefined;
        elapsed: number | undefined;
        bytes: number;
      };
      coast: (ticks: number) => void;
      practice: (mark?: number) => { tick: number; s: number; speed: number };
      rest: () => number[];
      stats: () => SessionHooks['renderer']['stats'];
      sound: () => ReturnType<typeof soundCheck>;
      read: () => { tick: number; best: number | undefined; speed: number };
    };
  }
}
