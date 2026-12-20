import assert from 'node:assert/strict';
import { chromium, type Browser } from 'playwright';
import { preview } from 'vite';

/** Exercise installed Chrome against dist, an unpacked ZIP or the published site. */
export async function chromeBuild(
  check: (browser: Browser, url: string, fallback: boolean) => Promise<void>,
) {
  const remote = process.env.PHILLY_URL;
  const server = remote
    ? null
    : await preview({
        build: { outDir: process.env.PHILLY_BUILD_DIR ?? 'dist' },
        preview: { host: '127.0.0.1', port: 0 },
      });
  try {
    const url = remote ?? server?.resolvedUrls?.local[0];
    assert(url);
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      for (const fallback of [false, true]) await check(browser, url, fallback);
    } finally {
      await browser.close();
    }
  } finally {
    await server?.close();
  }
}
