import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { backends, file, read } from './art-camera-views.mjs';
import { frame, contactSheet } from './art-sheets.mjs';
import { measure, decode } from './art-skyline-mask.mjs';

export const tests = [
  [20261219, 32, [1260, 1342]],
  [20261221, 22, [260, 310, 348]],
  [20261397, 1, [800, 980, 1060, 1080]],
];

// Only the chosen car and its lamps are removed. Compare the actual
// screenshot with the restored RGB in its silhouette to detect HUD cover.
function masks(prefix, layer) {
  const source = prefix + '-' + layer.mode;
  const rgb = (mode) => {
    const path = source + '-' + mode + '.png';
    assert.equal(file(path), layer.images[mode]);
    return frame(path, 'null');
  };
  const full = rgb('full'),
    hidden = rgb('hidden'),
    unlit = rgb('unlit');
  const body = measure(full, hidden),
    lamps = measure(full, unlit),
    again = measure(full, rgb('again'));
  let overlay;
  if (layer.mode === 'live') {
    const hud = frame(prefix + '-hud.png', 'null');
    const mask = decode(body).data;
    // The bottom 23% of .hud-layer carries a #030d1e70 fade.
    // Account for alpha blending before testing for any additional HUD panel.
    const expected = Uint8Array.from(full),
      tint = [3, 13, 30];
    for (let i = 0; i < 1280 * 720; i++) {
      const p = i * 3;
      if (mask[i >> 3] & (1 << (i % 8))) {
        const alpha = (112 / 255) * Math.max(0, 1 - (719.5 - Math.floor(i / 1280)) / (720 * 0.23));
        for (let c = 0; c < 3; c++)
          expected[p + c] = Math.round(full[p + c] * (1 - alpha) + tint[c] * alpha);
      } else {
        hud[p] = full[p];
        hud[p + 1] = full[p + 1];
        hud[p + 2] = full[p + 2];
      }
    }
    overlay = measure(expected, hud);
  }
  return { body, lamps, again, overlay };
}

export function captureRamp(dir) {
  const manifest = read(dir, 'candidate.json');
  assert.equal(file(dir, 'sample.zip'), manifest.zip);
  const views = tests.flatMap(([seed]) =>
    backends.map((api) => {
      const name = join(dir, 'ramp', seed + '-' + api);
      const view = read(name + '.json');
      for (const row of view.rows) {
        const prefix = name + '-' + row.tick;
        assert.equal(row.hud, file(prefix + '-hud.png'));
        for (const v of row.layers) v.masks = masks(prefix, v);
      }
      console.log(manifest.version, seed, api);
      return view;
    }),
  );
  return { manifest, views };
}

export function rampGallery(out, dirs) {
  mkdirSync(out, { recursive: true });
  const sums = {};
  function sheet(name, paths, cols, width, height, filter) {
    contactSheet(out, name, paths, cols, width, height, filter);
    sums[name] = file(out, name);
  }
  for (const api of backends) {
    const path = (dir, seed, tick, layer = 'hud') =>
      join(dir, 'ramp', seed + '-' + api + '-' + tick + '-' + layer + '.png');
    const close = [
      [20261219, 1342],
      [20261221, 348],
      [20261397, 1080],
    ];
    const pairs = close.flatMap(([seed, tick]) =>
      dirs.slice(1).map((dir) => path(dir, seed, tick)),
    );
    sheet('ramp-' + api + '.jpg', pairs, 2, 640, 360, 'scale=640:360:flags=area');
    const fixed = close.flatMap(([seed, tick]) =>
      dirs.map((dir, j) => path(dir, seed, tick, j ? 'fixed-full' : 'live-full')),
    );
    sheet('ramp-fixed-' + api + '.jpg', fixed, 3, 448, 252, 'scale=448:252:flags=area');
    const detail = [1060, 1080].flatMap((tick) =>
      dirs.slice(1).map((dir) => path(dir, 20261397, tick)),
    );
    sheet('ramp-brakes-' + api + '.jpg', detail, 2, 480, 268, 'crop=480:268:502:390');
  }
  return sums;
}
