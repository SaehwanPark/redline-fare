import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { zipSite } from '../art/zip-site';
import { candidateRun } from '../art/served';
import { productionSite } from '../browser/production';
import { graphicsError } from '../browser/graphics-errors';
import { sourceRevision } from '../headless/revision';
import road from '../../src/data/generated/road-references.json';
import entries from '../../src/data/generated/legend-references.json';

// A release test can change observers, but must never fall back to another
// build, course or replay. The archive and the extracted files are rehashed.
export function releaseSite() {
  const folder = process.env.REDLINE_CANDIDATE;
  assert(folder && !process.env.REDLINE_URL, 'Set REDLINE_CANDIDATE and unset REDLINE_URL');
  const root = resolve(folder);
  const verified = zipSite(root);
  assert.equal(resolve(process.env.REDLINE_BUILD_DIR ?? 'dist'), verified.site);
  const { manifest } = verified;
  assert.match(manifest.revision, /^[a-f0-9]{40}$/);
  execFileSync('git', [
    'diff',
    '--exit-code',
    manifest.revision,
    '--',
    'src',
    'public',
    'index.html',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'vite.config.ts',
    'assets-manifest.json',
    'LICENSE',
    'scripts/shipping.ts',
    'scripts/generate-licenses.mjs',
    'scripts/pack-assets.mjs',
    'tsconfig.json',
  ]);
  assert.equal(manifest.version, JSON.parse(readFileSync('package.json', 'utf8')).version);
  const ghosts = Object.entries(manifest.files).filter(([k]) => k.startsWith('circuits/ghosts/'));
  assert.equal(ghosts.length, 39);
  for (const ref of Object.values({ ...entries, ...road }))
    assert.equal(manifest.files['circuits/ghosts/' + ref.file]?.sha256, ref.sha256);
  return { ...verified, root, tools: sourceRevision() };
}
export type Release = ReturnType<typeof releaseSite>;

export function auditPage(page: Page, url: string) {
  const collect = candidateRun(page, url);
  assert(collect);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || graphicsError.test(m.text())) errors.push(m.text());
  });
  // Chrome may discard a buffered range when leaving the city. Keep
  // that event and require a checked 206 + full-file hash from servedFiles.
  const discarded: string[] = [];
  page.on('requestfailed', (r) => {
    const name = r.url().slice(url.length);
    if (
      r.resourceType() === 'media' &&
      r.url().startsWith(url) &&
      name.endsWith('.ogg') &&
      r.failure()?.errorText === 'net::ERR_ABORTED'
    )
      discarded.push(name);
    else errors.push(r.url() + ' ' + r.failure()?.errorText);
  });
  return async () => {
    const candidate = await collect();
    assert.deepEqual(errors, []);
    for (const path of discarded) {
      assert(
        candidate.files[path] && candidate.ranges.some((range) => range.startsWith(path + ' ')),
        'Unverified media range ' + path,
      );
    }
    return { candidate, errors, discarded };
  };
}

export async function withRelease(
  run: (release: Release, browser: Browser, url: string) => Promise<void>,
) {
  const release = releaseSite();
  const server = await productionSite();
  try {
    const browser = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-precise-memory-info'],
    });
    try {
      await run(release, browser, server.url);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}
