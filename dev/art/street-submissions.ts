import type {} from './zip-site';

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
