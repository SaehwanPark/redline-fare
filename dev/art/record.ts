import { fixedCamera } from './fixed-camera';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { writeFileSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { version } from '../../package.json';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';
import { PHYSICS_VERSION } from '../../src/shared/circuit/timing';
import { sourceRevision } from '../headless/revision';
import type {} from './trace';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export function captureBuild() {
  return {
    ...fixedCamera,
    revision: sourceRevision(),
    version,
    zip: sha(readFileSync('artifacts/drive-lets-drive-' + version + '.zip')),
  };
}
export async function record(page: Page, base: string, pack: string, scenario: object) {
  const { sight, inputs, trajectory, camera, vehicle } = await page.evaluate(() =>
    window.artTrace(),
  );
  const input = Buffer.from(inputs, 'base64');
  assert.equal(input.length, vehicle.tick * 9 * 8);
  assert.equal(vehicle.totalCollisions, 0);
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  });
  const state = {
    scenario,
    gpu,
    chrome: page.context().browser()?.version(),
    viewport: page.viewportSize(),
    dpr: await page.evaluate(() => devicePixelRatio),
    settings: DEFAULT_SETTINGS,
    reducedMotion: await page.evaluate(
      () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    ),
    parts: 'stock',
    physics: PHYSICS_VERSION,
    pack: sha(readFileSync(pack)),
    input: sha(input),
    trajectory: Buffer.from(trajectory).toString('hex'),
    camera,
    vehicle,
  };
  const build = captureBuild();
  writeFileSync(base + '.sight.json', JSON.stringify(sight));
  writeFileSync(base + '.f64.gz', gzipSync(input));
  writeFileSync(base + '.trace.json', JSON.stringify({ build, state }));
}
