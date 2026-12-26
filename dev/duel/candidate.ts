import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { productionSite } from '../browser/production';
import { candidateRun, type Manifest } from '../art/served';
import { navigatorFor, waitFor } from '../legends/browser-input';
import { click, select, watch } from './watch';
import { monitorMusic } from './music';
import { recordPage } from './recorder';
import { useLicense } from '../browser/licensed';

export const dir = resolve(process.env.REDLINE_CANDIDATE ?? 'artifacts/duel/40');
export const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
type Check = 'night' | 'swap' | 'race';
export async function candidate(
  name: Check,
  count: number,
  run: (page: Page, launch: () => Promise<void>) => Promise<object>,
  beforeMenu?: (page: Page) => Promise<void>,
) {
  const manifest: Manifest = JSON.parse(readFileSync(join(dir, 'candidate.json'), 'utf8'));
  const build = join(dir, 'site');
  assert.equal(hash(readFileSync(join(dir, 'sample.zip'))), manifest.zip);
  for (const [key, { sha256 }] of Object.entries(manifest.files))
    assert.equal(hash(readFileSync(join(build, key))), sha256, key);
  process.env.REDLINE_BUILD_DIR = build;
  process.env.REDLINE_CANDIDATE = dir;
  const server = await productionSite();
  const browser = await chromium.launch({ channel: 'chrome' });
  const viewport = name === 'night' ? { width: 1920, height: 1080 } : { width: 960, height: 540 };
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors: string[] = [],
    requests: string[] = [];
  const proof = candidateRun(page, server.url)!;
  try {
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.origin !== new URL(server.url).origin && u.protocol.startsWith('http'))
        errors.push('Nonlocal request ' + u.host);
      if (u.pathname.includes('/audio/')) requests.push(u.pathname.split('/').at(-1)!);
    });
    const detach = await watch(
      page,
      server.url,
      build,
      name === 'swap',
      name === 'race' ? 0.37 : 0.45,
    );
    if (name === 'night') await recordPage(page, count, false);
    else await page.addInitScript(monitorMusic, false);
    if (name === 'race') await useLicense(page);
    await page.goto(server.url);
    await beforeMenu?.(page);
    await navigatorFor(page, 'analog').enter();
    const launch = async () => {
      assert.deepEqual(requests, []);
      await page.screenshot({ path: join(dir, name + '-setup.png') });
      await click(page, '.ct-go');
      await waitFor(page, '.ct-live');
      await detach();
    };
    const report = await run(page, launch);
    const receipt = await proof();
    assert.equal(receipt.zip, manifest.zip);
    assert.deepEqual(errors, []);
    for (const effect of ['shift', 'tyre', 'kerb', 'wake']) {
      assert.equal(requests.filter((f) => f === 'circuit-' + effect + '.ogg').length, 1);
    }
    if (name === 'night') assert.equal(requests.length, 4);
    const data = {
      revision: manifest.revision,
      browser: browser.version(),
      viewport,
      receipt,
      errors,
      requests,
      ...report,
    };
    mkdirSync(join(dir, 'evidence'), { recursive: true });
    writeFileSync(join(dir, 'evidence', name + '.json'), JSON.stringify(data));
    console.log(name, manifest.zip, Object.keys(receipt.files).length, requests);
  } finally {
    await browser.close();
    await server.close();
  }
}

export async function selectDuel(page: Page, night: boolean) {
  await click(page, '.ct-battle');
  const fields = '.ct-rule + .ct-selects label:';
  if (night) await click(page, '.ct-routes button:nth-child(2)');
  else await click(page, '.ct-rule button:last-child');
  await select(page, fields + 'first-child select', night ? 'evo' : 'idr');
  if (night) {
    await select(page, fields + 'last-child select', 'late_night');
    await select(page, '.ct-format', 'open');
    await select(page, '.ct-opponent-car', 'idr');
    await select(page, '.ct-music-level', '0');
  } else await select(page, '.ct-battle-route label:first-child select', '1');
  assert.equal(await page.locator('.ct-battle-route label:last-child select').inputValue(), '1');
  assert.equal(await page.locator('.ct-level').inputValue(), 'Pro');
  assert.equal(await page.locator('.ct-guide-pace').inputValue(), 'sport');
  if (await page.locator('.guide-mode').count())
    assert.equal(await page.inputValue('.guide-mode'), 'compact');
  else assert(await page.locator('.ct-guide-enabled').isChecked());
}
