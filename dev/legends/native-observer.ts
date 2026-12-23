import type { CitySimulation } from '../../src/core';
import type { TimeOfDay } from '../../src/shared/phase2-types';
import type { RawInputFrame } from '../../src/shared/types';
import type {} from '../art/zip-driver';
import type {} from '../browser/draw-calls';
import type { BudgetTape } from './budget-tape';

declare global {
  interface Window {
    releaseCity?: CitySimulation;
    releaseMeter?: AnalyserNode;
  }
}

// Observe the game's existing compressor output without adding a second
// route to the destination. Neither the audio nor RAF clocks are virtual.
export function installMeter() {
  window.zipStart = (city) => {
    window.releaseCity = city;
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = new Proxy(connect, {
    apply(fn, node: AudioNode, args: unknown[]) {
      const result = Reflect.apply(fn, node, args);
      if (args[0] === node.context.destination) {
        const meter = node.context.createAnalyser();
        meter.fftSize = 512;
        Reflect.apply(fn, node, [meter]);
        window.releaseMeter = meter;
      }
      return result;
    },
  });
}

export function attachNative({
  stage,
  city: urban,
  quick,
  tape,
}: {
  stage: TimeOfDay;
  city: boolean;
  quick: boolean;
  tape: BudgetTape;
}) {
  const city = urban ? window.releaseCity : undefined;
  const circuit = urban ? undefined : window.zipSession;
  const renderer = city ? window.zipRenderer! : circuit!.renderer;
  const sim = city ? city.sim : circuit!.sim;
  const v = sim.getSnapshot();
  if (v.tick !== 0 || (!city && renderer.circuitTime !== stage)) throw Error('Bad start');
  const { warmup, data } = tape;
  const seconds = quick ? 10 : tape.seconds;
  const values = new Float64Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
  const input: RawInputFrame = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: false,
    gearShiftRequest: 0,
  };
  const columns = [
    'tick',
    'ms',
    'calls',
    'triangles',
    'scale',
    'speed',
    'heapMiB',
    'ghost',
    'level',
    'native',
    'physicsMs',
  ];
  const frames = new Float64Array(seconds * 400 * columns.length);
  const samples = new Float32Array(512);
  const counter = window.drawCount;
  let i = 0,
    then = 0,
    start = 0,
    draws = 0,
    checked = 0,
    settlement = 0,
    crossings = 0;
  let ready = urban,
    done = false,
    problem = '',
    lastTick = 0,
    visible = 0;
  const { step, sample } = {
    step(run: (input: Readonly<RawInputFrame>) => void) {
      if (!ready || done || problem) return;
      const n = v.tick;
      if (n !== checked || n * 11 + 10 >= values.length) {
        problem = 'Tick gap ' + n;
        return;
      }
      if (city && n >= warmup) {
        const phase = city.dispatch.getPhase();
        if (phase === 'offered') city.acceptOffer();
        if (phase === 'settled' && !settlement) settlement = n;
        if (phase === 'settled' || phase === 'idle') city.spawnCall({ autoAccept: true });
      }
      const j = n * 11,
        x = v.currentChunkCx,
        z = v.currentChunkCz;
      input.throttle = values[j]!;
      input.brake = values[j + 1]!;
      input.steer = values[j + 2]!;
      input.mouseSteerNorm = values[j + 3]!;
      input.isDigitalSteer = !!city && n < warmup;
      run(input);
      checked++;
      if (city && (x !== v.currentChunkCx || z !== v.currentChunkCz)) crossings++;
      const p = v.position,
        q = v.rotation;
      if (
        v.tick !== checked ||
        sim.getPoseRevision() ||
        p.x !== values[j + 4] ||
        p.y !== values[j + 5] ||
        p.z !== values[j + 6] ||
        q.x !== values[j + 7] ||
        q.y !== values[j + 8] ||
        q.z !== values[j + 9] ||
        q.w !== values[j + 10]
      )
        problem =
          'Divergent pose ' +
          [n, v.tick, p.x, values[j + 4], p.z, values[j + 6], sim.getPoseRevision()];
    },
    sample(now: number): void {
      if (problem || done) return;
      if (v.tick >= warmup) {
        const total = counter.webgpu + counter.webgl2;
        if (!start) start = now;
        else {
          const stats = renderer.stats;
          const meter = window.releaseMeter;
          const showing = !!renderer['ghostCar']?.mesh.visible;
          if (showing) visible++;
          if (
            !meter ||
            meter.context.state !== 'running' ||
            (!city && !renderer['playback']?.lap) ||
            i + columns.length > frames.length ||
            v.tick <= lastTick ||
            document.visibilityState !== 'visible'
          ) {
            problem =
              'Inactive sample ' +
              [
                v.tick,
                lastTick,
                meter?.context.state,
                !!renderer['playback']?.lap,
                document.visibilityState,
              ];
            return;
          }
          meter.getFloatTimeDomainData(samples);
          let level = 0;
          for (let k = 0; k < samples.length; k++) level = Math.max(level, Math.abs(samples[k]!));
          frames[i++] = v.tick;
          frames[i++] = now - then;
          frames[i++] = stats.drawCalls;
          frames[i++] = stats.triangles;
          frames[i++] = stats.drsScale;
          frames[i++] = v.speedKmh;
          frames[i++] = stats.jsHeapMb ?? 0;
          frames[i++] = Number(showing);
          frames[i++] = level;
          frames[i++] = total - draws;
          frames[i++] = stats.physicsMs;
          if (now - start >= seconds * 1000 && v.tick - warmup >= seconds * 120) done = true;
        }
        draws = total;
        then = now;
        lastTick = v.tick;
      }
      if (!done) requestAnimationFrame(sample);
    },
  };
  if (city) {
    city.setTimeOfDay(stage);
    city.setAutoCycleTime(false);
    const original = city.step.bind(city);
    city.step = () => step(original);
  } else {
    const original = circuit!.step.bind(circuit);
    circuit!.step = () => step(original);
  }
  requestAnimationFrame(sample);
  return {
    go() {
      ready = true;
    },
    finished() {
      return !!problem || done;
    },
    read() {
      if (problem) throw Error(problem);
      if (!done) throw Error('Incomplete run');
      return {
        columns,
        values: Array.from(frames.subarray(0, i)),
        checked,
        settlement,
        crossings,
        backend: renderer.stats.backendName,
        stage: city ? city.traffic.getTimeOfDay() : renderer.circuitTime,
        visible,
        ghostTime: renderer['playback']?.lap?.time,
        elapsed: then - start,
        revisions: sim.getPoseRevision(),
        trips: city?.getProgression().completedCalls,
        chassis: sim.getPreset().name,
      };
    },
  };
}
