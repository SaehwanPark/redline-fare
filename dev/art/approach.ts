import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import type { Mesh, MeshBasicMaterial, BufferGeometry } from 'three';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { boardPositions } from '../../src/renderer/circuit-boards';
import { parseTrack } from '../../src/shared/circuit/track';
import { withPreview } from '../circuit/preview';
import { inspect } from './open-circuit';
import { sourceRevision } from '../headless/revision';
import { fixedCamera } from './fixed-camera';
import { version } from '../../package.json';
import type {} from '../circuit/film-probe';

const linear = process.argv.includes('--linear');
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const folder = process.env.DRIVE_VIEWS_DIR ?? 'artifacts/art/approach';
mkdirSync(folder, { recursive: true });
const build = {
  revision: sourceRevision(),
  ...fixedCamera,
  version,
  zip: sha(readFileSync('artifacts/drive-lets-drive-' + version + '.zip')),
};

// Isolate the front six indices of the GP 100 m board or one fixed
// chevron over the northern crest. Preserve the other boards and the car.
// The second pass disables only the test mesh's depth check.
async function probe(page: Page, board: number, station: number) {
  return page.evaluate(
    async ({ board, station }) => {
      const { renderer } = window.circuitHooks;
      const road = renderer['road']!;
      const scene = renderer['built'].scene;
      const guide = renderer['marks']!['mesh'];
      const sign = board >= 0;
      const object = sign
        ? (scene.children.find((o) => {
            const m = (o as Mesh<BufferGeometry, MeshBasicMaterial>).material;
            const img = m?.map?.image;
            return (
              img instanceof HTMLCanvasElement &&
              img.width === 1024 &&
              img.height === 1024 &&
              (o as Mesh).geometry.getAttribute('uv').getX(1) > 0.98
            );
          }) as Mesh<BufferGeometry, MeshBasicMaterial>)
        : guide;
      if (!object?.visible) throw Error('Approach target unavailable');
      const slot = sign ? board + 1 : (station - (road.index - (road.index % 2)) - 4) / 2;
      const sample = object.clone();
      const geo = (sample.geometry = object.geometry.clone());
      const stride = sign ? 36 : geo.index!.count / 18;
      if (!sign && (slot < 0 || slot >= 18 || !Number.isInteger(slot)))
        throw Error('Outside guide ' + slot);
      geo.setDrawRange(slot * stride, sign ? 6 : stride);
      const mat = (sample.material = guide.material.clone());
      mat.opacity = 1;
      mat.vertexColors = false;
      mat.fog = false;
      mat.toneMapped = false;
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = -1;
      mat.polygonOffsetUnits = -1;
      sample.renderOrder = 9999;
      sample.frustumCulled = false;
      const camera = renderer['cameraRig'].camera;
      const backend = renderer['renderer'];
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.globalCompositeOperation = 'copy';
      const counts = [];
      const materials: MeshBasicMaterial[] = [];
      scene.add(sample);
      try {
        for (const depth of [true, false]) {
          // Use independent materials. Changing a shared uniform between
          // same-frame depth passes would mix the two reference colours.
          const samples = [];
          for (const tint of [0xff00ff, 0x00ff00]) {
            const m = mat.clone();
            materials.push(m);
            m.depthTest = depth;
            m.color.setHex(tint);
            sample.material = m;
            if (window.linearFrame) samples.push(await window.linearFrame());
            else {
              backend.render(scene, camera.clone());
              ctx.drawImage(backend.domElement, 0, 0);
              samples.push(ctx.getImageData(0, 0, 1280, 720).data);
            }
          }
          // Complementary swatches recover the fractional MSAA samples
          // that do not reach the existing solid-pixel threshold.
          const pixels = samples[0]!,
            other = samples[1]!;
          const coverage = window.linearFrame ? new Uint8Array(1280 * 720) : null;
          let subsamples = 0;
          let affected = 0;
          let area = 0,
            left = 1280,
            right = -1,
            top = 720,
            bottom = -1;
          for (let i = 0; i < pixels.length; i += 4) {
            if (coverage) {
              const strength = Math.max(
                0,
                Math.min(
                  pixels[i]! - other[i]!,
                  other[i + 1]! - pixels[i + 1]!,
                  pixels[i + 2]! - other[i + 2]!,
                ),
              );
              const n = Math.round((4 * strength) / 255);
              coverage[i / 4] = n;
              subsamples += n;
              if (n > 0) affected++;
              if (n < 4) continue;
            } else {
              if (pixels[i]! - other[i]! > 15 && other[i + 1]! - pixels[i + 1]! > 15) affected++;
              if (pixels[i]! <= 239 || pixels[i + 1]! >= 54 || pixels[i + 2]! <= 220) continue;
            }
            const x = (i / 4) % 1280,
              y = Math.floor(i / 5120);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            area++;
          }
          const sha = coverage
            ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', coverage)), (x) =>
                x.toString(16).padStart(2, '0'),
              ).join('')
            : undefined;
          counts.push({
            affected,
            area,
            left,
            right,
            top,
            bottom,
            ...(coverage && { sha, subsamples }),
          });
        }
      } finally {
        scene.remove(sample);
        geo.dispose();
        mat.dispose();
        for (const m of materials) m.dispose();
      }
      return { slot, shown: counts[0]!, max: counts[1]! };
    },
    { board, station },
  );
}

