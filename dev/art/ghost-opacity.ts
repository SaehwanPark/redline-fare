// Evaluated in the development preview after the normal HUD capture. Change
// only ghost visibility and opacity. No physics, camera or clock advances.
export function ghostOpacity() {
  const { renderer } = window.circuitHooks;
  const mesh = renderer['ghostCar']?.mesh;
  if (!mesh?.visible) throw Error('No visible ghost');
  const { scene } = renderer['built'];
  const backend = renderer['renderer'];
  const eye = renderer['cameraRig'].camera;
  const canvas = document.createElement('canvas');
  canvas.width = backend.domElement.width;
  canvas.height = backend.domElement.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error('Missing ghost readback canvas');
  ctx.globalCompositeOperation = 'copy';
  // Methods keep this Playwright callback independent of Node's tsx helpers.
  const sample = {
    capture() {
      backend.render(scene, eye.clone());
      ctx.drawImage(backend.domElement, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    },
    difference(a: Uint8ClampedArray, b: Uint8ClampedArray, i: number) {
      return Math.max(
        Math.abs(a[i]! - b[i]!),
        Math.abs(a[i + 1]! - b[i + 1]!),
        Math.abs(a[i + 2]! - b[i + 2]!),
      );
    },
  };
  const opacity = mesh.material.opacity;
  const normal = sample.capture();
  let background, solid;
  try {
    mesh.visible = false;
    background = sample.capture();
    mesh.visible = true;
    mesh.material.opacity = 1;
    solid = sample.capture();
  } finally {
    mesh.visible = true;
    mesh.material.opacity = opacity;
  }
  const repeat = sample.capture();
  let visible = 0,
    translucent = 0,
    changed = 0;
  for (let i = 0; i < normal.length; i += 4) {
    if (sample.difference(normal, repeat, i) > 1) changed++;
    // Require a contribution from the car AND a visible difference from
    // the same mesh rendered at full opacity at this exact pixel.
    if (sample.difference(normal, background, i) < 8) continue;
    visible++;
    if (sample.difference(normal, solid, i) >= 8) translucent++;
  }
  return { visible, translucent, changed };
}
