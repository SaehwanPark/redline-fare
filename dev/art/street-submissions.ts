import type { Object3D } from 'three';
import type {} from './zip-site';

// The bridge and window controls reach through the foreground. Repeat
// those controls with just the streamed street layers removed on both
// ZIPs. Restore the actual visibility flags before advancing the clock.
export function streetVisibility(restore: boolean[] | null, controller = window.zipRenderer!) {
  const city = controller['cityOverlays']!;
  const signals = city['signals'];
  const meshes: Object3D[] = [
    ...city['nearby'].map((layer) => layer.mesh),
    signals['poles'],
    signals['lights'],
    signals['names']!['mesh'],
  ];
  const pool = city['nearby'][11]!.mesh;
  // Sidewalk spill shares the street-light texture. Leaving the spill
  // visible changes pixels under the very same lamp in the two controls.
  const material = pool.material;
  if (Array.isArray(material) || !('map' in material) || !material.map)
    throw Error('Missing lamp texture');
  const spill = city.group.children.filter(
    (item) =>
      item !== pool &&
      'material' in item &&
      (item.material as { map?: unknown }).map === material.map,
  );
  if (spill.length !== 1) throw Error('Expected one light spill');
  meshes.push(spill[0]!);
  if (meshes.length !== 17 || new Set(meshes).size !== meshes.length)
    throw Error('Unexpected street layers');
  const flags = meshes.map((mesh) => mesh.visible);
  meshes.forEach((mesh, i) => {
    mesh.visible = restore?.[i] ?? false;
  });
  return flags;
}

// Independent submission control for the city fleet. Clone the camera on
// each pass, including the control, so Three records the sun pass every time.
export function streetCost(controller: NonNullable<Window['zipRenderer']>) {
  const renderer = controller['renderer'];
  const paint = () => {
    const calls = renderer.getDrawCalls(),
      triangles = renderer.getTriangles();
    renderer.render(controller['built'].scene, controller['cameraRig'].camera.clone());
    return {
      calls: renderer.getDrawCalls() - calls,
      triangles: renderer.getTriangles() - triangles,
    };
  };
  const full = paint();
  const flags = streetVisibility(null, controller);
  let bare;
  try {
    bare = paint();
  } finally {
    streetVisibility(flags, controller);
  }
  return { full, bare, restored: paint() };
}

declare global {
  interface Window {
    artStreetCost: () => ReturnType<typeof streetCost>;
  }
}

// Draw without one layer at a time. Do not infer a draw from mesh.count,
// because the renderer can skip an empty layer or submit it for shadows too.
export async function streetSubmissions() {
  const ctrl = window.zipRenderer!;
  const overlays = ctrl['cityOverlays']!;
  const renderer = ctrl['renderer'];
  const scene = ctrl['built'].scene;
  const camera = ctrl['cameraRig'].camera;
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const { paint, compare } = {
    async paint() {
      await new Promise(window.nativeFrame!);
      const start = renderer.getDrawCalls();
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, 0, 0);
      return {
        calls: renderer.getDrawCalls() - start,
        image: ctx.getImageData(0, 0, 1280, 720).data,
      };
    },
    compare(a: Uint8ClampedArray, b: Uint8ClampedArray) {
      let pixels = 0,
        peak = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(
          Math.abs(a[i]! - b[i]!),
          Math.abs(a[i + 1]! - b[i + 1]!),
          Math.abs(a[i + 2]! - b[i + 2]!),
        );
        if (d) pixels++;
        peak = Math.max(peak, d);
      }
      return { pixels, peak };
    },
  };
  const full = await paint();
  const layers = [];
  for (const [index, layer] of overlays['nearby'].entries()) {
    const { mesh } = layer;
    const { count, visible } = mesh;
    mesh.visible = false;
    const bare = await paint();
    mesh.visible = visible;
    layers.push({
      index,
      count,
      visible,
      calls: full.calls - bare.calls,
      ...compare(full.image, bare.image),
    });
  }
  const again = await paint();
  if (full.calls !== again.calls) throw Error('Unstable scene');
  return {
    tick: window.stanceCity!.sim.getSnapshot().tick,
    view: camera.matrixWorld.toArray(),
    calls: full.calls,
    layers,
    repeat: compare(full.image, again.image),
  };
}
