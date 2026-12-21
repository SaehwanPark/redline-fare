import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [before, after, archive] = process.argv.slice(2);
assert(before && after, 'Specify two art:city --shops capture directories');
const read = (dir, name, suffix) =>
  JSON.parse(readFileSync(join(dir, name + '.' + suffix + '.json'), 'utf8'));
function pixels(spans) {
  const points = new Set();
  for (let i = 0; i < spans.length; i += 2)
    for (let p = spans[i]; p < spans[i + 1]; p++) points.add(p);
  return points;
}
let passed = true;
const rows = [];
for (const backend of ['webgpu', 'webgl2'])
  for (const view of ['broad', 'merge', 'parkway', 'old-city']) {
    const name = view + '-' + backend;
    const a = read(before, name, 'shops'),
      b = read(after, name, 'shops');
    const original = read(before, name, 'trace'),
      candidate = read(after, name, 'trace');
    assert.deepEqual(original.state, candidate.state, name + ' trajectory or camera changed');
    assert.equal(a.width, b.width);
    assert.equal(a.height, b.height);
    const missing = {};
    for (const target of Object.keys(a.coverage)) {
      const old = pixels(a.spans[target]),
        next = pixels(b.spans[target]);
      assert.equal(old.size, a.coverage[target].visible);
      assert.equal(next.size, b.coverage[target].visible);
      missing[target] = [...old].filter((i) => !next.has(i)).length;
    }
    const ok =
      b.label.peak <= 1 &&
      b.profile.peak <= 1 &&
      b.visible.length > 0 &&
      ['street', 'lights', 'guide', 'stop'].every((key) => missing[key] === 0) &&
      ['landmarks', 'cityHall'].every((key) => b.coverage[key].visible >= a.coverage[key].visible);
    console.log(name, a.profile.pairs + '→' + b.profile.pairs, missing, ok ? 'OK' : 'CHECK');
    rows.push({
      name,
      before: original.build,
      after: candidate.build,
      input: original.state.input,
      a,
      b,
      missing,
      ok,
    });
    passed &&= ok;
  }
assert(passed, 'Store repetition or lost guide coverage');
if (archive) writeFileSync(archive, gzipSync(JSON.stringify(rows)));
