import { chromium } from 'playwright';
import type { Mesh } from 'three';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect } from './open-circuit';
import { captureBuild } from './record';
import { withPreview } from '../circuit/preview';
import type {} from './cell-probe';

// Isolate the two receivers. Keep every leaf, fence, sign and shadow caster
// in place, so high contrast from their silhouettes cannot inflate detail.
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/rubber';
const build = captureBuild();
const settings = JSON.parse(readFileSync(join(dir, 'seams.json'), 'utf8'));
assert.equal(settings.revision, build.revision);
const s = Number(settings.records[2].verge.scan.rows[0].s);
assert.equal(s, 639.79);
await withPreview(async (url) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const gpu of ['webgpu', 'webgl2']) {
      await inspect(browser, url, gpu, 'south', false, async (page) => {
        const { images, pose } = await page.evaluate((s) => {
          const api = window.cellAudit;
          const start = api.line(s, false, 1, 22, true);
          const ticks = [];
          for (let i = 0; i < 4; i++) ticks.push(api.next());
          const rig = window.circuitHooks.renderer;
          const scene = rig['built'].scene;
          const rd = rig['renderer'];
          const cam = rig['cameraRig'].camera;
          const earth = scene.children.filter((obj): obj is Mesh => {
            const m = obj as Mesh;
            return (
              m.visible &&
              m.isMesh &&
              !('isInstancedMesh' in m) &&
              !Array.isArray(m.material) &&
              m.material.type === 'MeshLambertNodeMaterial' &&
              (m.geometry.hasAttribute('uv') || m.geometry.hasAttribute('groundPlane'))
            );
          });
          const surfaces = new Set(earth.map((m) => m.geometry.getAttribute('position').count));
          if (surfaces.size !== 2 || earth.some((m) => m.material !== earth[0]!.material))
            throw Error('Expected shared valley and cuttings');
          const images = [];
          try {
            for (const visible of [true, false]) {
              for (const mesh of earth) mesh.visible = visible;
              rd.render(scene, cam);
              images.push(rd.domElement.toDataURL().split(',')[1]!);
            }
          } finally {
            for (const mesh of earth) mesh.visible = true;
          }
          return { images, pose: { start, ticks } };
        }, s);
        const stem = join(dir, 'slope-' + gpu);
        writeFileSync(stem + '.json', JSON.stringify({ build, pose, chrome: browser.version() }));
        writeFileSync(stem + '.png', Buffer.from(images[0]!, 'base64'));
        writeFileSync(stem + '-hidden.png', Buffer.from(images[1]!, 'base64'));
        console.log(
          gpu,
          pose.ticks[3]!.state.tick,
          images.map((s) => s.length),
        );
      });
    }
  } finally {
    await browser.close();
  }
}, true);
