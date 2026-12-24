import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { audible, streamSample } from './music';
import { playFrames } from './watch';
import type { Tape } from './pad';

// Same tick clocks as the sound check, but let the native music element run
// on its own real-time clock, including the 150-tick staging interval.
export async function roundChange(
  page: Page,
  tape: Tape,
  shot: (name: string) => Promise<unknown>,
) {
  assert.equal(tape.decision, 'swap');
  const start = await audible(page);
  const frames = tape.frames.slice(2);
  let calls = 0;
  const entrants = () =>
    page.evaluate(() => {
      const game = window.duelBattle;
      return {
        round: game.judge.round,
        leader: game.judge.leader,
        decision: game.judge.decision,
        tick: game.ticks,
        finish: game.progress.map((p) => p.finish),
        cars: game.field.entries.map((e) => [e.preset.track?.model ?? e.preset.id, e.mode]),
        level: game.judge.setup.level,
        rule: game.judge.setup.rule,
        route: game.judge.setup.route,
      };
    });
  const initial = await entrants();
  for (let i = 0; i < frames.length; i += 36) {
    const rows = await page.evaluate(playFrames, {
      frame: i,
      pads: frames.slice(i, i + 36).map((r) => r.pad),
    });
    for (const [k, r] of rows.entries()) {
      const ref = frames[i + k]!;
      assert.equal(r.tick, ref.tick);
      assert.equal(r.opponent, ref.opponent);
      assert.equal(r.player, ref.player);
      assert.equal(r.contacts, 0);
      assert.equal(r.voices, 16);
      calls = Math.max(calls, r.webgpu, r.webgl2);
    }
  }
  const before = await entrants();
  assert.equal(before.decision, 'swap');
  assert.deepEqual(before.finish, tape.finish);
  assert.deepEqual(before.cars, initial.cars);
  const rolling = async (n: number) =>
    page.evaluate(playFrames, { frame: 0, pads: Array(n).fill([0, 1, 0, 0]) });
  await rolling(8);
  const outgoing = await streamSample(page);
  await shot('change');
  await rolling(66);
  assert.equal((await entrants()).round, 1);
  await rolling(1);
  const incoming = await entrants();
  assert.equal(incoming.round, 2);
  assert.equal(incoming.leader, 1 - initial.leader);
  assert.deepEqual(incoming.cars, initial.cars);
  assert(incoming.tick <= 1);
  await rolling(16);
  const next = await audible(page, 'last-apex.ogg', outgoing.time);
  await shot('again');
  assert(next.time > outgoing.time && outgoing.time > start.time);
  for (const x of [outgoing, next]) {
    assert.equal(x.streams, 1);
    assert.equal(x.voices, 16);
    assert(!x.paused && x.rms > 0);
    assert.deepEqual(x.events, start.events);
  }
  assert(calls > 0 && calls <= 100);
  return { initial, before, incoming, start, outgoing, next, calls };
}
