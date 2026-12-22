// Read the disputed lower-right pavement sample after a complete capture.
// Each draw uses the frozen production camera, on the existing scene.
export function sampleKarussell() {
  const stage = window.circuitHooks.renderer;
  const { scene, batches, sunLight: sun, vehicle } = stage['built'];
  const backend = stage['renderer'];
  const { camera } = stage['cameraRig'];
  const x = 1275,
    y = 631;
  const canvas = document.createElement('canvas');
  canvas.width = backend.domElement.width;
  canvas.height = backend.domElement.height;
  if (!batches || canvas.width !== 1280 || canvas.height !== 720) throw Error('Unexpected view');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const { read } = {
    read() {
      backend.render(scene, camera.clone());
      ctx.drawImage(backend.domElement, 0, 0);
      return Array.from(ctx.getImageData(x, y, 1, 1).data);
    },
  };
  const surfaces = batches.surfaces['parts'].filter((p) => p.mesh.visible);
  const blob = vehicle.blobShadow;
  if (!sun.castShadow || !blob.visible || !surfaces.length) throw Error('Missing receiver');
  const full = read();
  try {
    blob.visible = false;
    const noDecal = read();
    blob.visible = true;
    sun.castShadow = false;
    const noSunShadow = read();
    sun.castShadow = true;
    for (const { mesh } of surfaces) mesh.visible = false;
    const noSurface = read();
    for (const { mesh } of surfaces) mesh.visible = true;
    const restored = read();
    return { x, y, full, noDecal, noSunShadow, noSurface, restored };
  } finally {
    blob.visible = true;
    sun.castShadow = true;
    for (const { mesh } of surfaces) mesh.visible = true;
  }
}
