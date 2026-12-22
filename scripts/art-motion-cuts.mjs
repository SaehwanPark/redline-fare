import assert from 'node:assert/strict';
import { stable } from './art-zip-replay.mjs';

const redraw = {
  merge: [239, 330, 546, 570, 707, 728],
  'old-city': [21, 27, 39, 129, 307, 350, 362, 384, 398, 400, 406, 498],
};
const ranges = [408, 298, 370, 391, 391, 391, 391, 296, 367, 296, 367, 281, 367];
const layers = [
  ['surface', 160, 0],
  ['trees', 80, 0.5],
  ['grass', 64, 0],
];
const street = [['street', 80, 0.5]];

export function coverage(cells) {
  assert.equal(cells.length, 13);
  let checks = 0;
  for (const [i, row] of cells.entries()) {
    assert.equal(row.index, i);
    assert.equal(row.end, ranges[i]);
    assert.equal(row.cells.length, 729);
    assert(row.capacity > 0 && row.capacity <= row.instances);
    let min = Infinity;
    for (const [count, distance] of row.cells) {
      assert(Number.isInteger(count) && count >= 0 && count <= row.capacity);
      if (distance === null) assert.equal(count, row.instances);
      else {
        assert(count < row.instances && Number.isFinite(distance) && distance > 0);
        min = Math.min(distance, min);
      }
    }
    assert.equal(row.closest, min);
    checks += row.instances * 729;
  }
  assert.equal(checks, 51976242);
  return checks;
}

function signalChanges(take) {
  const expected = new Map();
  let previous;
  for (const [i, row] of take.signals.entries()) {
    const { list, frame } = row;
    assert.equal(frame, 4 + i * 8);
    assert.equal(new Set(list).size, list.length);
    assert(list.length > 0);
    if (previous) {
      const enter = list.filter((x) => !previous.list.includes(x));
      const leave = previous.list.filter((x) => !list.includes(x));
      if (enter.length + leave.length)
        expected.set(frame, { enter, leave, previous: previous.frame });
    }
    previous = row;
  }
  assert(previous.frame < take.frames && previous.frame + 8 >= take.frames);
  return expected;
}

function delta(value, original, other) {
  for (const digest of [original, other]) {
    assert.equal(digest.length, 32);
    assert(digest.every((n) => Number.isInteger(n) && n >= 0 && n <= 255));
  }
  assert(Number.isInteger(value.peak) && value.peak >= 0 && value.peak <= 255);
  assert(Number.isInteger(value.changed) && value.changed >= 0 && value.changed <= 1280 * 720);
  assert.equal(value.peak === 0, value.changed === 0);
  assert.equal(value.changed === 0, value.first === -1);
  assert.equal(
    value.changed === 0,
    original.every((x, i) => x === other[i]),
  );
}

export function verifyCuts(take, rejected = false) {
  const { id, rows, cuts } = take,
    city = redraw[id];
  const expected = [],
    signals = city ? signalChanges(take) : new Map();
  const step = (row, i, metres, offset) => Math.floor(row.position[i] / metres + offset);
  for (let f = 1; f < rows.length; f++) {
    if (signals.has(f)) expected.push([f, 'signals']);
    for (const [name, size, bias] of city ? street : layers) {
      if ([0, 2].some((i) => step(rows[f - 1], i, size, bias) !== step(rows[f], i, size, bias)))
        expected.push([f, name]);
    }
    if (city?.includes(f)) expected.push([f, 'redraw']);
  }
  assert.deepEqual(
    cuts.map((s) => [s.frame, s.layer]),
    expected,
  );
  const result = { changes: 0, signals: signals.size, pops: 0, street: [], pixels: 0 };
  for (const c of cuts) {
    const { frame, layer, hashes, change, repeat } = c,
      row = rows[frame];
    assert.equal(row.tick, c.tick);
    assert.deepEqual(row.position, c.here);
    assert(Number.isInteger(c.switches) && c.switches >= 0);
    assert.equal(hashes.length, 3);
    delta(change, hashes[0], hashes[1]);
    delta(repeat, hashes[0], hashes[2]);
    assert.equal(repeat.changed, 0, 'Street or terrain not restored');
    if (layer === 'signals') {
      assert.deepEqual(
        { enter: c.enter, leave: c.leave, previous: c.previous },
        signals.get(frame),
      );
      if (change.changed) result.pops++;
    }
    if (layer === 'street') {
      result.street.push([frame, change.changed]);
      assert.equal(c.street.length, 13);
      assert.equal(c.switches, c.street.filter((l) => l.current !== l.previous).length);
      for (const [index, detail] of c.street.entries()) {
        assert.equal(detail.index, index);
        delta(detail.change, hashes[0], detail.sha);
        if (!rejected) assert.equal(detail.change.changed, 0, 'Single-layer pop');
      }
    }
    if (city) {
      if (!rejected || layer === 'redraw')
        assert.equal(change.changed, 0, 'Visible street transition');
    } else assert(stable(change), 'Visible circuit transition');
    result.changes += c.switches;
    result.pixels += change.changed;
  }
  if (city) {
    const count = id === 'merge' ? (rejected ? 12 : 15) : rejected ? 1 : 0;
    assert.equal(signals.size, count);
    assert.equal(result.pops, id === 'merge' && rejected ? 9 : 0);
    if (rejected) assert(result.street.every(([, n]) => n > 800));
  }
  return result;
}
