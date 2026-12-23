import type { RawInputFrame } from '../../src/shared/types';
import type {} from '../art/zip-driver';
import type {} from '../browser/draw-calls';
import type {} from '../legends/native-observer';
import type { CompetitionTape } from './release-tape';

// Installed only in the local test tab after detaching the debugger. No
// production response, simulation clock or vehicle state is patched here.
export function observeContest(tape: CompetitionTape) {
  const session = window.zipSession!;
  const { sim, renderer } = session;
  const car = sim.getSnapshot();
  const rivals = renderer['rivals'];
  const { initial, stride, warmup, seconds, finish } = tape;
  if (car.tick !== 0 || rivals.length + 1 !== initial.length || renderer['playback'])
    throw Error('Unexpected starting field');
  const bytes = Uint8Array.from(atob(tape.data), (c) => c.charCodeAt(0));
  const data = new Float64Array(bytes.buffer);
  const input: RawInputFrame = {
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    mouseSteerNorm: 0,
    gearShiftRequest: 0,
    isDigitalSteer: false,
  };
  const counter = window.drawCount;
  const meter = window.releaseMeter!;
  const audio = new Float32Array(512);
  const columns = [
    'ms',
    'round',
    'inputs',
    'active',
    'tick',
    'calls',
    'native',
    'scale',
    'heapMiB',
    'level',
    'speed',
    'physicsMs',
    'triangles',
  ];
  const frames = new Float64Array(columns.length * (seconds + 5) * 180);
  const run = session.step.bind(session);
  let count = 0,
    inputs = 0,
    active = 0,
    round = 1,
    ms = 0,
    cursor = 0,
    previous = 0,
    then = 0,
    ready = false,
    done = false,
    problem = '';
  // Raw input is already past the device adapter. Check every application
  // of the controls, including countdown, entry and the last partial frame.
  session.step = () => {
    if (!ready || done || problem) return;
    const j = count * stride;
    if (j + stride > data.length) {
      problem = 'Extra input ' + count;
      return;
    }
    input.throttle = data[j]!;
    input.brake = data[j + 1]!;
    input.steer = data[j + 2]!;
    run(input);
    count++;
    inputs++;
    if (count > warmup) active++;
    const p = car.position,
      q = car.rotation;
    if (
      sim.getPoseRevision() ||
      car.tick !== data[j + 3] ||
      p.x !== data[j + 4] ||
      p.y !== data[j + 5] ||
      p.z !== data[j + 6] ||
      q.x !== data[j + 7] ||
      q.y !== data[j + 8] ||
      q.z !== data[j + 9] ||
      q.w !== data[j + 10]
    )
      problem = 'Pose mismatch ' + [round, count, car.tick, data[j + 3], p.x, data[j + 4]];
    for (let i = 0; i < rivals.length; i++) {
      const other = rivals[i]!.car;
      if (other.state.tick - initial[i + 1]! !== car.tick || other.loc.s !== data[j + 11 + i])
        problem = 'Rival mismatch ' + [i, round, count, other.loc.s, data[j + 11 + i]];
    }
  };
  const { sample } = {
    sample(now: number) {
      if (problem || done) return;
      const draws = counter.webgpu + counter.webgl2;
      if (count >= warmup && count) {
        if (then > 0) {
          const stats = renderer.stats;
          if (
            cursor + columns.length > frames.length ||
            meter.context.state !== 'running' ||
            document.visibilityState !== 'visible' ||
            now <= then
          ) {
            problem =
              'Invalid frame ' +
              [cursor, meter.context.state, document.visibilityState, now - then];
            return;
          }
          meter.getFloatTimeDomainData(audio);
          let peak = 0;
          for (let k = 0; k < audio.length; k++) peak = Math.max(peak, Math.abs(audio[k]!));
          ms += now - then;
          frames[cursor++] = now - then;
          frames[cursor++] = round;
          frames[cursor++] = inputs;
          frames[cursor++] = active;
          frames[cursor++] = car.tick;
          frames[cursor++] = stats.drawCalls;
          frames[cursor++] = draws - previous;
          frames[cursor++] = stats.drsScale;
          frames[cursor++] = stats.jsHeapMb ?? 0;
          frames[cursor++] = peak;
          frames[cursor++] = car.speedKmh;
          frames[cursor++] = stats.physicsMs;
          frames[cursor++] = stats.triangles;
        }
        previous = draws;
        then = now;
        if (ms >= 1000 * seconds && active >= 120 * seconds) {
          done = true;
          return;
        }
      }
      if (finish && count === finish) {
        const button = document.querySelector<HTMLButtonElement>('.ct-result .ct-go');
        if (!button || !session.blocked()) {
          problem = 'Missing rematch ' + round;
          return;
        }
        // Use the result action on the first frame it is available. Neither
        // the menu transition nor any part of the next roll counts as play.
        button.click();
        count = then = 0;
        round++;
      } else if (session.blocked()) {
        problem = 'Unexpected end ' + [round, count];
        return;
      }
      requestAnimationFrame(sample);
    },
  };
  return {
    start() {
      if (ready || meter.context.state !== 'running') throw Error('Audio not ready');
      ready = true;
      requestAnimationFrame(sample);
    },
    finished() {
      return !!problem || done;
    },
    advance() {
      for (let i = 0; !done && !problem && i < 150; i++) window.replayKeys(['']);
      return !!problem || done;
    },
    read() {
      if (problem) throw Error(problem);
      if (!done) throw Error('Incomplete sample');
      // Bounded chunks also fit the 30-minute case without spreading
      // several million numbers into Playwright's object serializer.
      const view = new Uint8Array(frames.buffer, 0, cursor * 8);
      let raw = '';
      for (let i = 0; i < view.length; i += 16384)
        raw += String.fromCharCode(...view.subarray(i, i + 16384));
      return {
        columns,
        data: btoa(raw),
        round,
        inputs,
        active,
        ms,
        count,
        backend: renderer.stats.backendName,
        stage: renderer.circuitTime,
        rivals: rivals.length,
        revision: sim.getPoseRevision(),
        car: sim.getPreset().id,
        width: innerWidth,
        height: innerHeight,
        ratio: devicePixelRatio,
        tick: car.tick,
        api: counter.webgpu ? 'webgpu' : 'webgl2',
      };
    },
  };
}
