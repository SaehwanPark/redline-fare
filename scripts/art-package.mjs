import { archiveName } from './archive-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { auditPerformance } from './art-performance.mjs';
import { execFileSync } from 'node:child_process';

const [base, dir] = process.argv.slice(2);
assert(base && dir, 'Pass baseline and candidate directories');
const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const report = load(join(dir, 'comparison.json'));
const gate = load(join(dir, 'gate.json'));
assert(report.length === 20 && gate.length === 20 && gate.every((r) => r.ok));
const build = load(join(dir, 'broad-webgpu.trace.json')).build;
const previous = load(join(base, 'broad-webgpu.trace.json')).build;
const zip = join('artifacts', archiveName(build.version));
assert.equal(sha(zip), build.zip);
assert(readFileSync(zip).length <= 50_000_000);
assert.equal(new Set(report.map((r) => r.name)).size, 20);
assert.deepEqual(report.map((r) => r.name).sort(), gate.map((r) => r.name).sort());
const out = join('docs', 'images', 'art', build.version);
mkdirSync(out, { recursive: true });
const files = {};
for (const r of report) {
  const path = join(dir, r.name);
  const trace = load(path + '.trace.json');
  const source = load(join(base, r.name + '.trace.json'));
  assert.deepEqual(source.build, previous);
  assert.equal(source.state.input, r.input);
  assert.equal(source.state.trajectory, r.trajectory);
  assert.deepEqual(trace.build, build);
  assert.equal(trace.state.input, r.input);
  assert.equal(trace.state.trajectory, r.trajectory);
  files[r.name] = {
    trace,
    result: load(path + '.json').result,
    sight: load(path + '.sight.json'),
    png: sha(path + '.png'),
  };
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    join(base, r.name + '.png'),
    '-i',
    path + '.png',
    '-filter_complex',
    '[0:v]scale=480:270:flags=lanczos[a];[1:v]scale=480:270:flags=lanczos[b];[a][b]hstack',
    '-q:v',
    '2',
    join(out, r.name + '.jpg'),
  ]);
}
const prefix = join('docs', 'metrics', build.version + '-art');
const budget = {};
for (const backend of ['default', 'webgl2']) {
  const path = join(dir, 'budget', backend);
  budget[backend] = { summary: load(path + '.json'), csv: readFileSync(path + '.csv', 'utf8') };
}
const circuits = join(dir, 'circuit-budget.json.gz');
auditPerformance(build, budget, JSON.parse(gunzipSync(readFileSync(circuits))));
const archive = {
  build,
  previous,
  report,
  gate,
  files,
  budget,
  circuitBudgetSha256: sha(circuits),
  contactsSha256: sha(join(dir, 'impacts.json.gz')),
};
writeFileSync(prefix + '.json.gz', gzipSync(JSON.stringify(archive)));
if (base !== dir)
  copyFileSync(circuits, join('docs', 'metrics', build.version + '-circuit-performance.json.gz'));
if (base === dir || ['1.27.1', '1.31.0'].includes(build.version))
  copyFileSync(join(dir, 'impacts.json.gz'), prefix + '-impacts.json.gz');
console.log(out, prefix, build);
