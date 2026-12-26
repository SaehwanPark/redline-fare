import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readCollection, trophyId } from '../../src/shared/trophies';
import { intersect } from './regions';
import type { capture } from './lab';

const dir = process.argv[2] ?? 'docs/data/drive/58b';
const load = (name: string) =>
  JSON.parse(gunzipSync(readFileSync(dir + '/' + name + '.json.gz')).toString());
const gpu = load('earn-gpu'),
  gl = load('earn-gl');
assert.deepEqual(gpu.rows, gl.rows);
let ticks = 0;
for (const { rows, saved } of [gpu, gl]) {
  assert(!saved.unavailable && saved.damaged === 0);
  const items = readCollection(saved.items);
  assert(items && items.length === 90);
  assert.equal(rows.length, 90);
  const ids = new Set<string>();
  for (const [i, t] of items.entries()) {
    const r = rows[i];
    assert.equal(trophyId(t), trophyId(r));
    assert.equal(r.time, t.firstSeconds);
    assert.equal(r.time, t.bestSeconds);
    assert(
      r.clean === 1 &&
        !r.fault &&
        r.failedAt === -1 &&
        r.total === i + 1 &&
        t.count === 1 &&
        r.second === 'duplicate',
    );
    ids.add(t.finishes[0]![0]);
    ticks += r.ticks;
  }
  assert.equal(ids.size, 90);
}
const events = load('events');
assert.equal(events.length, 8);
for (const [i, e] of events.entries()) {
  const items = readCollection(e.items);
  assert(items);
  assert.deepEqual(
    items.flatMap((t) => t.finishes.map((f) => f[2])),
    e.times,
  );
  assert.deepEqual(e.times, events[(i + 4) % 8].times);
  assert.equal(e.times.length, e.route === 'mix-gp-8' ? 5 : e.route === 'trip' ? 2 : 1);
}
const results = load('restore');
assert.equal(results.length, 2);
for (const row of results) {
  assert.deepEqual(row.responses, ['duplicate', 'first']);
  assert.deepEqual(row.repeats, ['repeat', 'repeat']);
  assert(row.slots === 90 && row.partial === 17 && row.count === 3 && row.best === row.first - 5);
  assert.deepEqual(
    row.boxes.map((r: { width: number }) => r.width),
    [800, 1440, 1920],
  );
}
const views: (Awaited<ReturnType<typeof capture>> & {
  stem: string;
  obscured: { ai: number; player: number };
})[] = load('retry');
assert.equal(new Set(views.map((v) => v.stem)).size, 12);
for (const { tick, boxes, calls, obscured } of views) {
  assert.equal(tick, gpu.rows[0].ticks);
  assert(calls > 0 && calls <= 100);
  assert.deepEqual(obscured, { ai: 0, player: 0 });
  const retry = boxes[0]!;
  for (const box of boxes.slice(1)) if (box) assert(!intersect(retry, box));
}
console.log('2 × 90 slots,', ticks, 'ticks, 8 events, two-tab merge, backup v2/v3, 12 retry views');

const lineFrames = load('line-frames');
assert.equal(lineFrames.length, 12);
const trials = new Set<string>();
for (const sample of lineFrames) {
  const { round, show, save, finish, receipt, visible, writeTick, writeMs, frames } = sample;
  assert.equal(finish, 27497);
  assert.equal(receipt, save ? 'first' : null);
  assert.equal(!!visible, show);
  assert.equal(!!writeTick, save);
  assert(writeMs >= 0 && frames[0][0] < finish && frames.at(-1)[0] > finish);
  for (const [tick, dt, calls] of frames) assert(tick > 0 && dt > 0 && calls > 0 && calls <= 100);
  trials.add([round, show, save].join('/'));
}
assert.equal(trials.size, 12);
for (const backend of ['gl', 'gpu']) {
  const { summary, samples } = load('finish-' + backend + '-60');
  assert.equal(summary.crossing, 27497);
  let longest = 0,
    at = 0;
  for (let i = 0; i < samples.length; i += 3)
    if (samples[i] > longest) {
      longest = samples[i];
      at = samples[i + 1];
    }
  console.log(backend, 'longest frame', longest.toFixed(1), 'ms at', at);
}
