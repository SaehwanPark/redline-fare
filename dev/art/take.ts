import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { zipSite } from './zip-site';
import { makeTake, releaseViews, sha, takes, type TakeId } from './takes';
import { player } from './take-player';
import { filmRecorder } from './take-encode';
import type { Frame } from './take-frame';
import { sweepCells, fadeEnds } from './take-sweep';
import { heldPixels } from './take-hold';
import { holdLayer } from './take-signal';
import { streetVisibility } from './street-submissions';
import { mapPaint } from './take-map';
import { compareSelection, crossings, signalSelection } from './take-cuts';

const [source, current, root, name, ...options] = process.argv.slice(2);
assert(source && current && root && name && Object.hasOwn(takes, name));
const id = name as TakeId;
assert(
  options.every((o) =>
    [
      '--webgl2',
      '--film',
      '--cuts',
      '--first-paint',
      '--cells',
      '--settle',
      '--spill',
      '--signal',
      '--street',
      '--wall',
    ].includes(o),
  ),
);
const gl = options.includes('--webgl2');
const recording = options.includes('--film');
const inspect = options.includes('--cuts');
const sweep = options.includes('--cells');
const settle = options.includes('--settle');
const spill = options.includes('--spill');
const wall = options.includes('--wall');
const signal = options.includes('--signal') || wall;
const street = options.includes('--street') || wall;
if (signal || street) assert(inspect && id === 'merge' && !recording);
if (spill) assert(inspect && id === 'old-city' && !settle);
if (settle) assert(inspect && (id === 'merge' || id === 'old-city'));
if (sweep) assert(inspect && id === 'merge');
assert(!recording || !inspect);
const backend = gl ? 'webgl2' : 'webgpu';
const archive = zipSite(resolve(source));
// Early streaming probes retain the already shipped reference even if
// the working ZIP does not yet have an approved set of stills.
const releases = releaseViews(
  inspect || archive.manifest.version === '1.38.0' ? '1.38.0' : '1.39.0',
);
const ref = archive.manifest.version === '1.26.0' ? releases.before : releases.after;
// The streaming probe also runs against new ZIPs before candidate review.
// All exposures must still match the archived trajectory at the still.
if (!inspect || archive.manifest.version === ref.manifest.version)
  assert.deepEqual(archive.manifest, ref.manifest);
