import assert from 'node:assert/strict';
import type { DriveResult } from './measure';

// One row per presented frame throughout the first full real-time minute,
// starting when control transfers to the player. Do not trim long frames.
export function budget(r: DriveResult) {
  assert.deepEqual(r.viewport, [1440, 900, 1]);
  assert(r.done && (r.seconds === 60 || r.seconds === 180));
  const raw = r.samples;
  assert(raw.length > 0 && raw.length % 6 === 0 && raw.every(Number.isFinite));
  const intervals: number[] = [];
  let ms = 0,
    tick = r.begin,
    calls = 0,
    native = 0,
    scale = 1,
    voices = 0;
  for (let i = 0; i < raw.length; i += 6) {
    const dt = raw[i]!,
      next = raw[i + 1]!,
      actual = raw[i + 2]!,
      internal = raw[i + 3]!,
      ratio = raw[i + 4]!,
      audio = raw[i + 5]!;
    assert(dt > 0 && Number.isInteger(next) && next >= tick && next - tick <= 6);
    assert(actual > 0 && internal > 0 && Number.isInteger(actual) && Number.isInteger(internal));
    assert(ratio > 0 && ratio <= 1 && audio > 0 && audio <= 16);
    intervals.push(dt);
    ms += dt;
    tick = next;
    calls = Math.max(calls, internal);
    native = Math.max(native, actual);
    scale = Math.min(scale, ratio);
    voices = Math.max(voices, audio);
  }
  const ticks = tick - r.begin;
  assert(ms + 1e-6 >= r.seconds * 1000 && ticks >= r.seconds * 120 && ticks <= ms * 0.12 + 1.01);
  assert(r.elapsed + 1e-6 >= ms && r.ticks >= tick);
  intervals.sort((a, b) => a - b);
  const at = (p: number) => +intervals[Math.ceil(intervals.length * p) - 1]!.toFixed(4);
  const summary = {
    frames: intervals.length,
    ms: +ms.toFixed(4),
    ticks,
    p95: at(0.95),
    p99: at(0.99),
    max: at(1),
    native,
    calls,
    scale,
    voices,
    peak: r.peak,
    over: r.over,
  };
  assert(r.peak >= Math.max(native, calls));
  assert(
    r.over === 0 && r.peak <= 100 && summary.p95 <= 17 && summary.p99 <= 33.4,
    JSON.stringify(summary),
  );
  return summary;
}

// Check the verdict from the two interpolated crossings, independently
// of the rendered reason. Classic never awards a win on the gap alone.
export function checkRound(r: DriveResult, gl: boolean) {
  assert.equal(r.backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
  assert.deepEqual(
    [r.track, r.length, r.round, r.mode, r.level, r.seed, r.pilot, r.leader],
    ['haruna', 9307.455, 1, 'Sport', 'Pro', 71, 41001, 1],
  );
  assert.deepEqual(
    [r.direction, r.rule, r.time],
    gl ? ['reverse', 'breakaway', 'midday'] : ['forward', 'classic', 'late_night'],
  );
  assert.deepEqual(
    r.cars.map((c) => c.id),
    gl ? ['ae86', 'r32'] : ['gc8', 'evo6'],
  );
  for (const c of r.cars) {
    assert.deepEqual([c.spec, c.physics, c.gates, c.laps, c.fault], [1, 5, 209, 1, null]);
    assert(c.start > 0 && c.finish > c.start && c.finish <= r.ticks);
  }
  const a = r.cars[0]!,
    b = r.cars[1]!;
  assert(b.start < a.start && r.begin >= a.start && r.begin - a.start < 7);
  assert.equal(Math.ceil(Math.max(a.finish, b.finish)), r.ticks);
  const lead = a.finish - b.finish;
  const decision = lead < 0 && r.pass ? 'pass' : gl && lead >= 360 ? 'breakaway' : 'swap';
  assert.equal(r.decision, decision);
  assert.equal(r.winner, decision === 'pass' ? 0 : decision === 'breakaway' ? 1 : -1);
  return { decision, margin: (Math.abs(lead) / 120).toFixed(3), ...budget(r) } as const;
}
