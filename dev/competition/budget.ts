import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { withPreview } from '../circuit/preview';
import { installDrawCounter } from '../browser/draw-calls';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import type { CircuitField } from '../../src/core/competition/field';

declare global {
  interface Window {
    testField: CircuitField;
    testPanners: PannerNode[];
  }
}
const root = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/28';
const battle = process.argv.includes('--battle');
const grid = Number(process.argv.find((s) => s.startsWith('--race='))?.slice(7) ?? 0);
assert([0, 2, 4, 6, 8].includes(grid) && !(battle && grid));
const night = process.argv.includes('--night');
const quick = process.argv.includes('--quick');
const seconds = quick ? 10 : 180;
const dir = root + (quick ? '/quick' : '/budget');
mkdirSync(dir, { recursive: true });
const revision = sourceRevision();
await withPreview(
  async (url) => {
    const browser = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-precise-memory-info'],
    });
    try {
      for (const fallback of [false, true]) {
        const backend = fallback ? 'webgl2' : 'webgpu';
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
          deviceScaleFactor: 1,
        });
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text());
        });
        await page.addInitScript(installDrawCounter, fallback);
        await page.addInitScript((key) => {
          localStorage.setItem(
            key,
            JSON.stringify({ language: 'en', muted: false, graphics: 'adaptive' }),
          );
          window.testPanners = [];
          const create = AudioContext.prototype.createPanner;
          AudioContext.prototype.createPanner = function () {
            const node = create.call(this);
            window.testPanners.push(node);
            return node;
          };
        }, SETTINGS_KEY);
        await page.goto(url);
        await page.click('.title-track');
        await page.locator('.ct-routes button').nth(1).click();
        if (grid) {
          await page.click('.ct-race');
          await page.selectOption('.ct-count', String(grid));
        } else if (battle) {
          await page.click('.ct-battle');
          await page.locator('.ct-battle-route select').first().selectOption('3');
        } else {
          await page.locator('.ct-setup>.ct-choice:first-child button').nth(1).click();
          await page.check('.ct-live-option');
        }
        await page.locator('.ct-selects select').first().selectOption('rr_classic');
        if (night) await page.locator('.ct-selects select').nth(1).selectOption('late_night');
        await page.click('.ct-go');
        await page.waitForFunction(
          (size) =>
            window.testField?.cars.length === size &&
            window.circuitHooks.renderer.stats.drawCalls > 0,
          grid || 2,
        );
        await page.keyboard.press('Shift');
        await page.waitForTimeout(600);
        await page.screenshot({ path: dir + '/' + backend + '-start.png' });
        console.log(new Date(), backend, 'start', seconds);
        const result = await page.evaluate(
          async ({ seconds, grid }) => {
            const { testField: field, circuitHooks: hooks, drawCount: counter } = window;
            const player = field.cars[0]!,
              rival = field.cars[1]!;
            const opening = field.cars.map((c) => c.state.tick);
            const step = hooks.step;
            let inputs = 0;
            hooks.step = () => {
              step(player.driver.drive(field.cars, 0));
              inputs++;
            };
            if (grid) {
              await new Promise<void>((resolve) => {
                const timer = {
                  frame() {
                    if (player.state.tick > 0) resolve();
                    else requestAnimationFrame(timer.frame);
                  },
                };
                requestAnimationFrame(timer.frame);
              });
            }
            const cold = performance
              .getEntriesByType('resource')
              .reduce((s, r) => s + (r as PerformanceResourceTiming).transferSize, 0);
            const values = new Float64Array((seconds * 300 + 50) * 10);
            let n = 0,
              then = 0,
              start = 0,
              previous = 0,
              panMin = Infinity,
              panMax = -Infinity;
            await new Promise<void>((resolve, reject) => {
              const timer = {
                frame(now: number) {
                  const count = counter.webgpu + counter.webgl2,
                    stats = hooks.renderer.stats;
                  if (then) {
                    values[n++] = now - then;
                    values[n++] = player.state.tick;
                    values[n++] = count - previous;
                    values[n++] = stats.drawCalls;
                    values[n++] = stats.drsScale;
                    values[n++] = stats.jsHeapMb ?? 0;
                    values[n++] = stats.physicsMs;
                    values[n++] = player.distance;
                    values[n++] = rival.distance;
                    values[n++] = player.contact.mask;
                  } else start = now;
                  for (let i = 0; i < window.testPanners.length; i++) {
                    const x = window.testPanners[i]!.positionX.value;
                    panMin = Math.min(panMin, x);
                    panMax = Math.max(panMax, x);
                  }
                  then = now;
                  previous = count;
                  if (n >= values.length) return reject(Error('Frame cap'));
                  if (now - start >= 1000 * seconds) resolve();
                  else requestAnimationFrame(timer.frame);
                },
              };
              requestAnimationFrame(timer.frame);
            });
            hooks.step = step;
            return {
              cold,
              panMin,
              panMax,
              frames: Array.from(values.subarray(0, n)),
              inputs: inputs - (grid ? 360 : 0),
              cars: field.cars.map((c, i) => c.state.tick - opening[i]!),
              opening,
              ticks: player.state.tick - opening[0]!,
              other: rival.state.tick - opening[1]!,
              webgpu: !!counter.webgpu,
            };
          },
          { seconds, grid },
        );
        await page.screenshot({ path: dir + '/' + backend + '-end.png' });
        const { frames, ...details } = result;
        const column = (k: number) => frames.filter((_, i) => i % 10 === k);
        const ms = column(0).sort((a, b) => a - b);
        const percentile = (p: number) => +ms[Math.ceil(ms.length * p) - 1]!.toFixed(3);
        const summary = {
          revision,
          backend,
          chrome: browser.version(),
          battle,
          grid,
          night,
          ...details,
          errors,
          seconds: ms.reduce((a, b) => a + b, 0) / 1000,
          count: ms.length,
          p95: percentile(0.95),
          p99: percentile(0.99),
          calls: Math.max(...column(2), ...column(3)),
          minScale: Math.min(...column(4)),
          peakHeap: Math.max(...column(5)),
          physics: Math.max(...column(6)),
          metres: column(7).at(-1),
        };
        console.log(JSON.stringify(summary));
        writeFileSync(
          dir + '/' + backend + '.json.gz',
          gzipSync(JSON.stringify({ summary, frames })),
        );
        await page.close();
        assert.deepEqual(errors, []);
        if (!quick) assert(result.panMin < -0.5 && result.panMax > 0.5);
        assert.equal(result.webgpu, !fallback);
        assert.equal(result.inputs, result.ticks);
        assert.equal(result.ticks, result.other);
        assert(result.cars.every((t) => t === result.ticks));
        assert(summary.metres! > 0 && result.panMax > result.panMin && Math.min(...column(2)) > 0);
        assert(
          summary.p95 <= 17 &&
            summary.p99 <= 33.4 &&
            summary.calls <= 100 &&
            summary.cold <= 20 * 1024 ** 2,
        );
      }
    } finally {
      await browser.close();
    }
  },
  false,
  true,
);
