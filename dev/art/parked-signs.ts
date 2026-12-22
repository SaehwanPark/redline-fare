// Separately omit the lettering and its backing at tick zero. Read back
// the atlas only after the original layers are visible again.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { streetVisibility } from './street-submissions';
import { wheelView } from './tyre-view';

function layers(step: 'letters' | 'cover' | 'restore') {
  const scene = window.zipRenderer!['built'].scene;
  const signs = scene.getObjectByName('storefront signs');
  if (!signs?.parent) throw Error('Missing store signs');
  // The shop builder adds the two meshes consecutively to the same group.
  const siblings = signs.parent.children;
  const canopy = siblings[siblings.indexOf(signs) + 1];
  if (!canopy?.receiveShadow || !('isMesh' in canopy)) throw Error('Missing shop canopy');
  if (signs.visible !== (step === 'letters') || canopy.visible !== (step !== 'restore'))
    throw Error('Unexpected shop layers');
  signs.visible = step === 'restore';
  canopy.visible = step !== 'cover';
}

function printShop() {
  const resources = window.zipRenderer!['cityOverlays']!['disposables'];
  const sheets = resources.flatMap((item) => {
    const canvas = 'image' in item ? item.image : null;
    return canvas instanceof HTMLCanvasElement && canvas.width === 512 && canvas.height === 1280
      ? [canvas]
      : [];
  });
  if (sheets.length !== 1) throw Error('Unexpected shop sign atlas count ' + sheets.length);
  return sheets[0]!.toDataURL().split(',')[1]!;
}

export async function parkedSigns(page: Page, base: string) {
  const flags = await page.evaluate(streetVisibility, null);
  try {
    await page.evaluate(layers, 'letters' as const);
    const hidden = await page.evaluate(wheelView);
    await page.evaluate(layers, 'cover' as const);
    const uncovered = await page.evaluate(wheelView);
    await page.evaluate(layers, 'restore' as const);
    assert.deepEqual(hidden.physics, uncovered.physics);
    assert.deepEqual(hidden.pose, uncovered.pose);
    const restored = await page.evaluate(wheelView);
    assert.deepEqual(hidden.physics, restored.physics);
    assert.deepEqual(hidden.pose, restored.pose);
    assert.equal(hidden.physics.tick, 0);
    for (const [label, take] of [
      ['bare', hidden],
      ['uncovered', uncovered],
      ['restored', restored],
    ] as const) {
      const side = take.sides.find((s) => s.sign === -1)!;
      writeFileSync(base + '-' + label + '.png', Buffer.from(side.png, 'base64'));
    }
  } finally {
    assert(!(await page.evaluate(streetVisibility, flags)).some(Boolean));
  }
  const atlas = await page.evaluate(printShop);
  writeFileSync(base + '-signs.png', Buffer.from(atlas, 'base64'));
}
