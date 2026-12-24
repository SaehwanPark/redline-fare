import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page, Request, Response } from 'playwright';

const delivered = new WeakMap<Request, Buffer>();

export interface Manifest {
  version: string;
  revision: string;
  zip: string;
  files: Record<string, { bytes: number; sha256: string }>;
}

// Verify the bytes from each response before indexing by path. A correct
// copy fetched during the reload cannot cover a different first response.
export function servedFiles(page: Page, base: string, manifest: Manifest) {
  const requests: Promise<void>[] = [];
  const ranges: string[] = [];
  const cached: string[] = [];
  const files: Record<string, string> = {};
  const errors: string[] = [];
  const root = new URL(base);

  async function verify(r: Response) {
    const u = new URL(r.url());
    if (u.origin !== root.origin) return;
    assert(u.pathname.startsWith(root.pathname));
    const name = decodeURIComponent(u.pathname.slice(root.pathname.length)) || 'index.html';
    const expected = manifest.files[name];
    assert(expected, 'unregistered response ' + name);
    let body: Buffer;
    if (r.status() === 304) {
      // Reload may revalidate the font and icon. The response carries
      // no body. Require a verified original plus an unconditional GET.
      assert.equal(files[name], expected.sha256, 'cache without original ' + name);
      const fresh = await page.request.get(r.url(), { headers: { 'Cache-Control': 'no-cache' } });
      assert.equal(fresh.status(), 200);
      body = await fresh.body();
      cached.push(name);
    } else if (r.status() === 206) {
      // Chrome can discard a media range once buffered. Check its bounds
      // and request the entire stream from the same server and path.
      const range = r.headers()['content-range'] ?? '';
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      assert(m && name.endsWith('.ogg'));
      assert.equal(Number(m[3]), expected.bytes);
      assert(Number(m[1]) <= Number(m[2]) && Number(m[2]) < Number(m[3]));
      ranges.push(name + ' ' + range);
      const full = await page.request.get(r.url());
      assert.equal(full.status(), 200);
      body = await full.body();
    } else {
      assert.equal(r.status(), 200, name);
      // Chrome may discard the response id for an icon or font on reload.
      // The navigation probe retains exactly what this request received.
      body = delivered.get(r.request()) ?? (await r.body());
      // For a Markdown or CSS response without a charset Chrome's DevTools
      // transport can expand Windows-1252 code points back into UTF-8.
      // Require both the exact transformation and the raw response hash.
      if (
        /\.(md|css)$/.test(name) &&
        body.length !== expected.bytes &&
        !/charset/i.test(r.headers()['content-type'] ?? '')
      ) {
        const direct = await page.request.get(r.url(), {
          headers: { 'Cache-Control': 'no-cache' },
        });
        assert.equal(direct.status(), 200);
        const bytes = await direct.body();
        const decoded = new TextDecoder('windows-1252').decode(bytes);
        assert(body.equals(Buffer.from(decoded, 'utf8')), 'Unexpected text bytes ' + name);
        body = bytes;
      }
    }
    assert.equal(body.length, expected.bytes, name);
    const sha256 = createHash('sha256').update(body).digest('hex');
    assert.equal(sha256, expected.sha256, name);
    files[name] = sha256;
  }
  function observe(r: Response) {
    requests.push(
      verify(r).catch((error: unknown) => {
        errors.push(r.url() + ' ' + String(error));
      }),
    );
  }
  page.on('response', observe);
  return async () => {
    page.off('response', observe);
    await Promise.all(requests);
    assert.deepEqual(errors, []);
    const names = Object.keys(files);
    assert(
      files['index.html'] &&
        names.some((n) => /^assets\/index-.*\.js$/.test(n)) &&
        names.some((n) => n.includes('vendor-rapier')),
      'Game entry point or physics missing',
    );
    return { files, ranges, cached };
  };
}

// Ordinary local runs can still use dist/. Candidate validation opts into
// the sidecar created by art:candidate and must serve its extracted site.
export function candidateRun(page: Page, url: string) {
  if (!process.env.REDLINE_CANDIDATE) return;
  const dir = resolve(process.env.REDLINE_CANDIDATE);
  assert.equal(resolve(process.env.REDLINE_BUILD_DIR ?? 'dist'), join(dir, 'site'));
  const manifest: Manifest = JSON.parse(readFileSync(join(dir, 'candidate.json'), 'utf8'));
  const collect = servedFiles(page, url, manifest);
  return async () => {
    const { files, ranges, cached } = await collect();
    return {
      version: manifest.version,
      revision: manifest.revision,
      zip: manifest.zip,
      files,
      cached,
      ranges,
    };
  };
}

// Cache-free, multi-navigation functional tests only. Save the bytes before
// delivering each icon and font. Keep the normal hash and size checks.
export async function uncachedNavigations(page: Page, base: string) {
  const proof = candidateRun(page, base);
  if (proof) {
    for (const name of ['favicon.svg', 'fonts/figtree-latin-wght-normal.woff2']) {
      await page.route(new URL(name, base).href, async (route) => {
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        const body = await response.body();
        delivered.set(route.request(), body);
        await route.fulfill({ response, body });
      });
    }
  }
  if (!proof) return;
  return async () => {
    await page.waitForLoadState('networkidle');
    await page.unrouteAll({ behavior: 'wait' });
    return proof();
  };
}
