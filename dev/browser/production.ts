import assert from 'node:assert/strict';
import { chromium, type Browser } from 'playwright';
import { preview } from 'vite';

/** Serve dist or an extracted ZIP. REDLINE_URL checks the same paths after deployment. */
export async function productionSite(port = 0) {
  const remote = process.env.REDLINE_URL;
  if (remote) {
    const base = new URL(remote);
    if (!base.pathname.endsWith('/')) base.pathname += '/';
    return { url: base.href, close: async () => {} };
  }
  const server = await preview({
    build: { outDir: process.env.REDLINE_BUILD_DIR ?? 'dist' },
    preview: { host: '127.0.0.1', port },
  });
  const url = server.resolvedUrls?.local[0];
  assert(url);
  return { url, close: () => server.close() };
}

export async function chromeBuild(
  check: (browser: Browser, url: string, fallback: boolean) => Promise<void>,
) {
  const site = await productionSite();
  try {
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      for (const fallback of [false, true]) await check(browser, site.url, fallback);
    } finally {
      await browser.close();
    }
  } finally {
    await site.close();
  }
}
