import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseTrack } from '../../src/shared/circuit/track';
import { courses } from '../../src/shared/circuit/setup';
import { sports } from '../../src/shared/fleet';

interface Run {
  id: string;
  car: string;
  key: string;
  ticks: number;
  gates: number[];
  times: number[];
  brake: number;
  low: number;
  exit: number;
  brakeTick: number;
  lowTick: number;
  exitTick: number;
}

const dir = process.argv[2] ?? 'docs/data/drive/57a';
const runs: Run[] = JSON.parse(gunzipSync(readFileSync(dir + '/solo.json.gz')).toString());
const browser: { stem: string; key: string; time: number; ticks: number; car: string }[] =
  JSON.parse(readFileSync(dir + '/laps.json', 'utf8'));
assert.equal(runs.length, 15);
assert.equal(browser.length, runs.length);
assert.equal(new Set(runs.map((r) => r.key)).size, runs.length);
let gates = 0,
  ticks = 0,
  laps = 0;
for (const { id } of courses) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  for (const car of sports) {
    const row = runs.find((r) => r.id === id && r.car === car);
    assert(row);
    const n = id === 'gp' ? 5 : 1;
    assert.equal(row.times.length, n);
    assert(row.gates.every((t, i) => Number.isInteger(t) && t > (row.gates[i - 1] ?? 0)));
    assert.equal(row.gates.length, n * track.gates.length + 1);
    assert.equal(row.gates.at(-1), row.ticks);
    if (n > 1) {
      assert(row.brake > 120 && row.low < row.brake - 30 && row.exit >= row.low + 30);
      assert(
        row.brakeTick < row.lowTick &&
          row.lowTick < row.exitTick &&
          row.exitTick < row.gates[track.gates.length]!,
      );
    }
    const first = browser.find((b) => b.stem === id + '-' + car);
    assert(first && first.car === car && first.key === row.key);
    assert.equal(first.ticks, row.gates[track.gates.length]);
    assert.equal(first.time, row.times[0]);
    ticks += row.ticks;
    gates += row.gates.length;
    laps += n;
  }
}
console.log({ ticks, gates, laps, restored: browser.length });
