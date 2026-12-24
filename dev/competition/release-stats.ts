import assert from 'node:assert/strict';
import type { CompetitionTape } from './release-tape';
import type { observeContest } from './release-observer';

type Result = Omit<ReturnType<ReturnType<typeof observeContest>['read']>, 'data'>;

export function contestStats(
  tape: Omit<CompetitionTape, 'data'>,
  result: Result,
  frames: Float64Array,
) {
  const { columns, active, inputs, round, tick, ms, count } = result;
  const { warmup, finish, seconds, kind } = tape;
  const n = columns.length;
  assert.equal(frames.length % n, 0);
  assert.equal(result.revision, 0);
  assert.equal(result.car, tape.model);
  assert.equal(result.rivals + 1, tape.initial.length);
  assert.equal(round, finish ? Math.ceil(inputs / finish) : 1);
  assert.equal(inputs, count + (round - 1) * finish);
  assert.equal(active, inputs - round * warmup);
  assert.equal(tick, count - (kind === 'race' ? warmup : 0));
  assert(ms >= seconds * 1000 && active >= seconds * 120);
  assert(frames.every(Number.isFinite));
  const read = (key: string) => {
    const j = columns.indexOf(key);
    assert(j >= 0);
    return Float64Array.from({ length: frames.length / n }, (_, i) => frames[n * i + j]!);
  };
  const maximum = (key: string) => read(key).reduce((a, b) => Math.max(a, b), -Infinity);
  const minimum = (key: string) => read(key).reduce((a, b) => Math.min(a, b), Infinity);
  const times = read('ms');
  assert(times.every((t) => t > 0));
  assert.equal(
    times.reduce((a, b) => a + b, 0),
    ms,
  );
  const rounds = read('round'),
    progress = read('active'),
    sent = read('inputs'),
    ticks = read('tick');
  for (let i = 0; i < times.length; i++) {
    const r = rounds[i]!,
      commands = sent[i]!;
    assert.equal(r, finish ? Math.ceil(commands / finish) : 1);
    assert.equal(progress[i], commands - r * warmup);
    assert.equal(ticks[i], commands - (r - 1) * finish - (kind === 'race' ? warmup : 0));
    if (i) {
      assert(progress[i]! >= progress[i - 1]!);
      if (r !== rounds[i - 1]) assert.equal(sent[i - 1], (r - 1) * finish);
    }
  }
  assert.deepEqual(
    [rounds.at(-1), progress.at(-1), sent.at(-1), ticks.at(-1)],
    [round, active, inputs, tick],
  );
  assert(minimum('calls') > 0 && minimum('native') > 0 && minimum('scale') > 0);
  times.sort();
  const p = (x: number) => +times[Math.ceil(x * times.length) - 1]!.toFixed(4);
  const audible = read('level').filter((x) => x > 1e-5).length;
  const calls = Math.max(maximum('calls'), maximum('native'));
  const p95 = p(0.95),
    p99 = p(0.99);
  return {
    frames: times.length,
    seconds: ms / 1000,
    p95,
    p99,
    worst: p(1),
    slow: times.filter((t) => t > 33.4).length,
    calls,
    native: maximum('native'),
    statsPeak: maximum('calls'),
    minScale: minimum('scale'),
    maxScale: maximum('scale'),
    heapMiB: maximum('heapMiB'),
    soundPeak: maximum('level'),
    audible,
    physics: maximum('physicsMs'),
    topSpeed: maximum('speed'),
    triangles: maximum('triangles'),
    pass: p95 <= 17 && p99 <= 33.4 && calls <= 100 && audible >= times.length * 0.95,
  };
}
