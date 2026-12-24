import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installDrawCounter } from '../browser/draw-calls';
import { auditPage, withRelease } from '../legends/release-site';

// Deliberately request every registered path, including the optional map,
// licenses and ghosts. Initial transfer is measured separately on a cold tab.
await withRelease(async (release, browser, url) => {
  const { files } = release.manifest;
  const paths = Object.keys(files).sort();
  for (const backend of ['webgpu', 'webgl2'] as const) {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const verify = auditPage(page, url);
    try {
      await page.addInitScript(installDrawCounter, backend === 'webgl2');
      await page.goto(url);
      await page.waitForFunction(() => window.drawCount.webgpu + window.drawCount.webgl2 > 0);
      const calls = await page.evaluate(() => window.drawCount);
      assert(calls[backend] > 0);
      const received = await page.evaluate(async (paths) => {
        const entries: Record<string, { bytes: number; sha256: string }> = {};
        for (const path of paths) {
          const response = await fetch(path, { cache: 'no-store' });
          if (!response.ok) throw new Error(path);
          const bytes = await response.arrayBuffer();
          const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const sha256 = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
          entries[path] = { bytes: bytes.byteLength, sha256 };
        }
        return entries;
      }, paths);
      const proof = await verify();
      assert.deepEqual(Object.keys(proof.candidate.files).sort(), paths);
      assert.deepEqual(received, files);
      const bytes = Object.values(received).reduce((sum, f) => sum + f.bytes, 0);
      const report = {
        ...proof,
        backend,
        calls,
        bytes,
        received,
        chrome: browser.version(),
        tools: release.tools,
      };
      writeFileSync(
        join(release.root, backend + '-files.json'),
        JSON.stringify(report, null, 2) + '\n',
      );
      console.log(backend, paths.length, bytes);
    } finally {
      await page.close();
    }
  }
});
