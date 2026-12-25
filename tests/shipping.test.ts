import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { shippingModule } from '../scripts/shipping';

const root = resolve('.');
const ships = (name: string) => shippingModule(resolve(root, name), root);

it('keeps the browser entry, credits and actual runtime dependencies in the production graph', () => {
  for (const file of [
    'index.html',
    'src/main.ts',
    'assets-manifest.json',
    'node_modules/preact/hooks/dist/hooks.module.js',
    'node_modules/@dimforge/rapier3d-compat/rapier.mjs',
    'node_modules/three/build/three.webgpu.js',
    'node_modules/.pnpm/preact@10.29.8/node_modules/preact/hooks/dist/hooks.module.js',
    'node_modules/.pnpm/@dimforge+rapier3d-compat@0.21.0/node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs',
    'node_modules/.pnpm/three@0.187.0/node_modules/three/build/three.webgpu.js',
  ])
    expect(ships(file), file).toBe(true);
  expect(shippingModule('\0vite/modulepreload-polyfill.js', root)).toBe(true);
  expect(shippingModule('\0vite/preload-helper.js', root)).toBe(true);
});

it('rejects development code before minification removes bridge names', () => {
  for (const file of [
    'dev/browser/audio.ts',
    'dev/headless/playtest.ts',
    'dev/mcp/server.ts',
    'src/debug/tuning-panel.ts',
    'tests/shipping.test.ts',
    'node_modules/lil-gui/dist/lil-gui.esm.js',
    'node_modules/@modelcontextprotocol/sdk/server.js',
    'node_modules/three/node_modules/vitest/index.js',
    'node_modules/three-extra/index.js',
    'node_modules/.pnpm/lil-gui@0.21.0/node_modules/lil-gui/dist/lil-gui.esm.js',
    'node_modules/.pnpm/three@0.187.0/node_modules/three/node_modules/vitest/index.js',
    'node_modules/.pnpm/three@0.187.0/node_modules/vitest/index.js',
    '../src/main.ts',
  ])
    expect(ships(file), file).toBe(false);
});
