// Check that the renderer samples are reproducible from wheel loads, the
// recorded lateral positions, and the original, unmodified input streams.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { join } from 'node:path';
import { packed, save } from './art-water-strikes.mjs';
import { read, file, sha } from './art-camera-views.mjs';

const name = 'docs/metrics/1.35.0-track-wear.json.gz';
const ids = ['gp', 'north', 'south'];
const [maps, tapes] = process.argv.slice(2);
const original = packed('docs/metrics/1.25.0-control-laps.json.gz').after;
const stick = packed('docs/metrics/1.27.1-art-laps.json.gz').campaign;
const raster = read('src/renderer/tyre-lines.json');
const runs = original.filter((r) => r.mode === 'Sport' && !r.tuned && r.seed === 71);
assert.equal(runs.length, 72);
assert.equal(Boolean(maps), Boolean(tapes));

function collect() {
  const compressed = read(maps, 'lines.json');
  return ids.map((id, i) => {
    const { profile, ...meta } = packed(join(maps, id + '-lines.json.gz'));
    const { encoded, ...saved } = compressed[i];
    assert.deepEqual(meta, saved);
    const inputs = meta.laps.map(({ car, device }) =>
      file(tapes, 'v3-after-' + device, id, car + '-Sport-0.f64'),
    );
    return { ...meta, encoded, inputs, profile };
  });
}
function verify(records) {
  assert.deepEqual(
    records.map((r) => r.id),
    ids,
  );
  const keys = new Set();
  let ticks = 0,
    contacts = 0,
    stations = 0;
  const scales = [100, 200, 100, 1000, 255];
  const error = scales.map(() => 0);
  for (const r of records) {
    const road = join('public/circuits', r.id + '.json');
    const pack = read(road);
    const samples = Buffer.from(raster[r.id].data, 'base64');
    assert.equal(r.pack, file(road));
    assert.equal(r.version, pack.version);
    assert.equal(r.version, raster[r.id].version);
    assert.equal(r.physics, 3);
    assert.equal(r.seed, 71);
    assert.equal(r.mode, 'Sport');
    assert.equal(r.laps.length, 24);
    assert.equal(r.inputs.length, r.laps.length);
    assert.equal(r.profile.length, pack.points.length - 1);
    assert.equal(r.encoded, sha(samples));
    assert.equal(samples.length, 6 * r.profile.length);
    for (const [i, lap] of r.laps.entries()) {
      const ref = runs.find(
        (run) => run.id === r.id && run.car === lap.car && run.device === lap.device,
      );
      assert(ref && ref.valid === 1 && ref.physics === 2 && ref.status === 'pass');
      assert.equal(lap.ticks, ref.ticks);
      assert.equal(lap.time, ref.best);
      assert.equal(lap.input, r.inputs[i]);
      if (lap.device === 'analog') {
        const item = stick.find(
          ({ r: c }) => c.id === r.id && c.car === lap.car && !c.tuned && c.mode === 'Sport',
        );
        assert.equal(item.r.physics, r.physics);
        assert.equal(lap.input, item.hash);
        assert.equal(lap.time, item.r.best);
      }
      assert(lap.samples > lap.ticks * 3 && lap.samples <= lap.ticks * 4);
      ticks += lap.ticks;
      contacts += lap.samples;
      keys.add(ref.key);
    }
    stations += r.profile.length;
    for (const [i, row] of r.profile.entries()) {
      assert.equal(row.length, 5);
      for (const [k, value] of row.entries()) {
        const stored = k === 0 ? samples.readInt16LE(6 * i) : samples[6 * i + 1 + k];
        assert.equal(stored, Math.round(value * scales[k]) || 0);
        error[k] = Math.max(error[k], Math.abs(value - stored / scales[k]));
      }
      assert(row[1] > 0 && row[2] >= 0 && row[3] >= 0 && row[4] >= 0 && row[4] <= 1);
      const p = pack.points[i];
      assert(row[0] >= -p[4] && row[0] <= p[5]);
    }
    for (const [i, span] of r.extremes.entries()) {
      const x = r.profile.map((row) => row[i]).sort((a, b) => a - b);
      assert.deepEqual([x[0], x[Math.floor(x.length / 2)], x.at(-1)], span);
    }
  }
  assert.equal(keys.size, 72);
  console.log(
    keys.size,
    'laps',
    ticks,
    'ticks',
    contacts,
    'wheel samples',
    stations,
    'stations',
    error,
  );
}
const results = maps ? collect() : packed(name);
verify(results);
if (maps) save(name, results);
