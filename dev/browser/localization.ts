import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright';
import { SAVE_KEY } from '../../src/progression-store';
import { createInitialProgression } from '../../src/shared/progression';
import { encodeBackup } from '../../src/shared/save-backup';
import { chromeBuild } from './production';

const dir = 'artifacts/browser/languages';
mkdirSync(dir, { recursive: true });

async function clearLayout(page: Page, selectors: string[]) {
  const boxes = [];
  const viewport = page.viewportSize()!;
  for (const selector of selectors) {
    const loc = page.locator(selector);
    const b = await loc.boundingBox();
    assert(
      b &&
        b.x >= 0 &&
        b.y >= 0 &&
        b.x + b.width <= viewport.width + 1 &&
        b.y + b.height <= viewport.height + 1,
      selector + ' outside viewport',
    );
    assert(await loc.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), selector + ' overflows');
    for (const other of boxes)
      assert(
        b.y + b.height <= other.y ||
          other.y + other.height <= b.y ||
          b.x + b.width <= other.x ||
          other.x + other.width <= b.x,
        selector + ' overlaps ' + other.selector,
      );
    boxes.push({ ...b, selector });
  }
}
await chromeBuild(async (browser, url, fallback) => {
  const page = await browser.newPage({
    viewport: { width: 800, height: 500 },
    reducedMotion: 'reduce',
  });
  if (fallback)
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  const prefix = dir + '/' + (fallback ? 'webgl2' : 'webgpu');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const snap = async (name: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: prefix + '-' + name + '.png' });
  };
  async function checkLanguage(ko: boolean) {
    await button(ko ? '도심 주행' : 'City driving').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), ko ? 'ko' : 'en');
    await page.getByRole('img', { name: ko ? '3D 주행 화면' : '3D driving viewport' }).waitFor();
    assert.equal(await button(ko ? '한국어' : 'English').getAttribute('aria-pressed'), 'true');
    await clearLayout(page, ['.language-picker', '.title-content', '.title-bottom']);
  }
  try {
    await page.goto(url + '?seed=20261219');
    await checkLanguage(true);
    await snap('ko');
    await button('English').click();
    await checkLanguage(false);
    await page.reload();
    await checkLanguage(false);
    await snap('en');
    await button('Settings').click();
    await button('Assists').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: '한국어' }).click();
    assert.equal(await dialog.getByRole('slider', { name: '조향 반응' }).inputValue(), '100');
    for (const tab of ['주행 보조', '조작', '소리', '화면']) {
      await dialog.getByRole('button', { name: tab, exact: true }).click();
      await clearLayout(page, [
        '.settings-menu header',
        '.settings-tabs',
        '.settings-content',
        '.settings-menu footer',
      ]);
      await snap(tab);
    }
    await button('완료').click();
    await page.reload();
    await checkLanguage(true);
    await button('도심 주행').click();
    await button('차고').click();
    await dialog.getByText('스포츠 스프링', { exact: true }).waitFor();
    await snap('garage');
    await clearLayout(page, ['.hud-garage-header', '.hud-vehicle-list', '.hud-upgrade-list']);
    await button('닫기 (G)').click();
    await button('백업').click();
    const restore = (data: string) =>
      page.locator('input[type=file]').setInputFiles({
        name: 'restore.json',
        mimeType: 'application/json',
        buffer: Buffer.from(data),
      });
    await restore('bad');
    await page.getByText(/올바른/).waitFor();
    await snap('error');
    const state = { ...createInitialProgression('ff_compact', 217), license: 'issued' as const };
    await restore(await encodeBackup(state));
    await button('기록 교체').waitFor();
    await clearLayout(page, ['.backup-comparison', '.backup-menu footer']);
    await snap('restore');
    await button('기록 교체').click();
    await page.getByText(/기록을 복원했습니다/).waitFor();
    assert.deepEqual(
      await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), SAVE_KEY),
      state,
    );
    await button('백업 닫기').click();
    await button('운행 시작').click();
    await button('수락 (F)').waitFor();
    const offer = page.getByRole('region', { name: '운송 요청' });
    assert.equal(
      await offer.getByRole('group', { name: '승차 지점' }).innerText(),
      'City Hall North Plaza',
    );
    assert.equal(
      await offer.getByRole('group', { name: '하차 지점' }).innerText(),
      'I-676 Old City Exit',
    );
    await page.getByRole('img', { name: '자동 확대·축소 미니맵', exact: true }).waitFor();
    await clearLayout(page, ['.hud-call-card', '.hud-map', '.hud-tacho', '.hud-tools']);
    await snap('offer');
    await button('수락 (F)').click();
    await page.getByRole('region', { name: '승차 지점' }).waitFor();
    await page.getByRole('img', { name: '자동 확대·축소 미니맵 · P 승차 지점' }).waitFor();
    await page.getByRole('img', { name: '0 km/h · 기어 1' }).waitFor();
    await clearLayout(page, [
      '.hud-ride-card',
      '.hud-nav-banner',
      '.hud-ride-hint',
      '.hud-map',
      '.hud-tacho',
    ]);
    await snap('pickup');
    await button('일시정지').click();
    await button('설정').click();
    await dialog.getByRole('button', { name: 'English' }).click();
    await button('Done').click();
    await button('Resume').click();
    await page.getByRole('region', { name: 'Pickup' }).waitFor();
    await page.getByRole('img', { name: 'Auto-zoom minimap · P Pickup' }).waitFor();
    await page.getByRole('img', { name: '0 km/h · Gear 1' }).waitFor();
    await clearLayout(page, [
      '.hud-ride-card',
      '.hud-nav-banner',
      '.hud-ride-hint',
      '.hud-map',
      '.hud-tacho',
    ]);
    assert.deepEqual(errors, []);
    console.log(prefix, 'PASS');
  } finally {
    await page.close();
  }
});
