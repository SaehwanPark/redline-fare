// Private mix review. This separate race uses Chrome's real clock and
// streaming music. The battle recorder never includes a media player.
import assert from 'node:assert/strict';
import { raceTape } from './pad';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { productionSite } from '../browser/production';
import { navigatorFor, waitFor } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { audible, monitorMusic, streamSample } from './music';
import { watch, click, select } from './watch';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/duel/39';
mkdirSync(dir + '/evidence', { recursive: true });
const duration = 34;
const tape = await raceTape(99);
const site = await productionSite();
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors: string[] = [];
page.on('pageerror', (e) => {
  errors.push(e.message);
  console.error(e.message);
});
try {
  const detach = await watch(page, site.url, process.env.REDLINE_BUILD_DIR ?? 'dist', false, 0.45);
  await page.addInitScript(monitorMusic, true);
  await page.goto(site.url);
  await navigatorFor(page, 'analog').enter();
  await click(page, '.ct-race');
  await select(page, '.ct-place', 'front');
  await click(page, '.ct-go');
  await waitFor(page, '.ct-live');
  await detach();
  const start = await audible(page);
  const cdp = await page.context().newCDPSession(page);
  const frames: { stamp: number; image: Buffer }[] = [];
  cdp.on('Page.screencastFrame', ({ sessionId, metadata, data }) => {
    frames.push({ stamp: metadata.timestamp! * 1000, image: Buffer.from(data, 'base64') });
    void cdp.send('Page.screencastFrameAck', { sessionId });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 86, everyNthFrame: 2 });
  const clip = await page.evaluate(
    async (tape) => {
      const media = new MediaRecorder(window.musicOutput!.stream, {
        mimeType: 'audio/webm;codecs=opus',
        audioBitsPerSecond: 192000,
      });
      const audio: string[] = [];
      const finish = new Promise<string>((resolve) => {
        media.ondataavailable = async (e) => {
          const bytes = new Uint8Array(await e.data.arrayBuffer());
          for (let i = 0; i < bytes.length; i += 16384)
            audio.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
          resolve(btoa(audio.join('')));
        };
      });
      const samples = [];
      const begin = performance.now();
      media.start();
      let i = 0;
      const pad = navigator.getGamepads()[0]!;
      const v = window.zipSession!.sim.getSnapshot();
      const s = window.musicStreams[0]!;
      const data = new Float32Array(s.meter.fftSize);
      // Log the game's first hairpin alongside the music bus.
      while (i < tape.length) {
        await new Promise((resolve) => window.nativeFrame!(resolve));
        const elapsed = performance.now() - begin;
        const n = Math.min(tape.length, Math.round(elapsed * 0.06));
        while (i < n) {
          const ref = tape[i]!;
          const [axis, throttle, brake] = ref.pad;
          Object.assign(pad.axes, { 0: axis });
          Object.assign(pad.buttons[7]!, { value: throttle, pressed: !!throttle });
          Object.assign(pad.buttons[6]!, { value: brake, pressed: !!brake });
          window.replayKeys(['']);
          if (v.speedMs !== ref.speed || window.duelRace.ticks !== ref.tick)
            throw Error('Race tape mismatch at ' + i);
          if (i % 3 === 0) {
            s.meter.getFloatTimeDomainData(data);
            const rms = Math.sqrt(data.reduce((a, x) => a + x * x, 0) / data.length);
            samples.push({
              frame: i,
              tick: v.tick,
              gear: v.gear,
              speed: v.speedMs,
              cue: v.tireCue,
              radio: s.gain!.gain.value,
              rms,
              time: s.media.currentTime,
              voices: window.duelEngine.getActiveVoiceCount(),
            });
          }
          i++;
        }
      }
      media.stop();
      return { audio: await finish, begin: performance.timeOrigin + begin, samples };
    },
    tape.slice(0, duration * 60),
  );
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  assert(frames.length > 250);
  writeFileSync(dir + '/review.webm', Buffer.from(clip.audio, 'base64'));
  const images = [];
  let j = 0,
    lag = 0;
  for (let i = 0; i < duration * 30; i++) {
    const t = clip.begin + (i * 1000) / 30;
    while (j + 1 < frames.length && frames[j + 1]!.stamp <= t) j++;
    images.push(frames[j]!.image);
    if (i > 6) lag = Math.max(lag, Math.abs(t - frames[j]!.stamp));
  }
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      '30',
      '-vcodec',
      'mjpeg',
      '-i',
      'pipe:0',
      '-i',
      dir + '/review.webm',
      '-map',
      '0:v',
      '-map',
      '1:a',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-c:a',
      'aac',
      '-b:a',
      '224k',
      '-t',
      String(duration),
      dir + '/review.mp4',
    ],
    { input: Buffer.concat(images) },
  );
  const during = await streamSample(page);
  console.log(
    'Review',
    frames.length,
    lag,
    Math.max(...clip.samples.map((s) => s.speed)),
    Math.min(...clip.samples.map((s) => s.radio)),
    during,
  );
  // Observe one actual wrap without seeking the HTML element.
  if (!process.argv.includes('--quick')) {
    const continuing = page.evaluate(
      async (frames) => {
        const pad = navigator.getGamepads()[0]!;
        const v = window.zipSession!.sim.getSnapshot();
        const s = window.musicStreams[0]!;
        const data = new Float32Array(s.meter.fftSize);
        const edge = [];
        const begin = performance.now();
        let i = 0;
        while (i < frames.length) {
          await new Promise((resolve) => window.nativeFrame!(resolve));
          const n = Math.min(frames.length, Math.round((performance.now() - begin) * 0.06));
          while (i < n) {
            const ref = frames[i++]!;
            const [axis, throttle, brake] = ref.pad;
            Object.assign(pad.axes, { 0: axis });
            Object.assign(pad.buttons[7]!, { value: throttle, pressed: !!throttle });
            Object.assign(pad.buttons[6]!, { value: brake, pressed: !!brake });
            window.replayKeys(['']);
            if (v.speedMs !== ref.speed || window.duelRace.ticks !== ref.tick)
              throw Error('Loop tape mismatch ' + i);
            if (s.media.currentTime > 95.5 || s.media.currentTime < 0.5) {
              s.meter.getFloatTimeDomainData(data);
              edge.push([
                s.media.currentTime,
                Math.sqrt(data.reduce((a, x) => a + x * x, 0) / data.length),
              ]);
            }
          }
        }
        return { edge, tick: window.duelRace.ticks, contacts: v.totalCollisions };
      },
      tape.slice(duration * 60),
    );
    await page.waitForFunction(() => window.musicStreams[0]!.media.currentTime > 95.7, null, {
      polling: 25,
      timeout: 100000,
    });
    const end = await streamSample(page);
    await page.waitForFunction(() => window.musicStreams[0]!.media.currentTime < 1, null, {
      polling: 25,
      timeout: 5000,
    });
    const restart = await audible(page);
    assert(!restart.paused && restart.time < 2 && restart.rms > 0);
    const loop = await continuing;
    assert.deepEqual(errors, []);
    writeFileSync(
      dir + '/evidence/review.json',
      JSON.stringify({
        revision: sourceRevision(),
        browser: browser.version(),
        frames: frames.length,
        lag,
        samples: clip.samples,
        loop,
        start,
        during,
        end,
        restart,
        errors,
      }),
    );
    console.log('Loop', end.time, restart.time, restart.events);
  }
} finally {
  await browser.close();
  await site.close();
}
