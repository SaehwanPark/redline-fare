import { chromium, type Page } from 'playwright';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect } from './open-circuit';
import { captureBuild } from './record';
import { withPreview } from '../circuit/preview';
import type {} from './cell-probe';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/rubber';
const build = captureBuild();
const settings = JSON.parse(readFileSync(join(dir, 'seams.json'), 'utf8'));
assert.equal(settings.revision, build.revision);
const s = Number(settings.records[2].verge.scan.rows[0].s);
assert.equal(s, 639.79);
const stress = process.argv.includes('--stress');
const bank = process.argv.includes('--bank');
const stages = ['all', 'hidden', 'switch', 'recovered'] as const;

// Compare the entire canvas while no simulation, camera or controls advance.
// The hidden pass distinguishes the near verge from distant guide marks.
async function measure(page: Page, mode: (typeof stages)[number]) {
  return page.evaluate(
    async ({ mode, frames }) => {
      const api = window.cellAudit;
      const h = window.circuitHooks.renderer;
      const scene = h['built'].scene;
      const rd = h['renderer'],
        cam = h['cameraRig'].camera;
      const plots = scene.children.filter((o) => o.name === 'grass');
      const visible = plots.map((o) => o.visible);
      if (mode === 'hidden') for (const o of plots) o.visible = false;
      const canvas = document.createElement('canvas');
      const w = (canvas.width = rd.domElement.width);
      const height = (canvas.height = rd.domElement.height);
      const c = canvas.getContext('2d', { willReadFrequently: true })!;
      c.globalCompositeOperation = 'copy';
      let ref: Uint8ClampedArray | undefined;
      const rows = [];
      let changedGroups = 0;
      try {
        for (let i = -1; i < frames; i++) {
          await new Promise(requestAnimationFrame);
          if (mode === 'switch' && i >= 0) changedGroups += api.alternate(i % 2 === 0).groups;
          else rd.render(scene, cam);
          c.drawImage(rd.domElement, 0, 0);
          const rgb = c.getImageData(0, 0, w, height).data;
          if (!ref) {
            ref = rgb;
            continue;
          }
          let count = 0,
            delta = 0,
            at = 0,
            peak = 0,
            visibleChange = 0;
          for (let j = 0; j < rgb.length; j += 4) {
            const r = rgb[j]! - ref[j]!,
              g = rgb[j + 1]! - ref[j + 1]!,
              b = rgb[j + 2]! - ref[j + 2]!;
            const d = Math.max(Math.abs(r), Math.abs(g), Math.abs(b));
            if (!d) continue;
            count++;
            if (d > delta) {
              delta = d;
              at = j;
            }
            const y = Math.abs(54 * r + 183 * g + 19 * b) / 256;
            peak = Math.max(peak, y);
            if (y >= 8) visibleChange++;
          }
          const worst = delta
            ? [
                (at / 4) % w,
                Math.floor(at / (4 * w)),
                ...ref.slice(at, at + 3),
                ...rgb.slice(at, at + 3),
              ]
            : null;
          rows.push({ count, delta, peak, visibleChange, worst });
        }
      } finally {
        for (const [i, p] of plots.entries()) p.visible = visible[i]!;
      }
      return { mode, w, height, changedGroups, visible: visible.filter(Boolean).length, rows };
    },
    { mode, frames: stress ? 780 : 240 },
  );
}
await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const gpu of ['webgpu', 'webgl2']) {
      await inspect(browser, url, gpu, bank ? 'north' : 'south', false, async (page) => {
        const pose = await page.evaluate(
          ({ s, bank }) => {
            const api = window.cellAudit;
            const start = bank
              ? api.line(12012, false, 1, 14, false)
              : api.line(s, false, 1, 22, true);
            const ticks = [];
            for (let i = 0; i < 4; i++) ticks.push(api.next());
            return { start, ticks };
          },
          { s, bank },
        );
        const last = pose.ticks.at(-1)!;
        assert.notEqual(last.state.from, last.state.to);
        assert(last.backend.toLowerCase().endsWith(gpu));
        const runs = [];
        for (const stage of stages) {
          const r = await measure(page, stage);
          console.log(
            gpu,
            stage,
            Math.max(...r.rows.map((t) => t.count)),
            Math.max(...r.rows.map((t) => t.delta)),
            Math.max(...r.rows.map((t) => t.peak)),
            r.rows.filter((t) => t.visibleChange).length,
          );
          runs.push(r);
        }
        writeFileSync(
          join(dir, (bank ? 'bank-hold-' : 'hold-') + gpu + (stress ? '-stress.json' : '.json')),
          JSON.stringify({ build, chrome: browser.version(), pose, runs }),
        );
      });
    }
  } finally {
    await browser.close();
  }
}, true);
