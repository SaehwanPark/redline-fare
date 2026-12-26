// Verify all fifteen independent, frozen validation inputs in the ZIP,
// including the two non-median laps not represented by the packaged AI.
// Park presentation during fast-forward. These are timing and storage checks.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { CircuitReplay } from '../../src/circuit-replay';
import { SETTINGS_KEY } from '../../src/settings-store';
import { decodeGhost, encodeGhost } from '../../src/shared/circuit/ghost';
import { legends } from '../../src/shared/circuit/legends';
import { parseSetup, recordKey } from '../../src/shared/circuit/setup';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import index from '../../src/data/generated/circuit-index.json';
import { holdCircuit } from '../art/zip-driver';
import { installDrawCounter } from '../browser/draw-calls';
import { makeInput } from '../headless/scenarios';
import { inspectStored } from './best';
import { hash } from './inputs';
import { observeLaps } from '../circuit/lap-observer';
import { withRelease, auditPage } from './release-site';

await withRelease(async (release, browser, url) => {
  const dir = join(release.root, 'limit-replay');
  mkdirSync(dir, { recursive: true });
  for (const car of legends)
    for (const seed of [14729, 58313, 91009]) {
      const name = car + '-north-' + seed;
      const source = join(release.root, 'limits', name);
      const expected = JSON.parse(readFileSync(source + '.json', 'utf8'));
      const tape = gunzipSync(readFileSync(source + '.f64.gz'));
      assert.equal(hash(tape), expected.input);
      assert.equal(tape.length, 32 * expected.ticks);
      const { time, splits } = expected.results[0];
      const original = readFileSync(source + '.ghost');
      assert.equal(hash(original), expected.ghost);
      const raw = decodeGhost(original, time);
      assert(raw);
      const setup = parseSetup({ id: 'north', group: 'legends', legend: car });
      const key = recordKey(setup, index.north.version, DEFAULT_SETTINGS);
      const ghost = encodeGhost(raw, key);
      for (const fallback of [false, true]) {
        const backend = fallback ? 'webgl2' : 'webgpu';
        const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
        const proof = auditPage(page, url);
        try {
          await page.addInitScript(installDrawCounter, fallback);
          await page.addInitScript(
            ({ k, setup }) => {
              localStorage.setItem(k, JSON.stringify({ language: 'en', muted: true }));
              localStorage.setItem('drive-lets-drive:circuit:v1', JSON.stringify(setup));
            },
            { k: SETTINGS_KEY, setup },
          );
          const stop = await release.observe(page, url, false);
          await page.goto(url);
          await page.click('.title-track');
          await page.evaluate(holdCircuit);
          await page.click('.ct-go');
          await page.waitForSelector('.ct-sectors');
          await page.waitForFunction(
            () => (window.zipSession!.renderer['playback'] as CircuitReplay).available,
          );
          await stop();
          await page.evaluate(observeLaps, expected.ticks);
          await page.evaluate(
            ({ data, u }) => {
              const axes = new Float64Array(
                Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer,
              );
              const session = window.zipSession!;
              for (let i = 0; i < axes.length; i += 4) {
                u.throttle = axes[i]!;
                u.brake = axes[i + 1]!;
                u.steer = axes[i + 2]!;
                u.mouseSteerNorm = axes[i + 3]!;
                session.step(u);
              }
              const blank = new Float32Array(0);
              session.draw(false);
              session.renderer.renderFrame(
                session.sim.getSnapshot(),
                1,
                1 / 60,
                1000 / 60,
                0,
                blank,
                blank,
                0,
              );
            },
            { data: tape.toString('base64'), u: makeInput(0, 0, 0, 0, false) },
          );
          const observed = await page.evaluate(() => window.finishLapObservation());
          assert.equal(observed.ticks, expected.ticks);
          assert.equal(observed.valid, 1);
          assert.equal(observed.errors, 0);
          assert.equal(observed.poses, expected.poses);
          assert.deepEqual(observed.times, [time]);
          assert.deepEqual(observed.sectors, [splits]);
          assert(observed.ghostTicks > 0.7 * expected.ticks);
          assert.equal(
            await page.evaluate(() => (window.drawCount.webgpu ? 'webgpu' : 'webgl2')),
            backend,
          );
          const stored = await inspectStored(page, {
            key,
            id: 'north',
            time,
            splits,
            trace: expected.trace,
            ghost,
          });
          const r = {
            ...(await proof()),
            tools: release.tools,
            chrome: browser.version(),
            car,
            seed,
            backend,
            key,
            input: expected.input,
            observed,
            stored,
          };
          writeFileSync(
            join(dir, name + '-' + backend + '.json'),
            JSON.stringify(r, null, 2) + '\n',
          );
          console.log(backend, car, seed, time, observed.ticks);
        } finally {
          await page.close();
        }
      }
    }
});
