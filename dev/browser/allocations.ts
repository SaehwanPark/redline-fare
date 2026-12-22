import { northWindow } from '../circuit/memory';
import { useLicense } from './licensed';
import { startShift } from './start-shift';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { build, preview } from 'vite';
import { frameMs, installClock, record, saveKey } from './keyboard';

// Run a second profile in short windows to distinguish a transient spike
// from the same allocation recurring for the entire trip.
const segments = process.argv.includes('--segments');
const interval = segments ? 2048 : 4096;
const startFrame = 1000;
const outDir = mkdtempSync(join(tmpdir(), 'redline-memory-'));
const maps = new Map<string, SourceMap>();
const circuit = process.argv.includes('--circuit');
const output =
  process.env.REDLINE_ALLOCATIONS_DIR ??
  'artifacts/browser/allocations' + (circuit ? '-circuit' : '');
mkdirSync(output, { recursive: true });

function location(url: string, line: number, column: number) {
  const entry = maps.get(basename(url))?.findEntry(line, column);
  if (!entry || !('originalSource' in entry)) return null;
  const fromDependency = entry.originalSource.includes('node_modules/');
  const path = fromDependency
    ? entry.originalSource.split('node_modules/').at(-1)!
    : entry.originalSource.split('/src/').at(-1)!;
  const key = path.split('/')[0]!;
  return { key, where: path + ':' + (entry.originalLine + 1) };
}

async function cityWindow(page: Page, url: string, recording: Awaited<ReturnType<typeof record>>) {
  await page.addInitScript(installClock, frameMs);
  await useLicense(page);
  await page.goto(url);
  await startShift(page);
  const trip = recording.trips[0]!;
  async function drive(from: number, end: number) {
    for (let i = from; i < end; i += 20)
      await page.evaluate(
        (frames) => window.replayKeys(frames),
        recording.frames.slice(i, Math.min(end, i + 20)),
      );
  }
  async function check() {
    assert.deepEqual(
      await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), saveKey),
      trip.progression,
    );
  }
  return { drive, check, end: trip.frame };
}

async function sample(
  browser: Browser,
  url: string,
  recording: Awaited<ReturnType<typeof record>> | null,
  fallback: boolean,
) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  try {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (fallback)
      await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    const { drive, check, end } = recording
      ? await cityWindow(page, url, recording)
      : await northWindow(page, url);
    const client = await page.context().newCDPSession(page);
    await client.send('HeapProfiler.enable');
    await drive(0, startFrame);
    const measure = async (first: number, last: number) => {
      await client.send('HeapProfiler.startSampling', {
        samplingInterval: interval,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      });
      await drive(first, last);
      const { profile } = await client.send('HeapProfiler.stopSampling');
      const groups: Record<string, number> = {};
      const lines: Record<string, number> = {};
      const frames = last - first;
      let total = 0;
      function visit(node: typeof profile.head, caller: ReturnType<typeof location>) {
        const f = node.callFrame;
        const origin = location(f.url, f.lineNumber, f.columnNumber) ?? caller;
        const group = origin?.key ?? 'other';
        const line = origin?.where ?? 'other';
        const perFrame = node.selfSize / frames;
        total += perFrame;
        groups[group] = (groups[group] ?? 0) + perFrame;
        lines[line] = (lines[line] ?? 0) + perFrame;
        for (const child of node.children ?? []) visit(child, origin);
      }
      visit(profile.head, null);
      const sort = (obj: Record<string, number>) =>
        Object.fromEntries(
          Object.entries(obj)
            .sort((a, b) => b[1] - a[1])
            .map(([name, v]) => [name, Math.round(v)]),
        );

      return {
        first,
        last,
        sites: sort(lines),
        categories: sort(groups),
        bytesPerFrame: Math.round(total),
      };
    };
    const step = segments ? 400 : end - startFrame;
    assert(step > 0 && end > startFrame);
    const parts = [];
    for (let first = startFrame; first < end; first += step)
      parts.push(await measure(first, Math.min(first + step, end)));
    assert.deepEqual(errors, []);
    const route = await check();
    const backend = await page.evaluate(() =>
      document.querySelector<HTMLCanvasElement>('#canvas-root canvas')!.getContext('webgpu')
        ? 'webgpu'
        : 'webgl2',
    );
    assert.equal(backend, fallback ? 'webgl2' : 'webgpu');
    const meta = { backend, route, chrome: browser.version(), interval, startFrame };
    if (segments) {
      const summary = { ...meta, end, parts };
      writeFileSync(
        join(output, backend + '-segments.json'),
        JSON.stringify(summary, null, 2) + '\n',
      );
      console.log(
        backend,
        parts.map((p) => [p.first, p.last, p.bytesPerFrame]),
      );
      return;
    }
    assert.equal(parts.length, 1);
    const { sites, categories, bytesPerFrame } = parts[0]!;
    const frames = end - startFrame;
    const report = {
      backend,
      route,
      chrome: meta.chrome,
      frames,
      interval,
      startFrame,
      bytesPerFrame,
      categories,
      sites,
    };
    writeFileSync(join(output, backend + '.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(
      backend,
      frames,
      'frames,',
      report.bytesPerFrame,
      'estimated bytes/frame',
      report.categories,
    );
  } finally {
    await page.close();
  }
}

try {
  await build({ build: { outDir, sourcemap: 'hidden' } });
  const files = readdirSync(join(outDir, 'assets')).filter((f) => f.endsWith('.js'));
  assert(files.length > 0);
  for (const file of files) {
    const asset = join(outDir, 'assets', file);
    assert(
      readFileSync(asset).equals(readFileSync(join('dist', 'assets', file))),
      'Build production before profiling',
    );
    maps.set(file, new SourceMap(JSON.parse(readFileSync(asset + '.map', 'utf8'))));
  }
  const recording = circuit ? null : await record(true);
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  try {
    const url = server.resolvedUrls?.local[0];
    assert(url);
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      for (const fallback of [false, true]) await sample(browser, url, recording, fallback);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
} finally {
  rmSync(outDir, { force: true, recursive: true });
}
