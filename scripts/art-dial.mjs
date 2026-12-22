import assert from 'node:assert/strict';
import { frame } from './art-sheets.mjs';

// Independent screen check: project from the saved world camera and HUD
// reading, without importing any clock mesh, stage table or hand transforms.
function pixel(camera, point) {
  const [x, y, z] = point.map((p, i) => p - camera[13 + i]);
  const dot = (i) => camera[i] * x + camera[i + 1] * y + camera[i + 2] * z;
  const k = -360 / (dot(9) * Math.tan((camera[0] * Math.PI) / 360));
  assert(k > 0);
  return [Math.floor(640 + dot(1) * k), Math.floor(360 - dot(5) * k)];
}

export function dialPixels(file, scene, record) {
  const rgb = frame(file, 'null');
  assert.equal(rgb.length, 1280 * 720 * 3);
  const city = scene.id.startsWith('dial-city-');
  const [hours, minutes] = record.label.split(':').map(Number);
  const h = city ? 88 : 44,
    r = h * 0.071;
  return [(hours + minutes / 60) / 12, minutes / 60].map((angle, j) => {
    const samples = [];
    // A ray along the hand and one in the clear face on either side.
    for (let step = 0; step < 6; step++) {
      const distance = r * (j ? 0.282 + step * 0.047 : 0.174 + step * 0.036);
      const shades = [0, -0.134, 0.134].map((delta) => {
        const theta = 2 * Math.PI * (angle + delta);
        const [x, y] = pixel(record.state.camera, [
          (city ? 0 : 520) + (city ? 1 : -1) * Math.sin(theta) * distance,
          h * 0.705 + Math.cos(theta) * distance,
          (city ? 0 : 310) + (city ? 1 : -1) * (r + (j ? 0.289 : 0.245)),
        ]);
        assert(x > 0 && x < 1279 && y > 0 && y < 719);
        const i = (1280 * y + x) * 3;
        return [x, y, Math.round((rgb[i] * 3 + rgb[i + 1] * 6 + rgb[i + 2]) / 10)];
      });
      samples.push(shades);
    }
    return samples;
  });
}
export function contrast(ray) {
  const values = ray.map(([a, b, c]) => Math.max(b[2], c[2]) - a[2]);
  return values.reduce((x, y) => x + y, 0) / values.length;
}
