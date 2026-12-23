import { candidateRun } from '../art/served';
import { graphicsError } from './graphics-errors';
import { useLicense } from './licensed';
import { useEnglish } from './language';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { assets, software } from '../../assets-manifest.json';
import { version } from '../../package.json';
import { installDrawCounter } from './draw-calls';
import { chromeBuild } from './production';

const dir = process.env.REDLINE_CREDITS_DIR ?? 'artifacts/browser/credits';
mkdirSync(dir, { recursive: true });
const map = assets.find((a) => a.download)!;
const font = assets.find((a) => a.notice)!;

await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({
    viewport: { width: 800, height: 480 },
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(12000);
  const backend = fallback ? 'webgl2' : 'webgpu';
  const prefix = dir + '/' + backend;
  const proof = candidateRun(page, url);
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  page.on('request', (req) => {
    const resource = new URL(req.url());
    if (resource.origin !== new URL(url).origin && resource.protocol.startsWith('http'))
      errors.push('Unexpected external resource ' + resource.host);
    requests.push(resource.pathname);
  });
  await page.addInitScript(installDrawCounter, fallback);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const card = page.locator('.credits-menu');
  const fits = async () => {
    assert(
      await card.evaluate((n) => {
        const list = n.querySelector('.credit-list, .credit-text')!;
        return (
          n.scrollHeight <= n.clientHeight &&
          n.scrollWidth <= n.clientWidth &&
          list.scrollWidth <= list.clientWidth
        );
      }),
      'Clipped credits',
    );
  };
  let nextClick = 0;
  const download = async (name: string) => {
    // With the circuit maps this test can otherwise issue eleven downloads
    // in one second. Space out the clicks, still comparing every response.
    const delay = nextClick - performance.now();
    if (delay > 0) await page.waitForTimeout(delay);
    nextClick = performance.now() + 175;
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name, exact: true }).click(),
    ]);
    return readFileSync(await download.path());
  };
  const compare = async (name: string, source: string) => {
    await button(name + ' license').click();
    const original = readFileSync(source);
    const pre = card.locator('pre');
    assert.equal(await pre.textContent(), original.toString());
    await fits();
    assert(original.equals(await download('Download')), name + ' download differs from original');
    if (name === 'Rapier') await page.screenshot({ path: prefix + '-license.png' });
    await button('Back').click();
  };
  try {
    await useEnglish(page);
    await useLicense(page);
    await page.goto(url);
    await button('Credits').click();
    await card.waitFor();
    await fits();
    assert((await card.innerText()).includes('v' + version));
    assert((await card.innerText()).includes('© OpenStreetMap contributors'));
    assert(
      !requests.some((path) => path.includes('/licenses/') || path.endsWith('/LICENSE')),
      'Notices fetched before use',
    );
    assert.equal(
      await card.getByRole('link', { name: map.license, exact: true }).getAttribute('href'),
      map.licenseUrl,
    );
    for (const asset of assets.filter((a) => a.download)) {
      assert((await download('Download map · ' + asset.name)).equals(readFileSync(asset.path)));
    }
    await compare(font.name!, 'public/' + font.notice);
    await page.setViewportSize({ width: 960, height: 540 });
    await page.screenshot({ path: prefix + '-overview.png' });
    await button(`Assets (${assets.length})`).click();
    await fits();
    const manifest = await download('Asset manifest');
    assert(manifest.equals(readFileSync('assets-manifest.json')));
    const table = (await download('Download credits')).toString();
    assert(table.startsWith(readFileSync('ASSETS_LICENSE.md', 'utf8')));
    const rows = await card.locator('article').evaluateAll((nodes) =>
      nodes.map((n) => ({
        text: n.textContent!,
        source: n.querySelector('a')!.getAttribute('href'),
      })),
    );
    assert.equal(rows.length, assets.length);
    for (const [i, a] of assets.entries()) {
      const row = rows[i]!;
      assert.equal(row.source, a.sourceUrl);
      for (const value of [a.path, a.author, a.purpose, a.license]) {
        assert(row.text.includes(value), value);
        assert(table.includes(value));
      }
      assert.equal(row.text.includes('· Modified'), a.modified);
    }
    await page.screenshot({ path: prefix + '-assets.png' });
    await card.locator('article').last().scrollIntoViewIfNeeded();
    await button(`Software (${software.length})`).click();
    await fits();
    for (const entry of software) {
      assert.equal(
        await card
          .locator('article')
          .filter({ hasText: entry.name })
          .locator('a')
          .getAttribute('href'),
        entry.sourceUrl,
      );
      assert(table.includes('](' + entry.notice + ')'));
      await compare(entry.name, entry.notice.replace(/^licenses\//, 'node_modules/'));
    }
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'hidden' });
    await page.keyboard.press('f');
    await page.getByText(/Pick up ·/).waitFor();
    await page.keyboard.press('p');
    await button('Credits').click();
    await button('Close credits').click();
    await button('Resume').click();
    await page.getByText(/Pick up ·/).waitFor();
    const draws = await page.evaluate(() => window.drawCount);
    assert(draws[backend] > 0);
    assert.deepEqual(errors, []);
    const result = {
      candidate: await proof?.(),
      chrome: browser.version(),
      version,
      backend,
      assets: rows.length,
      notices: [font.name, ...software.map((s) => s.name)],
      downloads: ['map', 'markdown', 'manifest', 'all notices'],
      errors,
    };
    console.log(result);
    writeFileSync(prefix + '.json', JSON.stringify(result, null, 2) + '\n');
  } finally {
    await page.close();
  }
});
