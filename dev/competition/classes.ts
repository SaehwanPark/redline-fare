import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { levels } from '../../src/shared/circuit/difficulty';
import { fleet } from '../../src/shared/fleet';
import { courses } from '../../src/shared/circuit/setup';

import type { runRace } from './race-run';

type Calibration = Awaited<ReturnType<typeof runRace>>['report'] & {
  revision: string;
  model: string;
  level: string;
  lapTicks: number;
};
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/31/calibration';
const destination = 'src/data/generated/circuit-classes.json';
const archive = 'docs/data/drive/57c/classes.json.gz';
const stored: Calibration[] | null = process.argv.includes('--archive')
  ? JSON.parse(gunzipSync(readFileSync(archive)).toString())
  : null;
if (stored) assert.equal(stored.length, courses.length * fleet.length * levels.length * 3);
const source = new Set<string>();
const reports: Calibration[] = [];
const rows: Record<string, Record<string, Record<string, number>>> = {};
for (const { id } of courses) {
  const course = (rows[id] = {} as Record<string, Record<string, number>>);
  for (const level of levels) course[level] = {};
  for (const model of fleet) {
    let previous = Infinity;
    for (const level of levels) {
      const values = [];
      for (const seed of [71, 607, 9001]) {
        const r: Calibration = stored
          ? stored[reports.length]!
          : JSON.parse(
              readFileSync(dir + '/' + [model, id, level, seed].join('-') + '.json', 'utf8'),
            );
        source.add(r.revision);
        assert.deepEqual(
          [r.id, r.model, r.level, r.seed, r.rank, r.contacts],
          [id, model, level, seed, [1], []],
        );
        const [start, finish] = r.lines[0]!;
        assert(start !== undefined && finish !== undefined);
        assert(Math.abs(finish - start - r.lapTicks) < 1e-5);
        assert.equal(Math.ceil(finish), r.ticks);
        assert.equal(r.gates[0]![0], Math.ceil(start));
        assert.equal(r.gates.at(-1)![0], r.ticks);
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
  assert(!stored);
  mkdirSync('docs/data/drive/57c', { recursive: true });
  writeFileSync(destination, formatted);
  writeFileSync(archive, gzipSync(JSON.stringify(reports), { level: 9 }));
} else assert.equal(readFileSync(destination, 'utf8'), formatted);
