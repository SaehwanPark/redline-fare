import type { ProceduralAudioEngine } from '../../src/audio';
import type { SimEvent } from '../../src/shared/types';
import type {} from './zip-driver';

declare global {
  interface Window {
    filmAudio: typeof ProceduralAudioEngine;
    buses: ReturnType<typeof prepareAudio>;
  }
}

// Run the engine constructor captured in this ZIP, including its traffic,
// ducking, panners, envelope times and final compressor. Drive the clock by
// frame index, not by the wall time spent grabbing and encoding screenshots.
export function prepareAudio({ frames, lead }: { frames: number; lead: number }) {
  const ctx = new OfflineAudioContext(8, (frames + lead) * 800, 48000);
  const nodes = new Map<AudioParam, AudioNode>();
  const gain = ctx.createGain.bind(ctx);
  const filter = ctx.createBiquadFilter.bind(ctx);
  let frame = -lead;
  Object.defineProperties(ctx, {
    state: { configurable: true, value: 'running' },
    currentTime: {
      configurable: true,
      get() {
        return (lead + frame) / 60;
      },
    },
    // The radio is disabled. Its otherwise unused HTML media input
    // cannot be attached to an OfflineAudioContext.
    createMediaElementSource: { value: gain },
    createGain: {
      value() {
        const node = gain();
        nodes.set(node.gain, node);
        return node;
      },
    },
    createBiquadFilter: {
      value() {
        const node = filter();
        nodes.set(node.frequency, node);
        return node;
      },
    },
  });
  const original = Object.getOwnPropertyDescriptor(window, 'AudioContext')!;
  const engine = new window.filmAudio();
  engine.setMix({ ...engine['mix'], radio: 0 });
  try {
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: new Proxy(window.AudioContext, {
        construct() {
          return ctx;
        },
      }),
    });
    engine.unlock();
  } finally {
    Object.defineProperty(window, 'AudioContext', original);
  }
  const mixer = engine['mixer']!;
  const main = mixer['ceiling'];
  main.disconnect();
  // Only channels 0 and 1 go into the video. Keep independent sound sources
  // and the pre-limiter stereo pair for checking timing and peak levels.
  const channels = ctx.createChannelMerger(8);
  for (const [k, node] of [main, mixer['master']].entries()) {
    const split = ctx.createChannelSplitter(2);
    node.connect(split);
    split.connect(channels, 0, k * 6);
    split.connect(channels, 1, k * 6 + 1);
  }
  const graph = mixer['engine'];
  const tyres = [graph['scrub'], graph['skid'], graph['rumble']];
  const targets = [0, 0, 0];
  for (const [i, voice] of tyres.entries()) {
    nodes.get(voice.frequency)!.connect(channels, 0, i + 2);
    const target = voice.level.setTargetAtTime.bind(voice.level);
    voice.level.setTargetAtTime = (value, time, slew) => {
      if (Math.abs(time - ctx.currentTime) > 1e-8) throw Error('Off-clock tyre automation');
      targets[i] = value;
      return target(value, time, slew);
    };
  }
  nodes.get(mixer.cues['impact']['volume'])!.connect(channels, 0, 5);
  channels.connect(ctx.destination);
  const city = window.zipReplay.street();
  const sim = city?.sim ?? window.zipSession!.sim;
  const events: { frame: number; event: SimEvent }[] = [];
  sim.eventBus.subscribe((event) => {
    engine.handleSimEvent(event);
    events.push({ frame, event: { ...event } });
  });
  const buses = {
    at(n: number) {
      if (n !== frame && n !== frame + 1) throw Error('Missing audio frame');
      frame = n;
    },
    drive() {
      engine.update(sim.getSnapshot(), false, city?.npcRenderBuffer);
      return targets.slice();
    },
    async render() {
      if (frame !== frames - 1) throw Error('Audio stopped early');
      Reflect.deleteProperty(ctx, 'currentTime');
      Reflect.deleteProperty(ctx, 'state');
      const sound = await ctx.startRendering();
      const offset = 800 * lead;
      const tracks = Array.from({ length: 8 }, (_, i) => sound.getChannelData(i).subarray(offset));
      const stereo = new Float32Array(frames * 1600);
      const samples = [];
      for (let n = 0; n < frames; n++) {
        const row = tracks.map((track, c) => {
          let sum = 0,
            peak = 0,
            first = -1;
          for (let i = 0; i < 800; i++) {
            const j = n * 800 + i;
            const v = track[j]!;
            if (!Number.isFinite(v)) throw Error('Invalid PCM sample');
            if (c < 2) stereo[j * 2 + c] = v;
            if (first < 0 && Math.abs(v) > 0.0001) first = i;
            sum += v * v;
            peak = Math.max(peak, Math.abs(v));
          }
          return [Math.sqrt(sum / 800), peak, first];
        });
        samples.push(row);
      }
      // Measure the limiter latency directly. Its input and output should
      // align at the same sample across the whole take.
      const lags = [];
      for (let start = 0; start + 48000 <= tracks[0]!.length; start += 48000) {
        let best = -Infinity,
          lag = 0;
        for (let shift = 0; shift <= 640; shift++) {
          let a = 0,
            b = 0,
            ab = 0;
          for (let j = start + 720; j < start + 48000; j += 23) {
            const x = tracks[6]![j - shift]!,
              y = tracks[0]![j]!;
            a += x * x;
            b += y * y;
            ab += x * y;
          }
          const value = ab / Math.sqrt(a * b);
          if (value > best) {
            best = value;
            lag = shift;
          }
        }
        lags.push([lag, best]);
      }
      const raw = new Uint8Array(stereo.buffer);
      let data = '';
      for (let i = 0; i < raw.length; i += 16384)
        data += String.fromCharCode(...raw.subarray(i, i + 16384));
      return { events, mix: engine['mix'], samples, lags, data: btoa(data) };
    },
  };
  window.buses = buses;
  // Only transfer the mixer settings over the browser bridge.
  return buses;
}
