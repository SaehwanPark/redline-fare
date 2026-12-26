import { graphicsError } from './graphics-errors';
import { useLicense } from './licensed';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { build, preview } from 'vite';
import { installClock } from './keyboard';

export async function checkChrome(
  name: string,
  run: (page: Page, url: string, backend: string, base: string) => Promise<void>,
) {
  const outDir = mkdtempSync(join(tmpdir(), 'quality-'));
  const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/browser/' + name;
  mkdirSync(dir, { recursive: true });
  try {
    await build({
      build: { outDir },
      plugins: [
        {
          name: 'quality-observer',
          transformIndexHtml: {
            order: 'pre',
            handler: () => [
              {
                tag: 'script',
                attrs: { type: 'module', src: '/dev/browser/' + name + '-observer.ts' },
                injectTo: 'head',
              },
            ],
          },
        },
      ],
    });
    const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
    try {
      const url = server.resolvedUrls?.local[0];
      assert(url);
      const browser = await chromium.launch({ channel: 'chrome' });
      try {
        for (const backend of ['WebGPU', 'WebGL2']) {
          const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
          const errors: string[] = [];
          page.on('pageerror', (e) => {
            console.error(e);
            errors.push(e.message);
          });
          page.on('console', (m) => {
            if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
          });
          if (backend === 'WebGL2')
            await page.addInitScript(() =>
              Object.defineProperty(navigator, 'gpu', { value: undefined }),
            );
          await useLicense(page);
          await page.addInitScript(installClock, 50);
          await run(page, url, backend, join(dir, backend));
          assert.deepEqual(errors, []);
          await page.close();
        }
      } finally {
        await browser.close();
      }
    } finally {
      await server.close();
    }
  } finally {
    rmSync(outDir, { recursive: true });
  }
}
export async function start(page: Page, url: string) {
  await page.goto(url);
  await page.locator('.title-menu').waitFor({ state: 'attached' });
  await page.keyboard.press('Enter');
  await page.locator('.title-drive').press('Enter');
}