const take = await makeTake(current, id, releases);
const { from, last, frames, at, index } = take;
const location = join(root, archive.manifest.version, backend, id);
if (recording) {
  mkdirSync(join(location, '..'), { recursive: true });
  mkdirSync(location);
} else mkdirSync(location, { recursive: true });
const server = await preview({
  build: { outDir: archive.site },
  preview: { host: '127.0.0.1', port: 0 },
});
try {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const viewport = { width: 1280, height: 720 };
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
    });
    const film = await player(page, server.resolvedUrls!.local[0]!, archive, take, gl);
    const rows: Frame[] = [];
    const cuts = [];
    let lastSignals: { frame: number; list: string[] } | null = null;
    const signals = [];
    const maps = [];
    const mapReady = recording && !!take.scenario.view && !options.includes('--first-paint');
    if (inspect) assert(ref === releases.after);
    const hashes: string[] = [];
    const held: { frame: number; sha: string }[] = [];
    const movie = recording ? filmRecorder(location) : null;
    const started = Date.now();
    try {
      for (let frame = 0; frame < frames; frame++) {
        const r = await film.frame(frame);
        rows.push(r);
        if (inspect && take.scenario.view) {
          const list = await page.evaluate(signalSelection);
          if (list) {
            signals.push({ frame, list });
            if (lastSignals) {
              const previous = lastSignals;
              const enter = list.filter((a) => !previous.list.includes(a));
              const leave = previous.list.filter((a) => !list.includes(a));
              if (enter.length || leave.length) {
                const control: Awaited<ReturnType<typeof compareSelection>> = await page.evaluate(
                  compareSelection,
                  {
                    layer: 'signals' as const,
                    previous: rows[previous.frame]!.position,
                  },
                );
                assert.deepEqual(control.here, r.position);
                assert.deepEqual(await page.evaluate(signalSelection), list);
                cuts.push({ frame, ...control, enter, leave, previous: previous.frame });
                if (signal && frame === 308) {
                  await holdLayer(page, location, frame, 'signal', wall);
                  assert.deepEqual(await page.evaluate(signalSelection), list);
                }
                await page.evaluate(() => new Promise(window.nativeFrame!));
              }
            }
            lastSignals = { frame, list };
          }
        }
        if (inspect && frame > 0) {
          const previous = rows[frame - 1]!;
          for (const layer of crossings(previous, r, id, frame)) {
            const control = await page.evaluate(compareSelection, {
              layer,
              previous: previous.position,
            });
            assert.deepEqual(control.here, r.position);
            if (street && layer === 'street' && frame === 254) {
              await holdLayer(page, location, frame, 'street', wall);
            }
            const curb = spill && [21, 129, 350, 406].includes(frame);
            if ((settle || curb) && layer === 'redraw') {
              const exposure = async (name: string) => {
                const { first, ...values } = await page.evaluate(heldPixels, curb ? 120 : 24);
                const png = Buffer.from(first, 'base64');
                writeFileSync(join(location, name + '-' + frame + '.png'), png);
                assert.equal(values.tick, control.tick);
                return { ...values, png: sha(png) };
              };
              const full = await exposure('all');
              const flags = await page.evaluate(streetVisibility, null);
              const mask = flags.map((on, i) => curb && i !== 16 && on);
              if (curb) {
                assert.equal(flags.length, 17);
                assert.equal(flags[16], true, 'Pavement light is off');
                assert(!(await page.evaluate(streetVisibility, mask)).some(Boolean));
              }
              const bare = await exposure('bare');
              assert.deepEqual(await page.evaluate(streetVisibility, flags), mask);
              assert.deepEqual(bare.camera, full.camera);
              cuts.push({ frame, ...control, full, bare });
            } else cuts.push({ frame, ...control });
            if (take.scenario.view) await page.evaluate(() => new Promise(window.nativeFrame!));
          }
        }
        if (frame === index && id !== 'rail') {
          const prefix = Buffer.from(await page.evaluate(() => window.zipReplay.prefix())).toString(
            'hex',
          );
          assert.equal(prefix, ref.rows[id + '-' + backend]!.trace.state.trajectory);
        }
        const key = frame === index || frame === frames - 1 || frame % 120 === 0;
        if (movie || key) {
          const before = mapReady ? await page.evaluate(mapPaint, true) : null;
          const png = await page.screenshot();
          if (before) {
            const after = await page.evaluate(mapPaint, false);
            assert.deepEqual(after, before, 'Minimap changed during capture at ' + frame);
            maps.push({ box: before.box, digest: Buffer.from(before.digest).toString('hex') });
          }
          hashes.push(sha(png));
          if (movie) await movie.write(png);
          if (key) writeFileSync(join(location, frame + '.png'), png);
          if (movie && (key || frame % 60 === 0)) {
            const again = await page.screenshot();
            held.push({ frame, sha: sha(again) });
            if (!again.equals(png)) {
              writeFileSync(join(location, frame + '.png'), png);
              writeFileSync(join(location, frame + '-held.png'), again);
            }
          }
        }
        if (key) {
          console.log(
            frame,
            r.tick,
            r.speed.toFixed(1),
            r.phase ?? r.tag,
            r.contacts,
            r.calls,
            (Date.now() - started) / 1000,
          );
        }
      }
    } finally {
      await movie?.close();
    }
    const { sound, ...report } = await film.finish();
    const cells = sweep ? await page.evaluate(sweepCells, fadeEnds) : undefined;
    const { data, ...audio } = sound;
    const pcm = Buffer.from(data, 'base64');
    assert.equal(pcm.length, frames * 800 * 8);
    writeFileSync(join(location, 'audio.f32'), pcm);
    const file = {
      id,
      cells,
      chrome: browser.version(),
      viewport,
      backend,
      build: archive.manifest.zip,
      from,
      last,
      frames,
      at,
      index,
      input: take.hash,
      rows,
      hashes,
      ...(mapReady ? { maps } : {}),
      ...(inspect ? { cuts, signals } : {}),
      held,
      media: movie?.encode(),
      ...report,
      audio: { ...audio, sha: sha(pcm) },
    };
    writeFileSync(join(location, 'scan.json.gz'), gzipSync(JSON.stringify(file)));
    console.log(report.errors.length, report.errors[0], audio.lags[0], audio.events.length);
    assert.deepEqual(report.errors.slice(0, 2), []);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
