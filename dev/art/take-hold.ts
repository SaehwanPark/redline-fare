import type {} from './zip-driver';

// At a completely still tick, measure even sub-threshold GPU variation.
// Each difference includes its coordinates and both RGBA values.
export async function heldPixels(draws: number) {
  const controller = window.zipRenderer!;
  const renderer = controller['renderer'];
  const camera = controller['cameraRig'].camera;
  const scene = controller['built'].scene;
  const city = window.zipReplay.street()!;
  const tick = city.sim.getSnapshot().tick;
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const data = [];
  let base: Uint8ClampedArray | undefined;
  let first = '';
  for (let draw = 0; draw < draws; draw++) {
    await new Promise(window.nativeFrame!);
    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, 0);
    const pixels = ctx.getImageData(0, 0, 1280, 720).data;
    const changes = [];
    if (!base) {
      first = canvas.toDataURL('image/png').split(',')[1]!;
      base = pixels;
    } else {
      const reference = new Uint32Array(base.buffer);
      const packed = new Uint32Array(pixels.buffer);
      for (let i = 0; i < packed.length; i++) {
        if (reference[i] === packed[i]) continue;
        changes.push([i, reference[i]!, packed[i]!]);
        if (changes.length > 256) throw Error('Unstable stationary view');
      }
    }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pixels)));
    data.push({ hash, changes });
  }
  if (city.sim.getSnapshot().tick !== tick) throw Error('Clock moved during the hold');
  return { first, data, tick, camera: camera.matrixWorld.toArray() };
}
