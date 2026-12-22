// Isolate the two streamed lists from the quay that lies behind them.
// These are independent captures, never substitutes for a failed cut.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { file, sha } from './art-camera-views.mjs';
import { packed } from './art-water-strikes.mjs';
import { checkHold, rgba } from './art-motion-hold.mjs';
import { verifyCuts } from './art-motion-cuts.mjs';

const images = 'docs/images/art/1.39.0/probes';
const info = {
  street: { frame: 254, pixel: 303 * 1280 + 926 },
  signal: { frame: 308, pixel: 301 * 1280 + 590 },
};
export const viewPath = (layer, api, label) =>
  join(images, layer + '-' + api + '-' + label + '.png');

export function freeze(root, api, layer) {
  const { frame } = info[layer];
  const get = (folder) => packed(join(root(folder), layer + '.json.gz'));
  const sample = get(layer);
  const control = get('wall');
  mkdirSync(images, { recursive: true });
  for (const [key, label] of [
    ['full', 'all'],
    ['bare', 'bare'],
    ['restored', 'restored'],
  ]) {
    const suffix = label + '-' + frame + '.png';
    const source = join(root(layer), suffix);
    assert.equal(file(source), sample[key].png);
    assert.equal(file(root('wall'), suffix), control[key].png);
    if (label !== 'restored') copyFileSync(source, viewPath(layer, api, label));
  }
  copyFileSync(join(root('wall'), 'without-wall-' + frame + '.png'), viewPath(layer, api, 'wall'));
  return { sample, control };
}

export function occlusion({ sample, control }, api, layer, view) {
  const { frame, pixel } = info[layer];
  const path = (label) => viewPath(layer, api, label);
  const observations = [];
  for (const run of [sample, control]) {
    const { flags, mask, full, bare, restored } = run;
    assert.equal(run.frame, frame);
    assert.equal(flags.length, 17);
    assert.deepEqual(flags.slice(13, 16), [true, true, true]);
    assert.deepEqual(
      mask,
      flags.map((on, i) => on && (layer === 'street' ? i >= 13 : i < 13 || i > 15)),
    );
    assert.notEqual(full.png, bare.png);
    assert.equal(full.png, restored.png);
    assert.equal(sample.bare.png, bare.png);
    assert.equal(sample.full.png, full.png);
    assert.deepEqual(full.camera, bare.camera);
    assert.deepEqual(full.camera, restored.camera);
    assert.deepEqual(full.camera, control.full.camera);
    observations.push({
      full: checkHold(full, view, 120, path('all')),
      bare: checkHold(bare, view, run === control ? 600 : 120, path('bare')),
      restored: checkHold(restored, view, 120, path('all')),
    });
  }
  assert.deepEqual(sample.flags, control.flags);
  const { wall } = control;
  assert.equal(wall.instances, 4962);
  assert.deepEqual(wall.sample.camera, sample.full.camera);
  const result = checkHold(wall.sample, view, 120, path('wall'));
  const colour = (label, shot) => rgba(path(label), shot.png).readUInt32LE(4 * pixel);
  const regular = colour('all', sample.full);
  const hidden = colour('bare', sample.bare);
  const removed = colour('wall', wall.sample);
  assert.equal(regular, hidden, 'Point changed with the tested layer hidden');
  assert.notEqual(hidden, removed, 'Point did not change when removing the perimeter');
  return { pixel, regular, hidden, removed, observations, wall: result };
}

// The first draw was different, then all 15 comparisons, including the
// restored frame, were byte-identical to both complete passing replays.
export function explainStreet(original, repeat, sample, path) {
  assert.throws(() => verifyCuts(original), /Street or terrain not restored/);
  const { frame, pixel } = info.street;
  const pick = (take) => take.cuts.find((r) => r.layer === 'street' && r.frame === frame);
  const cut = pick(original);
  const after = pick(repeat);
  const delta = { changed: 1, peak: 1, first: pixel };
  assert.equal(cut.street.length, 13);
  const raw = rgba(path, sample.full.png);
  assert.equal(raw.readUInt32LE(pixel * 4), 0xff25272e);
  const normal = sample.full.data[0].hash;
  assert.deepEqual(cut.hashes.slice(1), [normal, normal]);
  assert.deepEqual(after.hashes, [normal, normal, normal]);
  assert.deepEqual(cut.repeat, delta);
  assert.deepEqual(cut.change, delta);
  for (const [index, row] of cut.street.entries()) {
    assert.deepEqual(row, { ...after.street[index], sha: normal, change: delta });
  }
  raw.writeUInt32LE(0xff25282e, pixel * 4);
  assert.deepEqual(cut.hashes[0], Array.from(Buffer.from(sha(raw), 'hex')));
  return { pixel, original: 40, repeated: 39 };
}
