import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { rest, waitFor } from '../legends/browser-input';
import { click, select } from './watch';

interface Stream {
  context: AudioContext;
  media: HTMLMediaElement;
  gain?: GainNode;
  meter: AnalyserNode;
  events: [string, number][];
}
declare global {
  interface Window {
    musicStreams: Stream[];
    musicOutput?: MediaStreamAudioDestinationNode;
  }
}

// Observe the native HTML player, the post-fader signal and the output.
// Never seek, loop or resume the game's audio from the test.
export function monitorMusic(capture = false) {
  const streams: Stream[] = [];
  window.musicStreams = streams;
  const source = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function (media) {
    const meter = this.createAnalyser();
    meter.fftSize = 4096;
    const entry: Stream = { context: this, media, meter, events: [] };
    streams.push(entry);
    for (const event of ['playing', 'pause', 'seeking', 'ended', 'error', 'emptied', 'waiting']) {
      media.addEventListener(event, () => entry.events.push([event, media.currentTime]));
    }
    const node = source.call(this, media);
    node.connect = new Proxy(node.connect, {
      apply(fn, self, args) {
        const bus = args[0];
        if (bus instanceof GainNode) {
          entry.gain = bus;
          bus.connect(meter);
        }
        return Reflect.apply(fn, self, args);
      },
    });
    return node;
  };
  if (!capture) return;
  const create = AudioContext.prototype.createDynamicsCompressor;
  AudioContext.prototype.createDynamicsCompressor = function () {
    const output = this.createMediaStreamDestination();
    const ceiling = create.call(this);
    window.musicOutput = output;
    ceiling.connect(output);
    return ceiling;
  };
}

export async function streamSample(page: Page) {
  return page.evaluate(() => {
    const s = window.musicStreams.at(-1)!;
    const data = new Float32Array(s.meter.fftSize);
    s.meter.getFloatTimeDomainData(data);
    return {
      streams: window.musicStreams.length,
      url: s.media.src.split('/').at(-1),
      time: s.media.currentTime,
      paused: s.media.paused,
      status: s.context.state,
      error: s.media.error?.code ?? 0,
      gain: s.gain!.gain.value,
      rms: Math.sqrt(data.reduce((p, y) => p + y * y, 0) / data.length),
      loop: s.media.loop,
      events: s.events.slice(),
      voices: (s.media.src.endsWith('/after-hours.ogg')
        ? window.duelCity
        : window.duelEngine
      ).getActiveVoiceCount(),
    };
  });
}

export async function audible(page: Page, track = 'last-apex.ogg', minimum = 0.25) {
  const sample = await page.waitForFunction(
    ({ track, minimum }) => {
      const current = window.musicStreams.at(-1);
      if (
        !current ||
        !current.media.src.endsWith(track) ||
        current.media.paused ||
        current.media.currentTime <= minimum
      )
        return false;
      const data = new Float32Array(current.meter.fftSize);
      current.meter.getFloatTimeDomainData(data);
      return data.some((x) => Math.abs(x) > 0.0005);
    },
    { track, minimum },
    { polling: 40, timeout: 8000 },
  );
  await sample.dispose();
  const value = await streamSample(page);
  assert(!value.error && value.loop && value.status === 'running');
  return value;
}

export async function silent(page: Page) {
  await page.waitForFunction(() => window.musicStreams.at(-1)?.media.paused, null, {
    polling: 30,
    timeout: 2500,
  });
  const at = await streamSample(page);
  await page.waitForTimeout(200);
  const held = await streamSample(page);
  assert(held.rms < 1e-5 && held.paused && Math.abs(at.time - held.time) < 0.02);
  return held;
}

export async function testLevels(page: Page, level: string) {
  const key = '.ct-music-level';
  const start = await audible(page);
  await page.keyboard.press('m');
  const off = await silent(page);
  await page.keyboard.press('m');
  const on = await audible(page, 'last-apex.ogg', off.time + 0.15);
  await page.keyboard.press('p');
  await waitFor(page, '.ct-stop');
  await rest(page, 3);
  const paused = await silent(page);
  await select(page, key, '0');
  await click(page, '.ct-stop .ct-go');
  await rest(page, 6);
  const zero = await silent(page);
  assert(zero.voices === 15 && zero.time === paused.time);
  await page.keyboard.press('p');
  await rest(page, 2);
  await select(page, key, level);
  await click(page, '.ct-stop .ct-go');
  await rest(page, 4);
  const resumed = await audible(page, 'last-apex.ogg', zero.time + 0.25);
  assert(Math.abs(resumed.gain - Number(level) / 100) < 0.01);
  assert.equal(resumed.streams, 1);
  return { start, off, on, paused, zero, resumed };
}

export async function toCity(page: Page) {
  await click(page, '.ct-leave');
  await waitFor(page, '.ct-menu');
  const choice = await page.locator('.ct-music-level').inputValue();
  await click(page, '.ct-back');
  await waitFor(page, '.title-city,.title-drive');
  if (await page.locator('.title-city').count()) await click(page, '.title-city');
  await rest(page, 4);
  await page.keyboard.press('Enter');
  await rest(page, 10);
  const city = await audible(page, 'after-hours.ogg');
  assert.equal(city.streams, 2);
  const closed = await page.evaluate(
    () => window.musicStreams[0]!.context.state === 'closed' && !window.musicStreams[0]!.media.src,
  );
  assert(closed);
  return { choice, closed, city };
}
