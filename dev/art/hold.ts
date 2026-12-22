import type { Page } from 'playwright';

// Hold a fixed pose in production camera and rendering state. Cross an
// animation frame between submissions, unlike the cloned light passes.
export async function hold(page: Page, count = 120, recordPixels = false) {
  const settings = { steps: count, pixels: recordPixels };
  return page.evaluate(async ({ steps, pixels }) => {
    const stage = window.circuitHooks.renderer;
    const scene = stage['built'].scene;
    const backend = stage['renderer'];
    const camera = stage['cameraRig'].camera;
    const canvas = document.createElement('canvas');
    canvas.width = backend.domElement.width;
    canvas.height = backend.domElement.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.globalCompositeOperation = 'copy';
    let reference: Uint8ClampedArray | undefined;
    const rows = [];
    const hashes: string[] = [];
    let first: string | undefined;
    for (let index = -1; index < steps; index++) {
      await new Promise(requestAnimationFrame);
      backend.render(scene, camera);
      ctx.drawImage(backend.domElement, 0, 0);
      const rgb = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      if (pixels) {
        if (!reference) first = canvas.toDataURL('image/png').split(',')[1]!;
        const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', rgb));
        hashes.push(Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join(''));
      }
      if (!reference) {
        reference = rgb;
        continue;
      }
      let highest = -1,
        changed = 0,
        peak = 0,
        sum = 0;
      for (let i = 0; i < rgb.length; i += 4) {
        const d =
          Math.abs(
            54 * (rgb[i]! - reference[i]!) +
              183 * (rgb[i + 1]! - reference[i + 1]!) +
              19 * (rgb[i + 2]! - reference[i + 2]!),
          ) / 256;
        if (d > peak) {
          highest = i;
          peak = d;
        }
        sum += d;
        if (d >= 8) changed++;
      }
      rows.push({
        index,
        peak,
        sum,
        changed,
        worst:
          highest < 0
            ? null
            : {
                x: (highest / 4) % canvas.width,
                y: Math.floor(highest / 4 / canvas.width),
                before: [...reference.slice(highest, highest + 4)],
                after: [...rgb.slice(highest, highest + 4)],
              },
      });
    }
    return {
      backend: backend.backendName,
      width: canvas.width,
      height: canvas.height,
      rows,
      ...(pixels && { hashes, first }),
    };
  }, settings);
}
