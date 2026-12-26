import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { candidateRun } from '../art/served';
import { chromeBuild } from '../browser/production';
import { installClock } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';
import { framePeriod, navigatorFor, play, rest } from '../legends/browser-input';
import { sourceRevision } from '../headless/revision';
import { SETTINGS_KEY } from '../../src/settings-store';
import { formatTime } from '../../src/shared/circuit/timing';
import { recordInputs } from '../circuit/production-record';
import { hash } from '../legends/inputs';
import { referenceFor } from '../../src/data/circuit-references';
import { parseSetup } from '../../src/shared/circuit/setup';

const root = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/competition/ghosts';
mkdirSync(root, { recursive: true });
const run = await recordInputs('gp', 0, 'keyboard');
const time = formatTime(referenceFor(parseSetup({}), 1)!.time);
await chromeBuild(async (browser, url, fallback) => {
  const backend = fallback ? 'webgl2' : 'webgpu';
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const nav = navigatorFor(page, 'keyboard');
  const wait = async (text: string) => {
    for (let n = 0; n < 120; n++) {
      await rest(page);
      if ((await page.innerText('.ct-clock')).includes(text)) return;
      await page.waitForTimeout(20);
    }
    throw Error('Missing ' + text);
  };
  const saved = async () => {
    const result = await page.evaluate(async (key) => {
      const ghost = await new Promise<number[]>((resolve, reject) => {
        const open = indexedDB.open('drive-lets-drive-replays');
        open.onsuccess = () => {
          const db = open.result;
          const r = db.transaction('laps').objectStore('laps').get(key);
          r.onsuccess = () => resolve(Array.from(r.result));
          r.onerror = () => reject(r.error);
          db.close();
        };
        open.onerror = () => reject(open.error);
      });
      return { record: JSON.parse(localStorage.getItem(key) ?? 'null'), ghost };
    }, run.key);
    assert.deepEqual(result.record, run.expected);
    assert.equal(hash(Uint8Array.from(result.ghost)), hash(run.ghost));
  };
  try {
    await page.addInitScript(installDrawCounter, fallback);
    await page.addInitScript(installClock, framePeriod);
    await page.addInitScript(
      (key) => localStorage.setItem(key, JSON.stringify({ language: 'en', muted: true })),
      SETTINGS_KEY,
    );
    const proof = candidateRun(page, url);
    await page.goto(url);
    await nav.enter();
    const faults = await page.evaluateHandle(() => {
      const original = window.fetch.bind(window);
      const state = { mode: 'offline', calls: 0, waiting: false, released: false };
      let deliver: () => void;
      window.fetch = async (input, options) => {
        if (!String(input).includes('/ghosts/')) return original(input, options);
        state.calls++;
        const mode = state.mode;
        state.mode = 'normal';
        if (mode === 'offline') throw new TypeError('Offline');
        if (mode === 'swapped') return original('./circuits/ghosts/gp-ff_exec.bin', options);
        if (mode === 'damaged') {
          const raw = new Uint8Array(await (await original(input, options)).arrayBuffer());
          raw[55] = raw[55]! ^ 1;
          return new Response(raw);
        }
        if (mode === 'late') {
          // Deliberately ignore cancellation to exercise the generation check.
          const response = await original(input);
          state.waiting = true;
          await new Promise<void>((resolve) => {
            deliver = resolve;
          });
          state.released = true;
          return response;
        }
        return original(input, options);
      };
      return {
        state,
        release() {
          deliver();
        },
      };
    });
    await page.click('.ct-road-ghost');
    await nav.launch();
    await wait('AI ghost unavailable');
    const stats = await play(page, { device: 'keyboard', axes: run.axes });
    await wait(formatTime(run.expected.time));
    await saved();
    await page.click('.ct-retry');
    await wait(time);
    await nav.pause();
    await nav.leave();
    const cases = ['damaged', 'swapped', 'late'];
    for (const mode of cases) {
      await faults.evaluate((f, m) => {
        f.state.mode = m;
      }, mode);
      await nav.launch();
      if (mode === 'late') {
        await page.waitForFunction((f) => f.state.waiting, faults, { polling: 20 });
        await nav.ghost();
        await nav.ghost();
        await wait('Personal ghost');
        await faults.evaluate((f) => f.release());
        await page.waitForFunction((f) => f.state.released, faults, { polling: 20 });
        await page.waitForTimeout(100);
        await rest(page);
        assert.equal(await page.innerText('.ct-ghost-source'), 'Personal ghost');
        await nav.ghost();
      } else {
        await wait('AI ghost unavailable');
        await page.click('.ct-retry');
      }
      await wait(time);
      await saved();
      await nav.pause();
      await nav.leave();
    }
    const requests = await faults.evaluate((f) => f.state.calls);
    assert.equal(requests, 8);
    assert.deepEqual(errors, []);
    writeFileSync(
      root + '/' + backend + '-faults.json',
      JSON.stringify({
        candidate: await proof?.(),
        revision: sourceRevision(),
        chrome: browser.version(),
        backend,
        cases: ['offline', ...cases],
        requests,
        stats,
        input: hash(Float64Array.from(run.axes)),
        ghost: hash(run.ghost),
        time: run.expected.time,
        errors,
      }),
    );
    console.log(backend, requests, stats);
  } catch (e) {
    console.error(errors, await page.innerText('body'));
    throw e;
  } finally {
    await page.close();
  }
});
