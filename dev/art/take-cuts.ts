import type { Frame } from './take-frame';
import type {} from './zip-driver';

export type Layer = 'surface' | 'trees' | 'grass';

export function crossings(a: Frame, b: Frame) {
  const layers: Layer[] = [];
  for (const [name, size, offset] of [
    ['surface', 160, 0],
    ['trees', 80, 0.5],
    ['grass', 64, 0],
  ] as const) {
    for (const i of [0, 2]) {
      if (
        Math.floor(a.position[i]! / size + offset) !== Math.floor(b.position[i]! / size + offset)
      ) {
        layers.push(name);
        break;
      }
    }
  }
  return layers;
}

// Run separately from the film. At the first frame in the new cell, keep
// the same camera, physics and shadow focus. Only ask one renderer layer
// to use the selection from one frame ago. Restore it and redraw again.
export async function compareSelection(args: { layer: Layer; previous: number[] }) {
  const { renderer, sim } = window.zipSession!;
  const { scene, batches, forest } = renderer['built'];
  const camera = renderer['cameraRig'].camera;
  const surface = renderer['renderer'];
  const tick = sim.getSnapshot().tick;
  const here = renderer['interpPos'].clone();
  const { width, height } = surface.domElement;
  if (width !== 1280 || height !== 720 || !batches || !forest)
    throw Error('Missing circuit layers');
  const layer = args.layer === 'grass' ? batches.grass : args.layer === 'trees' ? forest : batches;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const paint = canvas.getContext('2d', { willReadFrequently: true })!;
  paint.globalCompositeOperation = 'copy';
  const { draw, delta } = {
    async draw() {
      await new Promise(requestAnimationFrame);
      surface.render(scene, camera);
      paint.drawImage(surface.domElement, 0, 0);
      const data = paint.getImageData(0, 0, width, height).data;
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
      return { data, hash };
    },
    delta(a: Uint8ClampedArray, b: Uint8ClampedArray) {
      let changed = 0,
        peak = 0,
        first = -1;
      for (let i = 0; i < a.length; i += 4) {
        let value = 0;
        for (let j = i; j < i + 4; j++) value = Math.max(value, Math.abs(a[j]! - b[j]!));
        if (!value) continue;
        if (first < 0) first = i / 4;
        if (value > peak) peak = value;
        changed++;
      }
      return { changed, peak, first };
    },
  };
  const items = scene.children;
  const active = items.map((o) => o.visible);
  const a = await draw();
  layer.update(args.previous[0]!, args.previous[2]!);
  if (args.layer === 'surface') batches.grass.update(here.x, here.z);
  const switches = items.filter((o, i) => o.visible !== active[i]).length;
  const b = await draw();
  layer.update(here.x, here.z);
  const c = await draw();
  if (tick !== sim.getSnapshot().tick || items.some((o, i) => o.visible !== active[i]))
    throw Error('Failed to restore the frozen frame');
  return {
    layer: args.layer,
    tick,
    switches,
    here: here.toArray(),
    hashes: [a.hash, b.hash, c.hash],
    change: delta(a.data, b.data),
    repeat: delta(a.data, c.data),
  };
}
