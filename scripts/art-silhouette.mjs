import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [before, after] = process.argv.slice(2);
assert(before && after, 'Pass two capture roots with --mesh samples in their mesh directories');
const read = (dir, name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
const count = (mask) => {
  let n = 0;
  for (let i = 0; i < 15; i++) n += (mask >> i) & 1;
  return n;
};
function samples(root, key) {
  const dir = join(root, 'mesh');
  const traced = read(dir, key + '.trace');
  const original = read(root, key + '.trace');
  assert.deepEqual(traced.state, original.state);
  assert.equal(traced.build.zip, original.build.zip);
  const series = read(dir, key + '.sight');
  const plain = read(root, key + '.sight');
  assert(plain.length > 0 && plain.length === series.length);
  const frames = series.map(({ targets, ...sample }, i) => {
    const { targets: control, ...frame } = plain[i];
    assert.deepEqual(sample, frame);
    assert.equal(targets.length, control.length);
    return {
      tick: sample.tick,
      probes: targets.map(({ blocked, offscreen, ...t }, j) => {
        const base = control[j];
        assert.deepEqual(t, base);
        for (const mask of [blocked, offscreen])
          assert(Number.isInteger(mask) && mask >= 0 && mask < 32768);
        assert.equal(blocked & offscreen, 0);
        assert.equal(count(offscreen), t.outside);
        return [blocked, offscreen];
      }),
    };
  });
  return { build: traced.build, frames };
}
const report = read(join(after, 'mesh'), 'comparison');
assert.equal(new Set(report.map((r) => r.name)).size, 20);
const rows = [];
for (const { name } of report) {
  const a = samples(before, name),
    b = samples(after, name);
  let rays = 0,
    hidden = 0,
    gained = 0,
    lost = 0;
  const regressions = [];
  assert.equal(a.frames.length, b.frames.length);
  for (const [i, f] of b.frames.entries()) {
    const base = a.frames[i];
    assert.equal(base.tick, f.tick);
    assert.equal(base.probes.length, f.probes.length);
    for (const [j, [blocked, offscreen]] of f.probes.entries()) {
      const [old, outside] = base.probes[j];
      const prev = old | outside,
        next = blocked | offscreen;
      rays += 15 - count(offscreen);
      hidden += count(blocked);
      gained += count(prev & ~next);
      lost += count(next & ~prev);
      if (next & ~prev) regressions.push([f.tick, j, next & ~prev]);
    }
  }
  console.log(name, rays, hidden, gained, lost);
  assert(rays > 0);
  rows.push({ name, rays, hidden, gained, lost, regressions, a, b });
}
const version = rows[0].b.build.version;
writeFileSync(join(after, 'silhouette.json.gz'), gzipSync(JSON.stringify(rows)));
const failed = rows.filter((r) => r.lost);
assert.equal(failed.length, 0, 'New obstruction in ' + failed.map((r) => r.name).join(' '));
writeFileSync('docs/metrics/' + version + '-silhouette.json.gz', gzipSync(JSON.stringify(rows)));
