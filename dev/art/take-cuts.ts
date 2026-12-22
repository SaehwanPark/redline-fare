import type { Frame } from './take-frame';
import type {} from './zip-driver';

export type Layer = 'surface' | 'trees' | 'grass' | 'street' | 'redraw' | 'signals';

// The signal mast list refreshes on its own clock, independently from
// the street grid. An equal count can still mean two exchanged masts.
export function signalSelection() {
  const city = window.zipReplay.street()!;
  const group = window.zipRenderer!['cityOverlays']!['signals'];
  if (group['lastUpdate'] !== city.getVehicleSnapshot().simTimeSec) return null;
  const mesh = group['poles'];
  const ids = [];
  for (let i = 0; i < mesh.count; i++)
    ids.push(mesh.instanceMatrix.array[16 * i + 12] + ',' + mesh.instanceMatrix.array[16 * i + 14]);
  return ids;
}

// Revisit the frames at which the two city recordings of the same game
// differed outside the minimap. Repeat on the other backend as well.
const redraws: Record<string, number[]> = {
  merge: [239, 330, 546, 570, 707, 728],
  'old-city': [21, 27, 39, 129, 307, 350, 362, 384, 398, 400, 406, 498],
};

export function crossings(a: Frame, b: Frame, id: string, frame: number) {
  const layers: Layer[] = [];
  const city = redraws[id];
  if (city) {
    if ([0, 2].some((i) => Math.round(a.position[i]! / 80) !== Math.round(b.position[i]! / 80)))
      layers.push('street');
    if (city.includes(frame)) layers.push('redraw');
    return layers;
  }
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
  const city = window.zipReplay.street();
  const sim = city?.sim ?? window.zipSession!.sim;
  const renderer = city ? window.zipRenderer! : window.zipSession!.renderer;
  const { scene, batches, forest } = renderer['built'];
  const camera = renderer['cameraRig'].camera;
  const surface = renderer['renderer'];
  const tick = sim.getSnapshot().tick;
  const here = renderer['interpPos'].clone();
  const { width, height } = surface.domElement;
  if (width !== 1280 || height !== 720 || (!city && (!batches || !forest)))
    throw Error('Missing frame layers');
  const nearby = renderer['cityOverlays']?.['nearby'];
  const counts = nearby?.map((o) => o.mesh.count);
  const signals = renderer['cityOverlays']?.['signals'];
  const time = signals?.['lastUpdate'];
  const before = signals?.['poles'].count;
  const { select } = {
    select(x: number, z: number) {
      if (args.layer === 'redraw') return;
      if (args.layer === 'signals') {
        if (!signals || time !== sim.getSnapshot().simTimeSec || sim.getSnapshot().totalCollisions)
          throw Error('Invalid signals');
        signals['lastUpdate'] = -1;
        signals.update(x, z, time);
        return;
      }
      if (args.layer === 'street') {
        if (!nearby?.length || sim.getSnapshot().totalCollisions)
          throw Error('Invalid street control');
        for (const l of nearby) l.update(x, z);
        return;
      }
      const layer =
        args.layer === 'grass' ? batches!.grass : args.layer === 'trees' ? forest! : batches!;
      layer.update(x, z);
      if (args.layer === 'surface') batches!.grass.update(here.x, here.z);
    },
  };
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const paint = canvas.getContext('2d', { willReadFrequently: true })!;
  paint.globalCompositeOperation = 'copy';
  const { draw, delta } = {
    async draw() {
      await new Promise(city ? window.nativeFrame! : requestAnimationFrame);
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
  select(args.previous[0]!, args.previous[2]!);
  const switches = nearby
    ? nearby.filter((o, i) => o.mesh.count !== counts![i]).length
    : items.filter((o, i) => o.visible !== active[i]).length;
  const b = await draw();
  select(here.x, here.z);
  const street = [];
  if (nearby && args.layer === 'street') {
    for (const [index, layer] of nearby.entries()) {
      const { mesh } = layer;
      layer.update(args.previous[0]!, args.previous[2]!);
      const previous = mesh.count;
      const isolated = await draw();
      layer.update(here.x, here.z);
      street.push({
        index,
        visible: mesh.visible,
        radius: layer['radius'],
        previous,
        current: mesh.count,
        sha: isolated.hash,
        change: delta(a.data, isolated.data),
      });
    }
  }
  const c = await draw();
  if (
    tick !== sim.getSnapshot().tick ||
    signals?.['poles'].count !== before ||
    signals?.['lastUpdate'] !== time ||
    nearby?.some((o, i) => o.mesh.count !== counts![i]) ||
    items.some((o, i) => o.visible !== active[i])
  )
    throw Error('Failed to restore the frozen frame');
  return {
    layer: args.layer,
    tick,
    switches,
    ...(street.length ? { street } : {}),
    here: here.toArray(),
    hashes: [a.hash, b.hash, c.hash],
    change: delta(a.data, b.data),
    repeat: delta(a.data, c.data),
  };
}
