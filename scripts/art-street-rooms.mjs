// A street lamp can cover an otherwise visible window. Measure its effect
// independently from the room IDs. The reference browser process is
// separate from the two runs tested against these colours.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { sha } from './art-camera-views.mjs';
import { differences, pixelChanges, verifyOutside } from './art-pixel-changes.mjs';
import { captureRooms, marks, roomFrame } from './art-room-pixels.mjs';
import { frame } from './art-sheets.mjs';
import { decode, measure, revealed } from './art-skyline-mask.mjs';
import { isolate, matchControl } from './art-street-controls.mjs';

const keys = ['upper', 'lower'];

export function captureStreetRooms(dir, reference) {
  const source = join(dir, 'street-control');
  const basis = captureRooms(source);
  const clean = isolate(dir, (root) => captureRooms(root, undefined, true));
  for (const [j, { id, rows }] of basis.views.entries()) {
    for (const [i, row] of rows.entries()) {
      row.edits = {};
      row.under = {};
      for (const k of keys) {
        const value = frame(roomFrame(source, id, marks[i], k), 'null');
        row.edits[k] = {
          rgb: sha(value),
          changes: pixelChanges(reference[i][j][k], value, 4096),
        };
        const pair = [join(dir, 'streets-before'), dir].map((d) =>
          roomFrame(d, id, marks[i], k, true),
        );
        row.under[k] = differences(...pair);
      }
    }
  }
  return { basis, clean };
}

function apply(reference, { rgb, changes }) {
  const bytes = Buffer.from(reference);
  assert(changes.length > 0 && changes.length <= 4096);
  for (const [i, , , , r, g, b] of changes) bytes.set([r, g, b], 3 * i);
  assert.equal(sha(bytes), rgb);
  assert.deepEqual(pixelChanges(reference, bytes), changes);
  return bytes;
}

export function streetRoomReference({ basis, clean }, prior, reference) {
  matchControl(clean, basis, 'rooms');
  const adjusted = [];
  for (const [i, sample] of reference.entries()) {
    const pair = sample.map((image, j) => {
      const row = basis.views[j].rows[i];
      const a = clean.before.views[j].rows[i],
        b = clean.after.views[j].rows[i];
      assert.deepEqual(a.differences.tie, b.differences.tie);
      const { data } = decode(a.differences.tie, 64);
      for (const k of keys) {
        const diff = row.under[k];
        verifyOutside(diff, ([p]) => (data[p >> 3] & (1 << (p & 7))) !== 0);
        assert.equal(a.images[k] === b.images[k], diff.length === 0);
      }
      assert.deepEqual(row.under.upper, row.under.lower);
      assert.equal(row.images.upper, row.images.wallsOnly);
      assert.equal(row.images.upper, row.images.again);
      const upper = apply(image.upper, row.edits.upper);
      const lower = apply(image.lower, row.edits.lower);
      const tie = measure(upper, lower, 64);
      assert.deepEqual(tie, row.differences.tie);
      revealed(prior.views[j].rows[i].differences.tie, tie, a.differences.tie, 64);
      return { upper, lower };
    });
    assert.deepEqual(measure(pair[0].upper, pair[1].upper, 64), basis.cross[i].upper);
    assert.deepEqual(clean.before.cross[i].upper.mask, clean.after.cross[i].upper.mask);
    adjusted.push(pair);
  }
  return adjusted;
}
