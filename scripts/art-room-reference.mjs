// Preserve the exact 1.37.0 reference colours. A fresh launch can differ by
// one level on a handful of background pixels, even with the same ZIP.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { file } from './art-camera-views.mjs';
import { frame } from './art-sheets.mjs';
import { measure } from './art-skyline-mask.mjs';

const archive = 'docs/metrics/1.38.0-room-controls.rgb.gz';
const size = 1280 * 720 * 3;
const digest = (raw) => createHash('sha256').update(raw).digest('hex');
const expected = '914812a41fbd0fef53767fb938cfd5e1a2420b62fc30d6cef5e3a48670918bec';

// Each pose holds upper/lower WebGPU, then upper/lower WebGL2.
// Store the first RGB image as horizontal differences. For the others
// store only the difference to the same backend or the same control.
function convert(raw, restore) {
  for (let i = 0; i < raw.length; i += size * 4) {
    for (let t = 0; t < size; t++) {
      const p = i + (restore ? t : size - t - 1);
      if (restore) {
        if (t >= 3) raw[p] += raw[p - 3];
        raw[p + size] += raw[p];
        raw[p + size * 2] += raw[p];
        raw[p + size * 3] += raw[p + size * 2];
      } else {
        raw[p + size * 3] -= raw[p + size * 2];
        raw[p + size * 2] -= raw[p];
        raw[p + size] -= raw[p];
        if (p - i >= 3) raw[p] -= raw[p - 3];
      }
    }
  }
  return raw;
}

export function roomReference(source, root) {
  const length = source.cross.length * 4 * size;
  if (root) {
    const images = [];
    for (const i of source.cross.keys()) {
      for (const { id, rows } of source.views) {
        const { tick, images: ids } = rows[i];
        for (const key of ['upper', 'lower']) {
          const src = join(root, 'rooms', id + '-' + (tick - 4) / 2 + '-' + key + '.png');
          assert.equal(file(src), ids[key]);
          const rgb = frame(src, 'null');
          assert.equal(rgb.length, size);
          images.push(rgb);
        }
      }
    }
    const raw = Buffer.concat(images);
    assert.equal(digest(raw), expected);
    writeFileSync(archive, gzipSync(convert(raw, false)));
  }
  const bytes = gunzipSync(readFileSync(archive), { maxOutputLength: length });
  assert.equal(bytes.length, length);
  const raw = convert(bytes, true);
  assert.equal(digest(raw), expected);
  return source.cross.map((pair, i) => {
    const refs = source.views.map(({ rows }, j) => {
      const n = (i * 4 + 2 * j) * size;
      const upper = raw.subarray(n, n + size),
        lower = raw.subarray(n + size, n + 2 * size);
      assert.deepEqual(measure(upper, lower, 64), rows[i].differences.tie);
      return { upper, lower };
    });
    assert.deepEqual(measure(refs[0].upper, refs[1].upper, 64), pair.upper);
    return refs;
  });
}
