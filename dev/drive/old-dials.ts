// Point REDLINE_BUILD_DIR at the unpacked 1.69.1 build.
import { preview } from 'vite';
import { chromium, type Page } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { useLicense } from '../browser/licensed';
import { installDrawCounter } from '../browser/draw-calls';

export async function measureDigits(page: Page, selector: string) {
  return page.locator(selector).evaluate((node) => {
    const style = getComputedStyle(node);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    const glyph = ctx.measureText('100');
    return {
      font: style.fontSize,
      height: glyph.actualBoundingBoxAscent + glyph.actualBoundingBoxDescent,
    };
  });
}
if (process.argv[1]?.endsWith('/old-dials.ts')) {
  const server = await preview({
    build: { outDir: process.env.REDLINE_BUILD_DIR ?? 'dist' },
    preview: { host: '127.0.0.1' },
  });
  const url = server.resolvedUrls!.local[0]!;
  const browser = await chromium.launch({ channel: 'chrome' });
  const folder = 'artifacts/drive/53a-before';
  mkdirSync(folder, { recursive: true });
  const results = [];
  try {
    for (const gl of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.addInitScript(installDrawCounter, gl);
      await useLicense(page);
      for (const [scene, selector] of Object.entries({
        city: '.hud-speed',
        practice: '.dc-speed>b',
        circuit: '.ct-speed strong',
        mountain: '.mp-speed b',
      })) {
        await page.goto(
          url + (scene === 'practice' ? '?center=practice&subject=free&skip=1' : '?seed=71'),
        );
        if (scene === 'city') await page.locator('.title-drive').click();
        if (scene === 'mountain' || scene === 'circuit') {
          await page.locator('.title-pass').waitFor();
          await page.keyboard.press(scene === 'mountain' ? 'h' : 'c');
          await page.locator(scene === 'mountain' ? '.mp-go' : '.ct-go').click();
        }
        const result = await measureDigits(page, selector);
        const name = scene + (gl ? '-gl' : '-gpu');
        await page.screenshot({ path: folder + '/' + name + '.jpg' });
        console.log(name, result);
        results.push({ name, ...result });
      }
      await page.close();
    }
    writeFileSync(folder + '/baseline.json', JSON.stringify(results, null, 2) + '\n');
  } finally {
    await browser.close();
    await server.close();
  }
}
