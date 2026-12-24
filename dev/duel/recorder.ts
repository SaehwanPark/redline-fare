import { openSync, closeSync, writeFileSync } from 'node:fs';
import type { Page } from 'playwright';

// Keep tsx's function name helper local to the injected script.
export function recordPage(page: Page, frames: number, inspect: boolean) {
  return page.addInitScript({
    content: `{const __name=f=>f;(${installRecorder})(${JSON.stringify({ frames, inspect })});}`,
  });
}

// This is injected in a local QA page before the game's first audio gesture.
// Run the unmodified graph against the frame clock. No media element may
// play during the recording. Only the compressor's stereo pair is exported.
declare global {
  interface Window {
    duelAudio: ReturnType<typeof installRecorder>;
  }
}
export function installRecorder({ frames, inspect }: { frames: number; inspect: boolean }) {
  const rate = 48000,
    perFrame = 800;
  const ctx = new OfflineAudioContext(inspect ? 8 : 2, frames * perFrame, rate);
  const info = {
    frame: 0,
    contexts: 0,
    loops: 0,
    tones: 0,
    triggers: 0,
    media: 0,
    starts: [] as number[],
    durations: [] as number[],
    shifts: [] as number[],
    events: [] as { frame: number; tick: number; old: number; next: number }[],
  };
  const output = ctx.createChannelMerger(inspect ? 8 : 2);
  output.connect(ctx.destination);
  const connect = AudioNode.prototype.connect;
  const link = new Map<AudioNode, AudioNode>();
  const tap = (node: AudioNode, slot: number) => {
    const split = ctx.createChannelSplitter(2);
    node.connect(split);
    split.connect(output, 0, slot);
    split.connect(output, 1, slot + 1);
  };
  const track = (source: AudioNode) => {
    source.connect = new Proxy(connect, {
      apply(fn, self, args) {
        link.set(self, args[0]);
        return Reflect.apply(fn, self, args);
      },
    });
  };
  const gain = ctx.createGain.bind(ctx),
    oscillator = ctx.createOscillator.bind(ctx);
  const convolver = ctx.createConvolver.bind(ctx),
    pan = ctx.createStereoPanner.bind(ctx);
  const buffer = ctx.createBufferSource.bind(ctx),
    pulse = ctx.createConstantSource.bind(ctx);
  const compressor = ctx.createDynamicsCompressor.bind(ctx);
  const clock = () => info.frame / 60;
  Object.defineProperties(ctx, {
    state: { configurable: true, value: 'running' },
    currentTime: { configurable: true, get: clock },
    close: { value: async () => {} },
    createMediaElementSource: {
      value: (el: HTMLMediaElement) => {
        info.media++;
        el.play = () => {
          throw Error('Music must be disabled for the recording');
        };
        return gain();
      },
    },
    createDynamicsCompressor: {
      value: () => {
        const main = compressor();
        main.connect = new Proxy(connect, {
          apply(fn, self, args) {
            if (args[0] === ctx.destination) {
              main.connect = connect;
              tap(main, 0);
              return args[0];
            }
            return Reflect.apply(fn, self, args);
          },
        });
        return main;
      },
    },
    createGain: {
      value: () => {
        const node = gain();
        track(node);
        return node;
      },
    },
    createStereoPanner: {
      value: () => {
        const p = pan();
        track(p);
        return p;
      },
    },
    createOscillator: {
      value: () => {
        info.tones++;
        return oscillator();
      },
    },
    createConvolver: {
      value: () => {
        const out = convolver();
        if (inspect) out.connect(output, 0, 2);
        return out;
      },
    },
    createConstantSource: {
      value: () => {
        info.triggers++;
        const node = pulse();
        const set = node.offset.setValueAtTime.bind(node.offset);
        node.offset.setValueAtTime = (value, time) => {
          if (value > 0) info.shifts.push(info.frame);
          return set(value, time);
        };
        return node;
      },
    },
    createBufferSource: {
      value: () => {
        const node = buffer();
        track(node);
        const start = node.start.bind(node);
        node.start = (...args) => {
          info.loops++;
          const duration = node.buffer!.duration;
          info.durations.push(duration);
          info.starts.push(info.frame);
          const level = link.get(node)!;
          if (inspect) {
            if (Math.abs(duration - 2.36) < 0.01) level.connect(output, 0, 3);
            if (Math.abs(duration - 3.28) < 0.01) tap(link.get(level)!, 4);
            if (Math.abs(duration - 3.5) < 0.01) tap(link.get(level)!, 6);
          }
          start(...args);
        };
        return node;
      },
    },
  });
  const original = window.AudioContext;
  window.AudioContext = new Proxy(original, {
    construct() {
      if (info.contexts++) throw Error('Unexpected second recording context');
      return ctx;
    },
  });

  let rendered: AudioBuffer;
  const record = {
    info,
    async finish() {
      window.AudioContext = original;
      if (info.contexts !== 1 || info.frame >= frames) throw Error('Check recording clock');
      Reflect.deleteProperty(ctx, 'currentTime');
      Reflect.deleteProperty(ctx, 'state');
      rendered = await ctx.startRendering();
      const stats = [];
      for (let c = 0; c < rendered.numberOfChannels; c++) {
        const channel = rendered.getChannelData(c);
        let first = -1,
          sum = 0,
          peak = 0,
          step = 0;
        const levels: number[] = [];
        for (let j = 0; j < channel.length; j++) {
          const value = channel[j]!;
          const abs = Math.abs(value);
          if (abs > 0.0001 && first < 0) first = j;
          peak = Math.max(peak, abs);
          step = Math.max(step, Math.abs(value - (channel[j - 1] ?? 0)));
          sum += value * value;
          if (j % perFrame === perFrame - 1) {
            levels.push(Math.round(Math.sqrt(sum / perFrame) * 1e6));
            sum = 0;
          }
        }
        stats.push({ peak, step, first, levels });
      }
      return { info, stats };
    },
    pcm(from: number, to: number) {
      const a = rendered.getChannelData(0),
        b = rendered.getChannelData(1);
      const data = new Int16Array((to - from) * perFrame * 2);
      const level = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
      for (let j = from * perFrame, offset = 0; j < to * perFrame; j++) {
        data[offset++] = level(a[j]!);
        data[offset++] = level(b[j]!);
      }
      const bytes = new Uint8Array(data.buffer);
      let str = '';
      for (let i = 0; i < bytes.length; i += 16384)
        str += String.fromCharCode(...bytes.subarray(i, i + 16384));
      return btoa(str);
    },
  };
  window.duelAudio = record;
  // Playwright serializes an init script's return value only when evaluated.
  return record;
}

export async function writeAudio(page: Page, path: string) {
  const report = await page.evaluate(() => window.duelAudio.finish());
  const fd = openSync(path, 'w');
  const count = report.stats[0]!.levels.length;
  try {
    for (let from = 0; from < count; from += 120) {
      const to = Math.min(from + 120, count);
      const raw = await page.evaluate(
        ([start, end]) => window.duelAudio.pcm(start!, end!),
        [from, to],
      );
      writeFileSync(fd, Buffer.from(raw, 'base64'));
    }
  } finally {
    closeSync(fd);
  }
  return report;
}
