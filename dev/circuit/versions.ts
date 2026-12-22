// Play released builds in the same tab without seeding lap or ghost keys.
// Only serve files from the unpacked archives. With --art the first game
// earns a fare that each later build must retain and export unchanged.
import { settleOldShift, exportShift } from '../browser/previous-shift';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { chromium, type Page } from 'playwright';
import history from '../../docs/metrics/1.25.0-versions.json';
import { formatTime } from '../../src/shared/circuit/timing';
import { installClock, saveKey } from '../browser/keyboard';
import { installDrawCounter } from '../browser/draw-calls';

const rails = process.argv.includes('--rails');
const art = process.argv.includes('--art');
assert(!(art && rails));
const directories = process.argv.slice(2).filter((x) => !x.startsWith('--'));
assert.equal(directories.length, art ? 3 : 2);
// In the artwork check every same-origin request below is fulfilled from
// one of these roots. Verify the full site, including the intermediate
// release, against its ZIP before opening the browser.
const archiveCheck = fileURLToPath(new URL('../../scripts/art-candidate.py', import.meta.url));
const sites = art
  ? directories.map(
      (dir) =>
        JSON.parse(
          execFileSync('python3', [archiveCheck, dir, '--check-site'], { encoding: 'utf8' }),
        ) as {
          build: { version: string; revision: string; zip: string };
          files: number;
          static: number;
        },
    )
  : [];
const archived = sites.map((s) => s.build);
if (art) {
  assert.equal(archived[0]!.version, '1.26.0');
  assert.equal(archived[1]!.version, '1.30.0');
  assert.equal(
    archived[0]!.zip,
    '71b94a7add6f051791c278053b7b6353788f67d99ec078ad1116687c859802d4',
  );
  assert.equal(
    archived[1]!.zip,
    '261a6551678809ce86232ba12bfb2278b323f0bba5fcab34e146d42841c851f4',
  );
}
const roots = directories.map((dir) => (art ? join(dir, 'site') : dir));
// This input never reaches a barrier. Its lap, sectors and ghost must be
// identical, but each physics version must read only its own storage keys.
const unimpeded = history[1]!;
const versions =
  rails || art
    ? [
        { ...unimpeded, version: '1.27.0' },
        { ...unimpeded, version: '1.27.1', key: unimpeded.key.replace(':gp:1:2:', ':gp:1:3:') },
      ]
    : history;
assert.notEqual(versions[0]!.key, versions[1]!.key);
const url = 'http://127.0.0.1:4196/';
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/browser/circuit-versions';
mkdirSync(out, { recursive: true });
const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const frames = versions.map((v) => {
  const raw = gunzipSync(readFileSync(join('docs/metrics/1.25.0-inputs', v.input)));
  assert.equal(hash(raw), v.inputSha256);
  const keys: string[] = [];
  for (let i = 0; i < raw.length; i += 24) {
    const steer = raw.readDoubleLE(i);
    keys.push(
      (raw.readDoubleLE(i + 8) ? 'W' : '') +
        (raw.readDoubleLE(i + 16) ? 'S' : '') +
        (steer > 0 ? 'A' : steer < 0 ? 'D' : ''),
    );
  }
  assert.equal(keys.length / 60, v.seconds);
  return keys;
});

