// Run the archived physics in isolation, using today's probes to cover
// the full 72 input combinations in addition to the 24 published traces.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { argv, cwd, env, execPath } from 'node:process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { file, sha } from './art-camera-views.mjs';
import { courses, roads, inputs, site } from './legends-proof.mjs';

assert(argv[2]);
const root = resolve(argv[2]);
site(root);
const revision = '298b6f05abce9515a2ca8025327fde7881c6d733';
const base = mkdtempSync(join(root, 'reference-'));
const archive = execFileSync(
  'git',
  [
    'archive',
    revision,
    'src',
    'public/circuits',
    'package.json',
    'tsconfig.json',
    'dev/circuit/driver.ts',
    'dev/circuit/devices.ts',
    'dev/headless/scenarios.ts',
  ],
  { maxBuffer: 16 * 1024 * 1024 },
);
execFileSync('tar', ['-xf', '-', '-C', base], { input: archive });
const reader = 'dev/circuit/production-record.ts',
  legacy = 'dev/legends/legacy.ts';
mkdirSync(join(base, 'dev/legends'));
for (const path of [reader, legacy]) copyFileSync(path, join(base, path));
const out = join(root, 'v3');
const tape = join(base, 'inputs');
const { recordInputs } = await import(pathToFileURL(join(base, reader)).href);
const rows = [];
for (const id of courses) {
  const track = 'public/circuits/' + id + '.json';
  // The reader opens course files relative to the current directory.
  assert.equal(file(base, track), file(track));
  assert.equal(file(base, track), file(root, 'site/circuits', id + '.json'));
  const run = (folder, mode, fixtures) =>
    execFileSync(execPath, ['--import', 'tsx', legacy, id, tape, mode], {
      cwd: folder,
      stdio: 'inherit',
      env: { ...env, REDLINE_LEGACY_FIXTURES: fixtures },
    });
  run(base, 'capture');
  assert.equal(file(tape, id + '.json'), file('docs/data/legends/legacy', id + '.json'));
  run(base, 'compare', out);
  run(cwd(), 'compare');
  for (const car of roads) {
    for (const input of inputs) {
      const device = input === 'analog' ? 'pad' : input;
      const t = await recordInputs(id, 0, device, 3, car);
      assert.equal(t.car, car);
      assert.equal(t.laps.length, 1);
      rows.push({
        id,
        car,
        device,
        key: t.key,
        ticks: t.ticks,
        poses: t.poses,
        input: sha(Float64Array.from(t.axes)),
        lap: sha(JSON.stringify(t.expected)),
        ghost: sha(t.ghost),
        best: t.expected.time,
      });
    }
  }
}
assert.equal(rows.length, 72);
writeFileSync(join(out, 'roads.json'), JSON.stringify({ revision, rows }, null, 2) + '\n');
console.log(
  revision,
  base,
  rows.length,
  rows.reduce((n, r) => n + r.ticks, 0),
);
