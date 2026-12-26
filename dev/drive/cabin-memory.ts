import assert from 'node:assert/strict';
import type { Plugin } from 'vite';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { lab } from './lab';
import { launch } from './cabin-tests';
import { fleet, type CarId } from '../../src/shared/fleet';

declare global {
  interface Window {
    swapCabin(id: CarId, garage: boolean): void;
    cabinMemory(): {
      geometries: number;
      textures: number;
      attributesSize: number;
      texturesSize: number;
    };
  }
}
const swaps: Plugin = {
  name: 'cabin-resources',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/src/renderer/create-renderer.ts')) return;
    return (
      "import {mountainPreset} from '../shared/mountain-cars';\n" +
      code.replace(
        'await gpuRenderer.init();',
        'await gpuRenderer.init(); window.cabinMemory=()=>({...gpuRenderer.info.memory});' +
          'window.swapCabin=(car,garage)=>{const r=window.driveHooks.renderer;const p=mountainPreset(car);if(garage)r.applyPresetVisuals(p);else r.view.changeCar(p);};',
      )
    );
  },
};
const dir = 'artifacts/drive/60b';
mkdirSync(dir, { recursive: true });
const site = await lab([swaps]);
const rows = [];
try {
  for (const gl of [false, true]) {
    const page = await site.open(gl, gl);
    try {
      await launch(page, 'gp', 'ff_compact');
      for (const garage of [false, true]) {
        const cars = garage ? fleet.slice(0, 8) : fleet;
        const samples = await page.evaluate(async (cars) => {
          const renderer = window.driveHooks.renderer;
          const { view } = renderer;
          const frames = {
            async next() {
              await new Promise<void>((r) =>
                requestAnimationFrame(() => requestAnimationFrame(() => r())),
              );
              await renderer.afterSubmission();
            },
          };
          const scene = renderer['built'].scene;
          const rows = [];
          // Warm the shaders and per-model dimensions. Inspect the renderer
          // for live objects after completed submissions, not total JS heap.
          await view.select('cockpit');
          for (let cycle = 0; cycle < 5; cycle++) {
            let disposed = 0;
            for (const car of cars) {
              const old = view.cabin!;
              for (const resource of [
                old.shell.geometry,
                old.wheel.geometry,
                old.dials.mesh.geometry,
                old.shell.material,
                old.dials.mesh.material,
                old.dials.mesh.material.map!,
              ]) {
                resource.addEventListener('dispose', () => {
                  disposed++;
                });
              }
              window.swapCabin(car, cars.length === 8);
              await frames.next();
              if (old.group.parent || !view.cabin!.group.visible || view.cabin!.layout.id !== car)
                throw Error('Cabin replacement ' + car);
            }
            await view.select('hood');
            await frames.next();
            await view.select('cockpit');
            await frames.next();
            const { geometries, textures, attributesSize, texturesSize } = window.cabinMemory();
            rows.push({
              cycle,
              disposed,
              objects: scene.children.length,
              geometries,
              textures,
              attributesSize,
              texturesSize,
            });
          }
          return rows;
        }, cars);
        console.log(gl, garage, samples);
        for (const { cycle, disposed, ...sample } of samples) {
          assert.equal(disposed, cars.length * 6);
          assert(sample.geometries > 0 && sample.textures > 0);
          if (cycle > 1)
            for (const k of Object.keys(sample) as (keyof typeof sample)[])
              assert.equal(sample[k], samples[1]![k], k + ' after ' + cycle);
        }
        rows.push({ gl, garage, cars, samples });
      }
    } finally {
      await page.close();
    }
  }
  writeFileSync(dir + '/memory.json.gz', gzipSync(JSON.stringify(rows)));
} finally {
  await site.close();
}
