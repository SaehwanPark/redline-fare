import { candidateRun } from '../art/served';
import { graphicsError } from './graphics-errors';
import { useLicense } from './licensed';
import { useEnglish } from './language';
import { startShift } from './start-shift';
import { installDrawCounter } from './draw-calls';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium, firefox, webkit, type BrowserType } from 'playwright';
import { preview } from 'vite';
import { frameMs, saveKey, record, installClock } from './keyboard';

// Run the same input log in isolated browser contexts. Pacing is independent
// of simulated time, so this is an endurance check, never an FPS measurement.
const accelerated = process.argv.includes('--fast');
const fallback = process.argv.includes('--webgl2');
const dir = 'artifacts/browser/' + (accelerated ? 'accelerated' : 'endurance');
mkdirSync(dir, { recursive: true });
const recording = await record(true, 1800);
writeFileSync(dir + '/inputs.json', JSON.stringify(recording));
const server = await preview({
  build: { outDir: process.env.REDLINE_BUILD_DIR ?? 'dist' },
  preview: { host: '127.0.0.1', port: 4191 },
});
const url = server.resolvedUrls?.local[0];
assert(url);
const embed = createServer((_, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(
    '<style>body{margin:0}iframe{border:0}</style><iframe width="960" height="540" sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="gamepad \'none\'; autoplay" src="' +
      url +
      '"></iframe>',
  );
});

async function run(engine: string, launcher: BrowserType, host: string) {
  const browser = await launcher.launch(engine === 'chrome' ? { channel: 'chrome' } : {});
  try {
    const errors: string[] = [];
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const proof = candidateRun(page, url!);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('crash', () => errors.push('crash'));
    page.on('console', (message) => {
      if (engine === 'chrome' && (message.type() === 'error' || graphicsError.test(message.text())))
        errors.push(message.text());
    });
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installClock, frameMs);
    await useEnglish(page);
    await useLicense(page);
    await page.goto(host);
    const game = page.frames().find((f) => f !== page.mainFrame());
    assert(game);
    await startShift(game);
    const start = Date.now();
    const checks = [];
    const name = dir + '/' + engine + (fallback ? '-webgl2' : '');
    let index = 0,
      peakCalls = 0,
      firstPeakFrame = 0,
      nextSample = 1000;
    const samples = [];
    let backend = '';
    for (const { frame, progression, report } of recording.trips) {
      while (index < frame) {
        const end = Math.min(frame, index + (accelerated ? 20 : 100));
        const batch: { draws: number[]; backend: string; heap: number | null } =
          await game.evaluate(
            async ({ keys, period }) => {
              let deadline = performance.now();
              const draws = [];
              const counts = window.drawCount;
              for (const key of keys) {
                deadline += period;
                const wait = deadline - performance.now();
                if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
                const before = counts.webgpu + counts.webgl2;
                window.replayKeys([key]);
                draws.push(counts.webgpu + counts.webgl2 - before);
              }
              const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } })
                .memory;
              return {
                draws,
                backend: counts.webgpu ? 'webgpu' : 'webgl2',
                heap: heap?.usedJSHeapSize ?? null,
              };
            },
            { keys: recording.frames.slice(index, end), period: accelerated ? 0 : frameMs },
          );
        if (!backend) backend = batch.backend;
        assert.equal(batch.backend, backend);
        if (engine === 'chrome') {
          assert.equal(backend, fallback ? 'webgl2' : 'webgpu');
          for (const count of batch.draws) {
            index++;
            assert(count > 0 && count <= 100, `${backend} frame ${index} drew ${count} calls`);
            if (count > peakCalls) {
              peakCalls = count;
              firstPeakFrame = index;
            }
          }
          assert.equal(index, end);
        } else index = end;
        assert.deepEqual(errors, []);
        if (index >= nextSample || index === frame) {
          if (index >= nextSample) nextSample += 1000;
          const elapsed = (Date.now() - start) / 1000;
          samples.push({ frame: index, elapsed, peakCalls, jsHeapBytes: batch.heap });
          console.log(engine, 'wall', elapsed.toFixed(1), 'sim', (index * frameMs) / 1000, 's');
          writeFileSync(
            name + '.json',
            JSON.stringify(
              {
                engine,
                backend,
                browser: browser.version(),
                elapsed,
                frame: index,
                checks,
                samples,
              },
              null,
              2,
            ),
          );
        }
      }
      const current: unknown = await game.evaluate(
        (k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown,
        saveKey,
      );
      assert.deepEqual(
        current,
        progression,
        engine + ' trip ' + report.callId + ' save mismatch: ' + JSON.stringify(current),
      );
      checks.push({
        call: report.callId,
        wallet: progression.wallet,
        net: report.totalPayout,
        frame,
      });
      console.log(engine, 'settled', report.callId, progression.wallet);
    }
    const elapsed = (Date.now() - start) / 1000;
    assert(accelerated || elapsed >= 1800);
    await page.reload();
    await page.waitForFunction(() => !!document.querySelector('iframe'), null, { polling: 100 });
    const fresh = page.frames().find((f) => f !== page.mainFrame());
    assert(fresh);
    await fresh.waitForFunction(
      (n) => document.body?.innerText.includes(n + ' trips'),
      checks.length,
      { polling: 100 },
    );
    assert.deepEqual(
      await fresh.evaluate(
        (k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown,
        saveKey,
      ),
      recording.trips.at(-1)?.progression,
    );
    assert.deepEqual(errors, []);
    const final = {
      candidate: await proof?.(),
      engine,
      backend,
      browser: browser.version(),
      accelerated,
      elapsed,
      frameMs,
      frames: index,
      peakCalls,
      firstPeakFrame,
      samples,
      simulatedSeconds: (index * frameMs) / 1000,
      checks,
      reload: true,
      errors,
    };
    writeFileSync(name + '.json', JSON.stringify(final, null, 2));
    console.log(engine, 'PASS', elapsed, checks.length);
  } finally {
    await browser.close();
  }
}
try {
  await new Promise<void>((resolve, reject) =>
    embed.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const addr = embed.address();
  assert(addr && typeof addr === 'object');
  const host = 'http://127.0.0.1:' + addr.port + '/';
  const targets = { chrome: chromium, firefox, webkit };
  const requested = process.argv.slice(2).filter((s) => s !== '--fast' && s !== '--webgl2');
  const engines = Object.entries(targets).filter(
    ([k]) => !requested.length || requested.includes(k),
  );
  assert(engines.length > 0);
  await Promise.all(
    engines.map(async ([engine, launcher]) => {
      try {
        await run(engine, launcher, host);
      } catch (e) {
        console.error(engine, e);
        process.exitCode = 1;
      }
    }),
  );
} finally {
  embed.close();
  await server.close();
}
