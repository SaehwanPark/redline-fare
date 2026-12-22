// Keep the coordinates and both RGB triples for sparse differences. A scene
// outside the existing replay tolerance still fails, including on re-read.
import assert from 'node:assert/strict';
import { frame } from './art-sheets.mjs';
import { stable } from './art-zip-replay.mjs';

export function differences(first, other) {
  const a = frame(first, 'null'),
    b = frame(other, 'null');
  return pixelChanges(a, b);
}

export function pixelChanges(a, b, limit = Infinity) {
  assert.equal(a.length, 1280 * 720 * 3);
  assert.equal(b.length, a.length);
  const rows = [];
  for (let i = 0; i < a.length; i += 3) {
    if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) continue;
    assert(rows.length < limit, 'Too many changed pixels');
    rows.push([i / 3, ...a.subarray(i, i + 3), ...b.subarray(i, i + 3)]);
  }
  return rows;
}

export function verifyOutside(changes, contains = () => false) {
  let peak = 0,
    last = -1;
  for (const row of changes) {
    const [i, r, g, b, s, t, u] = row;
    assert.equal(row.length, 7);
    assert(Number.isInteger(i) && i > last && i < 1280 * 720 && !contains(row));
    assert(row.slice(1).every((c) => Number.isInteger(c) && c >= 0 && c <= 255));
    assert(r !== s || g !== t || b !== u);
    last = i;
    peak = Math.max(peak, Math.abs(r - s), Math.abs(g - t), Math.abs(b - u));
  }
  assert(stable({ changed: changes.length, peak }));
}
