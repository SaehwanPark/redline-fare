import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { chromium, type Page } from 'playwright';
import { productId, previousId } from '../../src/shared/storage-keys';
import { SAVE_KEY } from '../../src/progression-store';
import { SETTINGS_KEY } from '../../src/settings-store';
import { installDrawCounter } from '../browser/draw-calls';
import { projectSite } from './project-site';
import { archived, installPersonal, verifyPersonal } from './previous';

const site = await projectSite();
const browser = await chromium.launch({ channel: 'chrome' });
const folder = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/drive/61c/site';
mkdirSync(folder, { recursive: true });
const fixture = JSON.parse(
  gunzipSync(readFileSync('docs/data/drive/61a/saves.json.gz')).toString(),
)[2];
const storage = fixture.storage as Record<string, string>;
const settings = previousId + ':settings:v1';
const solo = archived().find((r) => r.id === 'gp' && r.car === 'ff_compact')!;
const rows: object[] = [];
const label = (en: boolean) => (en ? "Drive, Let's Drive!" : '운전하자운전');

async function verifyFiles(page: Page, url: string) {
  const entries = [['', site.files.get('index.html')!] as const, ...site.files];
  for (let i = 0; i < entries.length; i += 4)
    await Promise.all(
      entries.slice(i, i + 4).map(async ([name, expected]) => {
        const response = await page.request.get(url + name);
        try {
          assert.equal(response.status(), 200, url + name);
          assert.equal(response.url(), url + name);
          assert(expected.equals(await response.body()), 'Unexpected bytes at ' + url + name);
        } finally {
          await response.dispose();
        }
      }),
    );
  console.log('Matched', url, site.files.size, 'files plus root');
}

