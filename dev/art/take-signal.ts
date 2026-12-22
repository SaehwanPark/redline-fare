import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import type { InstancedMesh, BoxGeometry, MeshStandardMaterial } from 'three';
import { streetVisibility } from './street-submissions';
import { heldPixels } from './take-hold';
import { sha } from './takes';

// Only the quay perimeter uses the directly attached, 0.85-rough
// instanced boxes. It is excluded from both street update lists.
function perimeter(visible: boolean) {
  const scene = window.zipRenderer!['built'].scene;
  const meshes = scene.children.filter((object) => {
    const mesh = object as InstancedMesh<BoxGeometry, MeshStandardMaterial>;
    return (
      mesh.isInstancedMesh &&
      mesh.geometry.type === 'BoxGeometry' &&
      mesh.material.roughness === 0.85 &&
      mesh.castShadow &&
      mesh.receiveShadow
    );
  });
  if (meshes.length !== 1 || meshes[0]!.visible === visible)
    throw Error('Unexpected waterfront mesh');
  const wall = meshes[0]! as InstancedMesh;
  wall.visible = visible;
  return wall.count;
}

// Freeze the clock, then hide only the group being streamed. The
// nearby meshes and signal list change at different frames.
export async function holdLayer(
  page: Page,
  location: string,
  frame: number,
  layer: 'street' | 'signal',
  audit = false,
) {
  const exposure = async (name: string, count = 120) => {
    const { first, ...values } = await page.evaluate(heldPixels, count);
    const png = Buffer.from(first, 'base64');
    writeFileSync(join(location, name + '-' + frame + '.png'), png);
    return { ...values, png: sha(png) };
  };
  const full = await exposure('all');
  const flags = await page.evaluate(streetVisibility, null);
  const mask = flags.map((on, i) => on && (layer === 'street' ? i >= 13 : i < 13 || i > 15));
  assert.deepEqual(flags.slice(13, 16), [true, true, true]);
  assert(!(await page.evaluate(streetVisibility, mask)).some(Boolean));
  const bare = await exposure('bare', audit ? 600 : 120);
  let wall;
  if (audit) {
    const instances = await page.evaluate(perimeter, false);
    try {
      wall = { instances, sample: await exposure('without-wall') };
      assert.deepEqual(wall.sample.camera, full.camera);
      assert.equal(wall.sample.tick, full.tick);
    } finally {
      assert.equal(await page.evaluate(perimeter, true), instances);
    }
  }
  assert.deepEqual(await page.evaluate(streetVisibility, flags), mask);
  const restored = await exposure('restored');
  for (const run of [bare, restored]) {
    assert.deepEqual(run.camera, full.camera);
    assert.equal(run.tick, full.tick);
  }
  const record = { frame, full, bare, restored, flags, mask, wall };
  writeFileSync(join(location, layer + '.json.gz'), gzipSync(JSON.stringify(record)));
}
