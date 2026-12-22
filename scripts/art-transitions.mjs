import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const turns = ['arena', 'hairpin', 'fast', 'bank', 'crest'];
const signals = ['sign', 'exit', 'ghost'];
const peaks = ['gp-peak', 'north-peak', 'south-peak'];
const png = (dir, k) => join(dir, k + '.png');
const load = (dir, k) => JSON.parse(readFileSync(join(dir, k + '.json'), 'utf8'));
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
function transitions(root, gpu, build, passages, masks) {
  const d = join(root, 'transitions');
  for (const id of [...turns, ...peaks, ...signals]) {
    const suffix = signals.includes(id)
      ? ['']
      : peaks.includes(id)
        ? ['-tree-in', '-tree-out']
        : ['-tree-in', '-tree-out', '-ground-in', '-ground-out'];
    for (const name of suffix) {
      const k = id + name + '-' + gpu;
      const data = load(d, k);
      assert.equal(data.revision, build.revision);
      assert.equal(data.rows.length, 7);
      for (const [i, r] of data.rows.entries()) {
        assert.equal(r.image, sha(png(d, k + '-' + i)));
        if (r.control) {
          assert.equal(r.control.before, sha(png(d, k + '-previous')));
          assert.equal(r.control.repeat, sha(png(d, k + '-repeat')));
        }
      }
      if (name) passages[k] = data;
      else masks[k] = data;
    }
  }
}

function actual(dir) {
  const { build } = load(dir, 'S1-webgpu.trace');
  assert(!build.cameraRevision);
  const passages = {},
    masks = {};
  for (const gpu of ['webgpu', 'webgl2'])
    transitions(join(dir, 'live'), gpu, build, passages, masks);
  return { build, passages, masks };
}

function movement(a, b, forest) {
  assert.equal(Object.keys(a.passages).length, 52);
  assert.equal(Object.keys(b.passages).length, 52);
  assert.equal(Object.keys(a.masks).length, 6);
  assert.equal(Object.keys(b.masks).length, 6);
  for (const [k, data] of Object.entries(b.passages)) {
    const prior = a.passages[k];
    assert.equal(prior.rows.length, 7);
    assert.equal(data.rows.length, 7);
    assert.equal(prior.revision, a.build.revision);
    assert.equal(data.revision, b.build.revision);
    assert.deepEqual(data.start, prior.start);
    let crossed = 0;
    for (const [i, r] of data.rows.entries()) {
      assert.match(r.image, /^[a-f0-9]{64}$/);
      assert.equal(r.state.tick, i + 1);
      assert.deepEqual(r.state, prior.rows[i].state, k);
      assert(!r.state.collisions && r.calls > 0 && r.calls <= 100);
      if (r.control) {
        crossed++;
        assert(r.state.from !== r.state.to);
        const peak = peaks.find((id) => k.startsWith(id + '-'));
        if (peak && forest) {
          const largest = forest.results.find((f) => f.id + '-peak' === peak).switches[0];
          assert(Math.abs(largest.s - data.start.marker.s) < 1e-6, k);
          assert.equal(r.control.switchedGroups.instances, largest.instances, k);
          assert.equal(r.control.switchedGroups.groups, largest.groups, k);
        }
        for (const d of [r.control.seam, r.control.same]) assert(d.delta <= 1 && d.changed <= 128);
      }
    }
    assert.equal(crossed, 1, k);
  }
  for (const [k, data] of Object.entries(b.masks)) {
    const prior = a.masks[k];
    assert.equal(prior.rows.length, 7);
    assert.equal(data.rows.length, 7);
    assert.equal(prior.revision, a.build.revision);
    assert.equal(data.revision, b.build.revision);
    assert.deepEqual(data.start, prior.start);
    for (const [i, r] of data.rows.entries()) {
      assert.match(r.image, /^[a-f0-9]{64}$/);
      assert.deepEqual(r.state, prior.rows[i].state);
      assert(
        r.shown > 0 &&
          r.shown >= prior.rows[i].shown &&
          r.lost.every((j) => prior.rows[i].lost.includes(j)),
      );
    }
    console.log(
      k,
      Math.min(...data.rows.map((r) => r.shown)),
      Math.max(...data.rows.map((r) => r.shown)),
      data.rows.reduce((s, r) => s + r.lost.length, 0),
    );
  }
}

export { turns, signals, peaks, transitions, actual, movement };