async function check(url: string, gl: boolean, en: boolean, width: number) {
  const language = en ? 'en' : 'ko';
  const height = width === 800 ? 500 : width === 1440 ? 900 : 1080;
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(20000);
  const prefix = [new URL(url).pathname.split('/')[1], gl ? 'gl' : 'gpu', language, width].join(
    '-',
  );
  const errors: string[] = [];
  const seen = new Set<string>();
  const reads: Promise<void>[] = [];
  const screen = async (name: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: folder + '/' + prefix + '-' + name + '.jpg', quality: 91 });
  };
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (resp) => {
    const address = resp.url();
    if (!address.startsWith('http')) return;
    const file = address.slice(url.length).split('?')[0] || 'index.html';
    if (!address.startsWith(url) || resp.status() !== 200 || !site.files.has(file)) {
      errors.push(resp.status() + ' ' + address);
      return;
    }
    if (seen.has(file)) return;
    seen.add(file);
    reads.push(
      resp
        .body()
        .then((body) => {
          if (!site.files.get(file)!.equals(body)) errors.push('Page bytes ' + file);
        })
        .catch(() => {
          errors.push('Missing bytes ' + file);
        }),
    );
  });
  await page.addInitScript(installDrawCounter, gl);
  await page.addInitScript(
    ({ source, settings, language }) => {
      if (!localStorage.getItem(settings)) {
        for (const [key, value] of Object.entries(source)) localStorage.setItem(key, value);
        localStorage.setItem(settings, JSON.stringify({ language, muted: true }));
      }
    },
    { source: storage, settings, language },
  );
  const menu = async () => {
    await page.locator('.title-city').waitFor();
    await page.locator('h1 img').evaluate((el) => (el as HTMLImageElement).decode());
    assert.equal(await page.title(), label(en));
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    await page.getByRole('heading', { name: label(en), exact: true }).waitFor();
    const meta = await page.evaluate(() =>
      Object.fromEntries(
        Array.from(document.querySelectorAll('meta')).map((m) => [
          m.name || m.getAttribute('property'),
          m.content,
        ]),
      ),
    );
    for (const key of ['application-name', 'og:title']) assert.equal(meta[key], label(en));
    assert.equal(meta['og:locale'], en ? 'en_US' : 'ko_KR');
    assert.equal(meta['og:description'], meta.description);
    for (const place of en
      ? ['Philadelphia', 'Nürburgring', 'Mount Haruna', 'practice']
      : ['필라델피아', '뉘르부르크링', '하루나산', '연습'])
      assert(meta.description?.includes(place), place);
    assert.equal(meta['og:url'], 'https://saehwanpark.github.io/' + productId + '/');
    assert.equal(meta['og:image'], meta['og:url'] + 'drive-card.jpg');
    assert.equal(await page.locator('.title-car,.title-location,.title-license').count(), 0);
    assert.match(await page.innerText('.title-trophies'), /3\s*\/90/);
    assert.equal(await page.locator('.title-routes button').count(), 4);
  };
  let release!: () => void;
  const ready = new Promise<void>((r) => (release = r));
  await page.route(
    '**/assets/index-*.js',
    async (route) => {
      await ready;
      await route.continue();
    },
    { times: 1 },
  );
  try {
    await page.goto(url + '?seed=71', { waitUntil: 'commit' });
    await page.locator('#loading .mark').waitFor();
    assert.equal(await page.title(), label(en));
    assert.equal(
      await page.innerText('#loading span:visible'),
      en ? 'Preparing your drive…' : '주행 준비 중…',
    );
    const logo = 'drive-lets-drive-' + language + '.svg';
    assert(
      (
        await page.locator('#loading .mark').evaluate((e) => getComputedStyle(e).backgroundImage)
      ).includes(logo),
    );
    await screen('loading');
    release();
    await menu();
    await screen('title');
    const initial = [...seen];
    assert(initial.includes(logo));
    assert(
      !initial.some(
        (p) =>
          p.endsWith('.ogg') ||
          p.includes('ghosts/') ||
          p.startsWith('licenses/') ||
          p.endsWith('drive-card.jpg'),
      ),
    );
    const brand = await page.locator('.title-routes').ariaSnapshot();
    for (const item of en
      ? ['City driving', 'Circuit driving', 'Mountain Pass', 'Driving practice']
      : ['도심 주행', '서킷 주행', '산길 주행', '운전 연습'])
      assert(brand.includes(item), brand);
    await page.locator('.language-picker button').nth(Number(!en)).click();
    assert.equal(await page.title(), label(!en));
    await page.locator('.language-picker button').nth(Number(en)).click();
    await menu();
    const buttons = page.locator('.title-links button');
    await buttons.nth(0).click();
    await page.locator('.settings-menu').waitFor();
    await screen('settings');
    await page.keyboard.press('Escape');
    await buttons.nth(1).click();
    await page
      .locator('.backup-menu input[type=file]')
      .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{') });
    await page
      .locator('.backup-menu [role=alert]')
      .filter({ hasText: label(en) })
      .waitFor();
    await screen('error');
    await page.keyboard.press('Escape');
    await buttons.nth(2).click();
    const hero = page.locator('.credit-hero');
    await hero.waitFor();
    assert((await hero.innerText()).includes(label(en)));
    const build = await hero.locator('small').innerText();
    assert.match(build, /^v\d+\.\d+\.\d+$/);
    assert.equal(await hero.locator('img').getAttribute('src'), './' + logo);
    assert.equal(
      await hero.locator('a').getAttribute('href'),
      'https://github.com/SaehwanPark/' + productId,
    );
    await screen('credits');
    await hero.locator('button').click();
    await page.locator('pre.credit-text').waitFor();
    assert.equal(
      await page.locator('pre.credit-text').textContent(),
      site.files.get('LICENSE')!.toString(),
    );
    await page.goto(url);
    await menu();
    await page.locator('.title-city').click();
    await page.locator('.title-garage').waitFor();
    assert.match(await page.innerText('.title-car'), /911 Heritage/);
    await screen('city');
    await page.locator('.title-back').click();
    await page.locator('.title-center').click();
    await page.locator('.dc-grid').waitFor();
    await screen('practice');
    await page.goto(url + '?center=practice&subject=free&skip=1');
    await page.locator('.dc-speed').waitFor();
    await screen('direct');
    await page.goto(url);
    await menu();
    await page.locator('.title-pass').click();
    await page.locator('.mp-rule').selectOption('solo');
    await screen('mountain');
    await page.locator('.mp-go').click();
    await page.locator('.mp-route').waitFor();
    assert(!(await page.innerText('body')).includes('Broad Street'));
    await screen('pass');
    await page.goto(url);
    await menu();
    await installPersonal(page, [solo]);
    await page.evaluate(({ key, config }) => localStorage.setItem(key, JSON.stringify(config)), {
      key: productId + ':circuit:v1',
      config: solo.setup,
    });
    await page.locator('.title-track').click();
    await page.locator('.ct-go').waitFor();
    await screen('track');
    const missing: string[] = [];
    await page.exposeFunction('reportMissing', (text: string) => missing.push(text));
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        const message = document.querySelector('.ct-ghost-source')?.textContent ?? '';
        if (/개인 고스트 없음|Personal ghost unavailable/.test(message)) {
          observer.disconnect();
          void Reflect.get(window, 'reportMissing')(message);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await page.locator('.ct-go').click();
    await page
      .locator('.ct-ghost-source')
      .filter({ hasText: /^(개인 최고 고스트|Personal ghost)$/ })
      .waitFor();
    const ghost = await verifyPersonal(page, solo);
    await screen('solo');
    assert.deepEqual(missing, []);
    await page.goto(url);
    await menu();
    await page.locator('.title-track').click();
    await page.locator('.ct-road-ghost').click();
    await page.locator('.ct-go').click();
    await page
      .locator('.ct-ghost-source')
      .filter({ hasText: /\d:\d\d\./ })
      .waitFor();
    await screen('reference');
    await Promise.all(reads);
    for (const file of ['circuits/gp.json', 'circuits/haruna.json', 'LICENSE'])
      assert(seen.has(file), file);
    assert([...seen].some((p) => p.includes('ghosts/') && p.endsWith('.bin')));
    const state = await page.evaluate(
      ({ save, original, settings }) => ({
        draws: window.drawCount,
        progress: localStorage.getItem(save),
        previous: localStorage.getItem(original),
        language: JSON.parse(localStorage.getItem(settings)!).language,
      }),
      { save: SAVE_KEY, original: previousId + ':progression:v1', settings: SETTINGS_KEY },
    );
    assert.equal(state.progress, storage[previousId + ':progression:v1']);
    assert.equal(state.previous, state.progress);
    assert.equal(state.language, language);
    assert((gl ? state.draws.webgl2 : state.draws.webgpu) > 0);
    assert.deepEqual(errors, []);
    rows.push({
      prefix,
      build,
      initial,
      seen: [...seen],
      ghost,
      brand,
      draws: state.draws,
      errors,
    });
    console.log(prefix, build, seen.size, ghost);
  } catch (error) {
    console.error(prefix, errors, (await page.locator('body').innerText()).slice(0, 650));
    await screen('failure');
    throw error;
  } finally {
    release();
    await page.close();
  }
}
try {
  const quick = process.argv.includes('--quick');
  for (const [i, url] of site.urls.entries()) {
    const first = await browser.newPage();
    await verifyFiles(first, url);
    await first.close();
    for (const gl of quick ? [false] : [false, true])
      for (const en of quick ? [true] : [false, true]) {
        await check(url, gl, en, en === gl ? 800 : i === Number(gl) ? 1440 : 1920);
      }
    if (quick) break;
  }
  if (!quick)
    writeFileSync(
      folder + '/site.json.gz',
      gzipSync(JSON.stringify({ version: browser.version(), files: site.files.size, rows })),
    );
} finally {
  await browser.close();
  site.close();
}
