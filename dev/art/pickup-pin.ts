import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Page } from 'playwright';

// Check composited pixels, including the HUD. These are interior points
// on the pickup texture, not interpolated samples on the outer silhouette.
export async function pickupPin(
  page: Page,
  path: string,
  pin: { x: number; y: number; side: number },
) {
  const { x, y, side } = pin;
  assert(side >= 16 && x >= 0 && y >= 0 && x + side < 1280 && y + side < 720);
  const clip = {
    x: Math.floor(x),
    y: Math.floor(y),
    width: Math.ceil(x + side) - Math.floor(x),
    height: Math.ceil(y + side) - Math.floor(y),
  };
  const png = await page.screenshot({ path, clip });
  const rgb = await page.evaluate(
    async ({ data, left, top, size }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0);
      // Head, shoulders, dark inset, cyan ring and lower point.
      return [
        [128, 75],
        [128, 123],
        [85, 99],
        [49, 99],
        [128, 192],
      ].map(([u, v]) => {
        const sx = Math.floor(left + (size * u!) / 256);
        const sy = Math.floor(top + (size * v!) / 256);
        const color = ctx.getImageData(sx, sy, 1, 1).data;
        return [color[0]!, color[1]!, color[2]!] as const;
      });
    },
    { data: png.toString('base64'), left: x - clip.x, top: y - clip.y, size: side },
  );
  const luminance = rgb.map(([r, g, b]) => (54 * r + 183 * g + 19 * b) / 256);
  const contrast = Math.min(luminance[0]!, luminance[1]!) - luminance[2]!;
  const blue = Math.min(...rgb.slice(3).map(([r, g, b]) => Math.min(b - r, g - r)));
  return { clip, rgb, contrast, blue, sha: createHash('sha256').update(png).digest('hex') };
}
