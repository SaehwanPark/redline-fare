import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { backends, file, read } from './art-camera-views.mjs';
import { differences } from './art-pixel-changes.mjs';
import { measure } from './art-skyline-mask.mjs';
import { contactSheet, frame } from './art-sheets.mjs';

export const marks = [30, 60, 90, 120, 150, 180, 203];
const path = (dir, id, mark, name) => join(dir, 'rooms', id + '-' + mark + '-' + name + '.png');

export function captureRooms(dir, reference) {
  const manifest = read(dir, 'candidate.json');
  assert.equal(file(dir, 'sample.zip'), manifest.zip);
  const views = backends.map((api) => {
    const id = 'old-city-' + api;
    const view = read(dir, 'rooms', id + '.json');
    assert.equal(view.id, id);
    const trace = read(dir, id + '.trace.json');
    assert.deepEqual(view.build, trace.build);
    assert.equal(view.input, trace.state.input);
    assert.equal(view.chrome, trace.state.chrome);
    assert.equal(trace.state.scenario.seed, 20261219);
    const last = view.rows.at(-1);
    assert.equal(last.tick, trace.state.vehicle.tick);
    assert.deepEqual(last.pos, trace.state.vehicle.position);
    assert.equal(last.speed, trace.state.vehicle.speedKmh);
    return view;
  });
  const cross = [];
  for (const [i, mark] of marks.entries()) {
    const both = views.map(({ id, rows }) => {
      const row = rows[i];
      const get = (key) => {
        const src = path(dir, id, mark, key);
        assert.equal(row.images[key], file(src));
        return frame(src, 'null');
      };
      const actual = get('full'),
        upper = get('upper'),
        walls = get('wallsOnly');
      if (reference) {
        // Compare both ways of numbering the rooms against the same archived ZIP.
        const { root, control } = reference;
        const ids = control.views.find((v) => v.id === id).rows[i].images;
        const changes = (key) => {
          const prev = path(root, id, mark, key);
          assert.equal(file(prev), ids[key]);
          const next = path(dir, id, mark, key);
          return ids[key] === row.images[key] ? [] : differences(prev, next);
        };
        row.control = { upper: changes('upper'), lower: changes('lower') };
      }
      row.differences = {
        repeat: measure(actual, get('again'), 1),
        tie: measure(upper, get('lower'), 64),
        windows: measure(actual, walls, 8),
        car: measure(walls, upper, 8),
      };
      return { actual, upper };
    });
    cross.push({
      actual: measure(both[0].actual, both[1].actual, 64),
      upper: measure(both[0].upper, both[1].upper, 64),
    });
  }
  return { manifest, views, cross };
}

// Two rows from the full-size buffers. Left column is the default renderer.
export function roomSheet(dirs, output) {
  mkdirSync(output, { recursive: true });
  const name = 'windows.jpg';
  const buffers = dirs.flatMap((d) =>
    backends.map((api) => path(d, 'old-city-' + api, 203, 'full')),
  );
  contactSheet(
    output,
    name,
    buffers,
    2,
    544,
    340,
    'crop=320:200:300:120,scale=544:340:flags=lanczos',
  );
  return file(output, name);
}
