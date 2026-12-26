import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { uncachedNavigations } from '../art/served';
import { observeContest } from '../duel/watch';
import { build, folder, verifiedSite } from '../mountain/site';
import type { Inputs } from './candidate-inputs';
import { runRound } from './candidate-round';
import { installDrawCounter } from '../browser/draw-calls';
import { gallery, reconnect } from './candidate-return';
import { previousUser, prepare, commute } from './candidate-trip';

const gl = process.argv.includes('--gl');
const engine = gl ? 'gl' : 'gpu';
const inputs: Inputs = JSON.parse(
  gunzipSync(readFileSync(join(folder, 'inputs.json.gz'))).toString(),
);
const { manifest, serve } = verifiedSite();
assert.equal(inputs.zip, manifest.zip);
const server = await serve();
const browser = await chromium.launch({ channel: 'chrome' });
const profile = await previousUser(browser, server.url, gl);
let page = await profile.newPage();
const errors: string[] = [];
profile.on('weberror', (e) => errors.push(e.error().message));
page.on('dialog', (dialog) => {
  errors.push(dialog.message());
  void dialog.dismiss();
});
const shot = async (stage: string) => {
  await page.screenshot({
    path: join(folder, 'chain-' + engine + '-' + stage + '.jpg'),
    quality: 91,
  });
};
try {
  const proof = await uncachedNavigations(page, server.url);
  assert(proof);
  const detach = await observeContest(page, server.url, build);
  await prepare(page, gl);
  const city = await commute(page, server.url, gl, inputs.city, shot);
  const race = await runRound(page, inputs, gl, true, shot);
  const duel = await runRound(page, inputs, gl, false, shot);
  const viewed = await gallery(page, race, duel, shot);
  await detach();
  const receipt = await proof();
  assert.equal(receipt.zip, manifest.zip);
  await page.close();
  page = await profile.newPage();
  const collect = await uncachedNavigations(page, server.url);
  assert(collect);
  await page.addInitScript(installDrawCounter, gl);
  const restored = await reconnect(page, server.url, gl, inputs.city, race, duel, shot);
  assert.deepEqual(restored.slots, viewed);
  assert(await page.evaluate((gl) => window.drawCount[gl ? 'webgl2' : 'webgpu'] > 0, gl));
  const reopened = await collect();
  assert.equal(reopened.zip, manifest.zip);
  assert.deepEqual(errors, []);
  const data = {
    version: browser.version(),
    gl,
    city,
    race,
    duel,
    restored,
    errors,
    receipt,
    reopened,
  };
  writeFileSync(join(folder, 'chain-' + engine + '.json.gz'), gzipSync(JSON.stringify(data)));
} catch (err) {
  console.error(errors, page.url(), (await page.locator('body').innerText()).slice(0, 620));
  await shot('failure');
  throw err;
} finally {
  await browser.close();
  await server.close();
}