async function checkStores(page: Page, count: number, career: string | null) {
  const saved = await page.evaluate(async (career) => {
    const ghost = await new Promise<{ key: IDBValidKey; bytes: number[] }[]>((resolve, reject) => {
      const open = indexedDB.open('redline-fare-replays');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const txn = db.transaction('laps');
        const store = txn.objectStore('laps');
        const keys = store.getAllKeys();
        const rows = store.getAll();
        txn.onabort = () => reject(txn.error);
        txn.oncomplete = () =>
          resolve(keys.result.map((key, i) => ({ key, bytes: Array.from(rows.result[i]) })));
        db.close();
      };
    });
    return {
      ghost,
      laps: Object.entries(localStorage).filter(([k]) => k.startsWith('redline-fare:lap:')),
      career: localStorage.getItem(career),
    };
  }, saveKey);
  assert.equal(saved.career, career);
  assert.equal(saved.laps.length, count);
  assert.equal(saved.ghost.length, count);
  for (const v of versions.slice(0, count)) {
    const lap = saved.laps.find(([k]) => k === v.key)?.[1];
    const bytes = saved.ghost.find((r) => r.key === v.key)?.bytes;
    assert(lap && bytes, v.key);
    assert.equal(hash(lap), v.lapSha256);
    assert.equal(bytes.length, v.ghostBytes);
    assert.equal(hash(Uint8Array.from(bytes)), v.ghostSha256);
  }
}

for (const fallback of [false, true]) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({ viewport: { width: 960, height: 600 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(installClock, 16.666667);
    await page.addInitScript(installDrawCounter, fallback);
    let root = roots[0]!;
    await context.route('**/*', (route) => {
      const req = route.request().url();
      const path = req.slice(url.length).split('?')[0] || 'index.html';
      assert(req.startsWith(url) && /^[\w./-]+$/.test(path) && !path.includes('..'));
      return route.fulfill({ path: join(root, path) });
    });
    const career = art ? await settleOldShift(context, url, fallback) : null;
    const results = [];
    const backend = fallback ? 'webgl2' : 'webgpu';
    const order = art ? [0, 1, 2, 0, 2, 1] : [0, 1, 0, 1];
    for (const [visit, release] of order.entries()) {
      const i = release === 0 ? 0 : 1;
      root = roots[release]!;
      const v = versions[i]!;
      await page.goto(url);
      for (const selector of ['.title-track', '.ct-go', '.ct-live']) {
        await page.waitForFunction((s) => !!document.querySelector(s), selector, { polling: 25 });
        if (selector !== '.ct-live')
          await page.evaluate(
            (s) => document.querySelector<HTMLButtonElement>(s)!.click(),
            selector,
          );
      }
      const first = visit < 2;
      const start = await page.evaluate(async () => {
        for (let frame = 0; frame < 12; frame++) {
          window.replayKeys(['']);
          await new Promise((resolve) => setTimeout(resolve, 15));
        }
        return {
          hud: document.querySelector('.ct-best')!.textContent!,
          ghost: document.querySelector('.ct-ghost')!.getAttribute('title'),
          backend: window.drawCount.webgpu ? 'webgpu' : 'webgl2',
        };
      });
      assert.equal(start.backend, backend);
      assert(start.hud.includes(formatTime(first ? Infinity : v.time)), start.hud);
      assert.equal(start.ghost, first ? '첫 유효 랩 이후 표시' : '개인 최고 고스트 표시');
      if (first) {
        const keys = frames[i]!;
        for (let j = 0; j < keys.length; j += 60)
          await page.evaluate((k) => window.replayKeys(k), keys.slice(j, j + 60));
        await page.waitForFunction(
          (t) => document.querySelector('.ct-best')?.textContent?.includes(t),
          formatTime(v.time),
          { polling: 25 },
        );
      }
      const records = Math.min(visit + 1, 2);
      await checkStores(page, records, career);
      assert.deepEqual(errors, []);
      const version = art ? archived[release]!.version : v.version;
      const exported =
        career && release === 2 ? await exportShift(context, url, career, fallback) : undefined;
      results.push({
        version,
        start,
        records,
        ...(art
          ? {
              build: archived[release],
              siteFiles: sites[release]!.files,
              siteBytes: sites[release]!.static,
              chrome: browser.version(),
              key: v.key,
              lap: v.lapSha256,
              ghost: v.ghostSha256,
              career,
              exported,
            }
          : {}),
      });
      console.log(backend, version, start.hud, start.ghost, records);
    }
    writeFileSync(join(out, backend + '.json'), JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
}
