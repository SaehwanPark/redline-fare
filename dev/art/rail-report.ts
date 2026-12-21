import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { clearedJoint, type skimCases } from './rail-contact';

type Skims = Awaited<ReturnType<typeof skimCases>>;
type Exercise = { key: string; status: string; physics: number; ticks: number };
interface Campaign {
  revision: string;
  repeat: boolean;
  record: boolean;
  failed: number;
  unseen: boolean;
  runs: Exercise[];
}
const prefix = 'docs/metrics/1.27.1-rail-';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const unpack = (path: string) => JSON.parse(gunzipSync(readFileSync(path)).toString());
const archive = (key: string, data: unknown) =>
  writeFileSync(prefix + key + '.json.gz', gzipSync(JSON.stringify(data), { level: 9 }));
function study(previous: string, current: string, unseen: boolean) {
  const a: Campaign = read(join(previous, 'results.json')),
    b: Campaign = read(join(current, 'results.json'));
  for (const study of [a, b]) {
    assert(study.repeat && study.record && !study.failed && study.unseen === unseen);
    assert.equal(study.runs.length, 720);
  }
  const runs = a.runs.map((row, i) => {
    const { key } = row;
    assert.equal(row.status, 'pass');
    assert.equal(row.physics, 2);
    assert.deepEqual({ ...row, physics: 3 }, b.runs[i], key);
    const old = readFileSync(join(previous, key + '.f64'));
    assert.equal(old.length, row.ticks * 32);
    assert(old.equals(readFileSync(join(current, key + '.f64'))), key);
    return { key, input: createHash('sha256').update(old).digest('hex'), result: b.runs[i] };
  });
  return { unseen, from: a.revision, to: b.revision, runs };
}
function validate(before: Skims, after: Skims) {
  assert.equal(before.length, 3456);
  assert.equal(after.length, before.length);
  const keys = new Set<string>();
  for (const [i, r] of before.entries()) {
    const scenario = ({
      id,
      index,
      car,
      speed,
      side,
      direction,
      degrees,
      run,
      initial,
      halfWidth,
    }: Skims[number]) => ({
      id,
      index,
      car,
      speed,
      side,
      direction,
      degrees,
      run,
      initial,
      halfWidth,
    });
    const key = JSON.stringify(scenario(r));
    assert(!keys.has(key));
    keys.add(key);
    const next = after[i]!;
    assert.deepEqual(scenario(next), scenario(r));
    // Internal-edge smoothing can change the first solver impulse by one
    // step. Check both contacts against the actual wall and compare starts.
    assert(next.hit && r.hit && Math.abs(r.hit.tick - next.hit.tick) <= 1, key);
    assert(r.firstPatch && r.firstPatch.error <= 0.002);
    assert(clearedJoint(next), key);
  }
  console.log(
    'Changed first impulse tick',
    before.filter((r, i) => r.hit!.tick !== after[i]!.hit!.tick).length,
  );
  for (const rows of [before, after]) {
    for (const id of ['gp', 'north', 'south']) {
      const cases = rows.filter((r) => r.id === id);
      assert.equal(cases.length, 1152);
      console.log(id, {
        stoppedBeforeJoint: cases.filter((r) => !r.cross).length,
        under70Percent: cases.filter((r) => r.minSpeed < r.speed * 0.7).length,
        normal: Math.max(...cases.map((r) => r.alongNormal)),
        minRatio: Math.min(...cases.map((r) => r.minSpeed / r.speed)),
        minMargin: Math.min(...cases.map((r) => r.closest - r.halfWidth)),
        error: Math.max(...cases.map((r) => r.firstPatch!.error)),
        peakNs: Math.max(...cases.map((r) => r.peakImpulse)),
      });
    }
  }
  assert(before.some((r) => !r.cross));
}
const [previous, base, candidate] = process.argv.slice(2);
if (previous && base && candidate) {
  const original: Skims = unpack(join(previous, 'skims.json.gz'));
  const corrected: Skims = unpack(join(candidate, 'skims.json.gz'));
  validate(original, corrected);
  const cases = [
    study(join(base, 'exercises'), join(candidate, 'exercises'), false),
    study(join(previous, 'holdout'), join(candidate, 'holdout'), true),
  ];
  const versions = ['webgpu', 'webgl2'].map((backend) => ({
    backend,
    visits: read(join(candidate, 'versions', backend + '.json')),
  }));
  archive('skims', { original, corrected });
  archive('regression', { cases, versions });
} else {
  const { original, corrected } = unpack(prefix + 'skims.json.gz');
  validate(original, corrected);
  const { cases, versions } = unpack(prefix + 'regression.json.gz');
  assert.equal(cases.length, 2);
  for (const c of cases) {
    assert.equal(c.runs.length, 720);
    for (const { input, result } of c.runs)
      assert(result.physics === 3 && result.status === 'pass' && /^[a-f0-9]{64}$/.test(input));
  }
  assert.equal(versions.length, 2);
  for (const { backend, visits } of versions) {
    assert.equal(visits.length, 4);
    for (const [i, v] of visits.entries()) {
      assert.equal(v.start.backend, backend);
      assert.equal(v.records, Math.min(2, i + 1));
      assert.equal(v.version, i % 2 ? '1.27.1' : '1.27.0');
    }
  }
  console.log('3456 skims, 1440 manoeuvres and 8 store visits checked');
}