await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const backend of ['webgpu', 'webgl2'])
      for (const track of ['gp', 'north'] as const)
        for (const hood of [false, true]) {
          if (linear && track !== 'gp') continue;
          const key = [track, hood ? 'hood' : 'chase', backend].join('-');
          if (process.argv.includes('--one') && key !== 'gp-chase-webgpu') continue;
          const src = readFileSync('public/circuits/' + track + '.json');
          const road = parseTrack(JSON.parse(src.toString()), track);
          const board = boardPositions(road).brakes.findIndex(
            (b) => b.index === 1 && Math.abs(b.p.s - 2314) < 1,
          );
          const station =
            track === 'gp' ? -1 : road.points.findIndex((p, i) => i % 2 === 0 && p.s > 19065);
          const sign = track === 'gp';
          const s = sign ? boardPositions(road).brakes[board]!.p.s : road.points[station]!.s;
          const steps = sign
            ? [
                320, 300, 280, 260, 240, 230, 220, 210, 200, 190, 180, 170, 160, 150, 140, 130, 120,
                110, 100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 15,
              ]
            : [
                114, 110, 105, 100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20,
                15,
              ];
          await inspect(
            browser,
            url,
            backend,
            track,
            false,
            async (page) => {
              if (hood) await page.keyboard.press('v');
              assert.equal(await page.evaluate(() => window.circuitHooks.renderer.hoodView), hood);
              const start = await page.evaluate(
                (s) => window.circuitFootage.prepare(1, s, 60),
                s - steps[0]! - 52,
              );
              const rows = [];
              for (const delta of steps) {
                const state = await page.evaluate(async (at) => {
                  // advance() finishes a pair of ticks. Centre its possible
                  // overshoot and the one still tick around the distance mark.
                  window.circuitFootage.advance(at - 0.5);
                  await new Promise(requestAnimationFrame);
                  return window.circuitFootage.still();
                }, s - delta);
                assert(Math.abs(s - state.s - delta) < 1, JSON.stringify({ s, state, delta }));
                const png = await page.screenshot({
                  path: join(folder, key + '-' + delta + '.png'),
                });
                const { slot, shown, max } = await probe(page, sign ? board : -1, station);
                assert(
                  shown.area <= max.area &&
                    shown.affected <= max.affected &&
                    shown.area <= shown.affected,
                  JSON.stringify({ key, delta, shown, max }),
                );
                rows.push({ state, slot, metres: s - state.s, shown, max, image: sha(png) });
              }
              const onset = rows.find((r) => r.shown.area >= 10);
              console.log(
                key,
                onset?.metres,
                rows.map((r) => r.shown.area + '/' + r.max.area).join(' '),
              );
              assert(onset);
              writeFileSync(
                join(folder, key + '.json'),
                JSON.stringify({
                  build,
                  chrome: browser.version(),
                  key,
                  start,
                  s,
                  pack: sha(src),
                  rows,
                }),
              );
            },
            linear ? 'art&linear' : 'art',
          );
        }
  } finally {
    await browser.close();
  }
}, true);
