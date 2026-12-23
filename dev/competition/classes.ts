import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { levels } from '../../src/shared/circuit/difficulty';
import { legends } from '../../src/shared/circuit/legends';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { courses } from '../../src/shared/circuit/setup';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/31/calibration';
const destination = 'src/data/generated/circuit-classes.json';
const archive = 'docs/data/competition/classes.json.gz';
const source = new Set<string>();
const reports = [];
const rows: Record<string, Record<string, Record<string, number>>> = {};
for (const { id } of courses) {
  const course = (rows[id] = {} as Record<string, Record<string, number>>);
  for (const level of levels) course[level] = {};
  for (const model of [...VEHICLE_PRESET_ORDER, ...legends]) {
    let previous = Infinity;
    for (const level of levels) {
      const values = [];
      for (const seed of [71, 607, 9001]) {
        const r = JSON.parse(
          readFileSync(dir + '/' + [model, id, level, seed].join('-') + '.json', 'utf8'),
        );
        source.add(r.revision);
        assert.deepEqual(
          [r.id, r.model, r.level, r.seed, r.rank, r.contacts],
          [id, model, level, seed, [1], []],
        );
        const [start, finish] = r.lines[0];
        assert(Math.abs(finish - start - r.lapTicks) < 1e-5);
        assert.equal(Math.ceil(finish), r.ticks);
        assert.equal(r.gates[0][0], Math.ceil(start));
        assert.equal(r.gates.at(-1)[0], r.ticks);
        values.push(r.lapTicks / 120);
        reports.push(r);
      }
      const median = values.sort((a, b) => a - b)[1]!;
      assert(median < previous);
      course[level]![model] = median;
      previous = median;
    }
  }
}
assert.equal(source.size, 1);
console.log('Independent laps', reports.length, ...source);
const formatted = JSON.stringify(rows) + '\n';
if (process.argv.includes('--write')) {
  mkdirSync('docs/data/competition', { recursive: true });
  writeFileSync(destination, formatted);
  writeFileSync(archive, gzipSync(JSON.stringify(reports), { level: 9 }));
} else assert.equal(readFileSync(destination, 'utf8'), formatted);
