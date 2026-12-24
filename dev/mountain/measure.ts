import type {} from '../duel/watch';
import type { CircuitDriver } from '../../src/core/competition/driver';

// This runs in a fresh local Chrome tab. Only the virtual pad is driven.
// No replacement clock, injected simulation ticks or teleports.
export async function drive(seconds: number) {
  const game = window.duelBattle;
  const { field, progress, judge } = game;
  const { sim, renderer } = window.zipSession!;
  const revision = sim.getPoseRevision();
  const player = field.cars[0]!;
  const Pilot = player.driver.constructor as typeof CircuitDriver;
  const pilot = new Pilot(field.track, 41001, 1, undefined, player.spec);
  pilot.reset(judge.leader === 1);
  const pad = navigator.getGamepads()[0]!;
  const axes = pad.axes as number[];
  const controls = {
    button(index: number, value: number) {
      const b = pad.buttons[index] as { pressed: boolean; value: number };
      b.pressed = value > 0;
      b.value = value;
    },
    input() {
      if (!judge.started) {
        controls.button(7, 1);
        return;
      }
      if (game.judge.decision !== 'running' || progress[0]!.finish >= 0) {
        axes[0] = 0;
        controls.button(7, 0);
        controls.button(6, 0);
        controls.button(0, 0);
        return;
      }
      const u = pilot.drive(field.cars, 0);
      axes[0] = u.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
      controls.button(7, u.throttle);
      controls.button(6, u.brake);
      controls.button(0, u.handbrake);
    },
  };
  const counter = window.drawCount;
  const samples = new Float64Array(6 * seconds * 500);
  let n = 0,
    start = -1,
    begin = -1,
    previous = -1,
    peak = 0,
    over = 0;
  let done = false,
    logAt = 600;
  await new Promise<void>((resolve, reject) => {
    const ticker = {
      frame(now: number) {
        try {
          const stats = renderer.stats;
          if (!judge.started) {
            if (previous < 0) previous = now;
            if (now - previous > 15000) throw Error('Rolling start timed out');
          }
          if (judge.started && start === -1) {
            start = previous = now;
            begin = game.ticks;
          } else if (start >= 0) {
            const actual = counter.webgpu + counter.webgl2;
            if (Boolean(counter.webgpu) === Boolean(counter.webgl2))
              throw Error('Unexpected native calls at ' + game.ticks);
            if (Boolean(counter.webgpu) !== (stats.backendName === 'WebGPU'))
              throw Error('Wrong backend at ' + game.ticks);
            peak = Math.max(peak, actual, stats.drawCalls);
            if (actual > 100 || stats.drawCalls > 100) over++;
            if (!done) {
              if (n + 6 > samples.length) throw Error('Too many frames');
              samples[n++] = now - previous;
              samples[n++] = game.ticks;
              samples[n++] = actual;
              samples[n++] = stats.drawCalls;
              samples[n++] = stats.drsScale;
              samples[n++] = window.duelEngine.getActiveVoiceCount();
              if (now - start >= seconds * 1000 && game.ticks - begin >= seconds * 120) {
                done = true;
                console.info('Haruna timing', n / 6, now - start, game.ticks - begin, peak);
              }
            }
            if (game.ticks >= logAt) {
              console.info(
                'Haruna distance',
                game.ticks,
                Math.round(progress[0]!.distance),
                Math.round(progress[1]!.distance),
                'peak',
                peak,
              );
              logAt += 7200;
            }
            previous = now;
          }
          if (
            game.ticks > 150000 ||
            game.judge.round !== 1 ||
            sim.getPoseRevision() !== revision ||
            !field.cars.every((c) => Number.isFinite(c.state.speedMs + c.loc.s))
          )
            throw Error('Invalid run at ' + game.ticks);
          counter.webgpu = counter.webgl2 = 0;
          controls.input();
          if (judge.decision !== 'running') {
            resolve();
            return;
          }
          requestAnimationFrame(ticker.frame);
        } catch (e) {
          reject(e);
        }
      },
    };
    requestAnimationFrame(ticker.frame);
  });
  return {
    seconds,
    begin,
    peak,
    over,
    done,
    elapsed: previous - start,
    samples: Array.from(samples.subarray(0, n)),
    backend: renderer.stats.backendName,
    viewport: [innerWidth, innerHeight, devicePixelRatio],
    mode: sim.getDrivingMode(),
    seed: sim.getSeed(),
    pilot: pilot.seed,
    direction: field.track.direction,
    track: field.track.id,
    length: field.track.length,
    time: renderer.circuitTime,
    rule: judge.setup.rule,
    level: judge.setup.level,
    leader: judge.leader,
    round: judge.round,
    decision: judge.decision,
    winner: judge.winner,
    pass: judge.validPass,
    ticks: game.ticks,
    cars: field.cars.map((car, i) => {
      const p = progress[i]!;
      return {
        id: car.spec.mountain!.id,
        physics: car.spec.mountain!.physics,
        spec: car.spec.mountain!.version,
        start: p.start,
        finish: p.finish,
        gates: p.gate,
        laps: p.completed,
        fault: p.fault,
        contacts: car.state.totalCollisions,
      };
    }),
  };
}
export type DriveResult = Awaited<ReturnType<typeof drive>>;
