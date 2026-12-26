import type { CitySimulation } from '../../src/core';
import type { RawInputFrame } from '../../src/shared/types';
import type { controls } from './scenes';

declare global {
  interface Window {
    avCity?: CitySimulation;
    avTake: ReturnType<typeof prepare>;
  }
}

// Install only in a local Chrome page. Let the shipped RAF update the HUD,
// renderer, traffic and mixer. Replace only the competition driver's axes.
export function prepare({ id, keys, axes }: ReturnType<typeof controls>) {
  const city = id === 'city' ? window.avCity : undefined;
  const session = window.zipSession;
  const game = id === 'up' || id === 'down' ? window.duelBattle : window.duelRace;
  const sim = city?.sim ?? session!.sim;
  const renderer = city ? window.zipRenderer! : session!.renderer;
  const raw: RawInputFrame = {
    throttle: 1,
    brake: 0,
    steer: 1,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: false,
    gearShiftRequest: 0,
  };
  const tape = new Float64Array(Uint8Array.from(atob(axes), (c) => c.charCodeAt(0)).buffer);
  const v = sim.getSnapshot();
  const revision = sim.getPoseRevision();
  const rows: number[][] = [];
  const events: [number, string, number | string][] = [];
  const state = new Map<string, string | number>();
  const change = (key: string, value: number | string) => {
    if (state.get(key) !== value) events.push([rows.length, key, value]);
    state.set(key, value);
  };
  const sample = (u: Readonly<RawInputFrame>) => {
    const { x, y, z } = v.position;
    const tick = game ? game.ticks : v.tick;
    if (
      tick !== rows.length + 1 ||
      sim.getPoseRevision() !== revision ||
      !Number.isFinite(x + y + z + v.speedKmh + v.engineRpm)
    )
      throw Error('Invalid pose at ' + tick + ' after ' + rows.length);
    const row = [
      tick,
      x,
      y,
      z,
      v.gear,
      v.speedKmh,
      v.engineRpm,
      u.throttle,
      u.brake,
      u.steer,
      v.totalCollisions,
    ];
    rows.push(row);
    change('gear', v.gear);
    change('brake', Number(u.brake > 0.1));
    change('contact', v.totalCollisions);
    if (city) {
      change('dispatch', city.dispatch.getPhase());
      change('curb', city.dispatch.getSnapshot().curbStop.phase);
    }
    if (game) {
      for (const [i, p] of game.progress.entries()) {
        const c = game.field.cars[i]!;
        const pos = c.state.position;
        if (p.fault || !Number.isFinite(pos.x + pos.y + pos.z + p.distance))
          throw Error('Field fault at ' + tick);
        row.push(pos.x, pos.y, pos.z, p.distance, p.gate, c.contact.mask);
        change('gate' + i, p.gate);
        change('hit' + i, c.contact.mask);
      }
      if ('judge' in game) {
        const gain = game.progress[0]!.distance - game.progress[1]!.distance;
        change('ahead', Number(game.judge.started && gain >= 0));
        change('clear', Number(game.judge.started && gain > game.judge.clearance));
        change('pass', Number(game.judge.validPass));
      } else change('rank', game.board.rank[0]!);
    }
  };
  if (city) {
    const step = city.step.bind(city);
    city.step = (input, dt) => {
      step(input, dt);
      sample(input);
    };
  } else if (session) {
    const step = session.step.bind(session);
    if (game && 'countdown' in game) {
      for (let i = 0; i < 360; i++) step(raw);
      if (game.countdown || game.ticks) throw Error('Wrong start');
    }
    session.step = (input) => {
      if (game) {
        const i = game.ticks * 3;
        if (i + 3 > tape.length) throw Error('Missing input at ' + game.ticks);
        raw.throttle = tape[i]!;
        raw.brake = tape[i + 1]!;
        raw.steer = tape[i + 2]!;
        input = raw;
      }
      step(input);
      sample(input);
    };
  } else throw Error('No session');
  const camera: number[][] = [];
  const take = {
    advance(n: number, record: boolean) {
      const before = rows.length;
      for (let i = 0; i < n; i++) {
        window.duelAudio.info.frame = rows.length / 2;
        window.replayKeys(
          [keys[Math.floor(rows.length / 6)] ?? ''],
          record ? 1000 / 60 + 0.000001 : 50,
        );
        if (record) {
          const cam = renderer['cameraRig'].camera;
          camera.push([
            rows.length,
            cam.fov,
            ...cam.position.toArray(),
            ...cam.quaternion.toArray(),
          ]);
        }
      }
      if (rows.length !== before + n * (record ? 2 : 6))
        throw Error('Clock drift ' + [before, n, rows.length]);
    },
    async end() {
      await renderer.afterSubmission();
      return {
        rows,
        events,
        camera,
        light: city?.traffic.getTimeOfDay() ?? renderer.circuitTime,
        view: renderer.view.mode,
        backend: renderer.stats.backendName,
        roster: game
          ? game.field.cars.map((c) => c.spec.track?.model ?? c.spec.mountain?.id ?? c.spec.id)
          : [sim.getPreset().id],
      };
    },
  };
  window.avTake = take;
  return take;
}
