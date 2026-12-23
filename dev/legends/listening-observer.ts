import type { listeningTape } from './listening-tape';
import type {} from './native-observer';
import type {} from '../art/zip-driver';

declare global {
  interface Window {
    releaseVoices: { sources: number; tones: number; rates: number[]; tick: number };
  }
}

// Observe the engine's existing playback controls. No extra route to the
// destination, oscillators, sources or decoded recordings are added.
export function listenToRates() {
  const ids = new WeakMap<AudioParam, number>();
  const info = (window.releaseVoices = { sources: 0, tones: 0, rates: [] as number[], tick: 0 });
  AudioBufferSourceNode.prototype.start = new Proxy(AudioBufferSourceNode.prototype.start, {
    apply(fn, node: AudioBufferSourceNode, args) {
      const result = Reflect.apply(fn, node, args);
      ids.set(node.playbackRate, info.sources++);
      info.rates.push(1);
      return result;
    },
  });
  OscillatorNode.prototype.start = new Proxy(OscillatorNode.prototype.start, {
    apply(fn, node, args) {
      const result = Reflect.apply(fn, node, args);
      info.tones++;
      return result;
    },
  });
  AudioParam.prototype.setTargetAtTime = new Proxy(AudioParam.prototype.setTargetAtTime, {
    apply(fn, param: AudioParam, args) {
      const i = ids.get(param);
      if (i !== undefined) {
        info.rates[i] = args[0];
        info.tick = window.zipSession!.sim.getSnapshot().tick;
      }
      return Reflect.apply(fn, param, args);
    },
  });
}

export function listen(tape: Awaited<ReturnType<typeof listeningTape>>) {
  const session = window.zipSession!;
  const v = session.sim.getSnapshot();
  if (v.tick !== 0 || session.sim.getPreset().track?.model !== tape.car)
    throw Error('Wrong listening run');
  const controls = new Float64Array(
    Uint8Array.from(atob(tape.data), (c) => c.charCodeAt(0)).buffer,
  );
  const poses = new Float64Array(tape.ticks * 7);
  const input = tape.blank;
  const meter = window.releaseMeter!;
  const context = meter.context,
    rate = context.sampleRate;
  if (context.state !== 'running') throw Error('Audio not running');
  const split = context.createChannelSplitter(2);
  meter.connect(split);
  const size = 8192;
  const channels = [0, 1].map((i) => {
    const node = context.createAnalyser();
    node.fftSize = size;
    split.connect(node, i);
    return node;
  });
  const wave = new Float32Array(size);
  const rows: ReturnType<typeof probe.read>[] = [];
  const step = session.step.bind(session);
  session.step = () => {
    if (v.tick >= tape.ticks) return;
    const i = v.tick * 4;
    input.throttle = controls[i]!;
    input.brake = controls[i + 1]!;
    input.steer = controls[i + 2]!;
    input.handbrake = controls[i + 3]!;
    step(input);
    const p = v.position,
      q = v.rotation;
    poses.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], (i * 7) / 4);
  };
  const probe = {
    read() {
      if (context.state !== 'running') throw Error('Audio interrupted');
      const levels = channels.map((node) => {
        node.getFloatTimeDomainData(wave);
        let sum = 0,
          peak = 0;
        for (let i = 0; i < size; i++) {
          const a = wave[i]!;
          peak = Math.max(peak, Math.abs(a));
          if (i >= size - 1024) sum += a * a;
        }
        return { rms: Math.sqrt(sum / 1024), peak };
      });
      const track = v.track!,
        e = track.electric;
      const info = window.releaseVoices;
      return {
        tick: v.tick,
        at: context.currentTime,
        paused: !!document.querySelector('.ct-stop'),
        levels,
        speed: v.speedKmh,
        rpm: v.engineRpm,
        gear: v.gear,
        cylinders: track.cylinders ?? 0,
        boost: track.boost,
        motor: e?.motorRpm ?? 0,
        regen: e?.regenKW ?? 0,
        wing: e?.wingRad ?? 0,
        vent: track.hybrid?.ventRad ?? 0,
        front: track.hybrid?.frontKW ?? 0,
        sources: info.sources,
        tones: info.tones,
        rateTick: info.tick,
        rates: info.rates.slice(4, 8),
      };
    },
    sample() {
      rows.push(probe.read());
      if (v.tick < tape.ticks) requestAnimationFrame(probe.sample);
    },
  };
  requestAnimationFrame(probe.sample);
  return {
    async result() {
      if (v.tick !== tape.ticks || v.totalCollisions || session.sim.getPoseRevision())
        throw Error('Incomplete run');
      const posesHash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', poses.buffer)),
      );
      return { rate, size, rows, posesHash };
    },
  };
}
