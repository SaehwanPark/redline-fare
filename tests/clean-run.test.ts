import { expect, it } from 'vitest';
import { GateProgress } from '../src/core/competition/progress';
import { CleanRun } from '../src/shared/circuit/clean-run';
import { LapClock } from '../src/shared/circuit/timing';
import { reverseRoute } from '../src/shared/circuit/track';
import { prepareBattle } from '../dev/drive/duel-field';
import { readTrack } from '../dev/legends/run';

const gp = readTrack('gp'),
  down = readTrack('haruna');
const zero = { vehicle: 0, wall: 0, fixture: 0, cone: 0 };
const rear = { ...zero, vehicle: 140 };
for (const [kind, min] of [
  ['vehicle', 140],
  ['wall', 220],
  ['fixture', 220],
  ['cone', 15],
] as const) {
  it('samples ' + kind + ' on the finish tick and retains its first failure', () => {
    const play = (impulse: number) => {
      const run = new CleanRun();
      run.sample(1, true, rear);
      run.begin(2.1);
      run.sample(3, true, { ...zero, [kind]: impulse });
      run.finish(3, 2.99);
      run.sample(4, true, rear);
      run.finish(5, 4.5);
      return run;
    };
    for (const d of [-0.001, 0, 0.001]) {
      const run = play(min + d);
      expect(run).toEqual(play(min + d));
      expect(run.completed).toBe(1);
      expect(run.clean).toBe(Number(d < 0));
      expect(run.lastFault).toBe(d < 0 ? null : kind);
      expect(run.lastFailedAt).toBe(d < 0 ? -1 : 3);
    }
  });
}

it('allows a slow lap and a brief runoff through a gate without awarding a personal best', () => {
  const clean = new CleanRun(),
    clock = new LapClock(gp, gp.points.length - 1, undefined, clean);
  const from = gp.points.at(-1)!.s;
  for (let tick = 1; tick <= Math.ceil((2 * gp.length - from) / 0.05); tick++) {
    const s = (from + tick * 0.05) % gp.length;
    clock.advance(tick, s, s < 50 || s >= 55, 1, zero);
  }
  expect(clock.valid).toBe(0);
  expect(clock.lastFault).toBe('outside');
  expect(clean.clean).toBe(1);
  expect(clean.lastSeconds).toBeCloseTo(clock.last, 9);
});
it('rejects the 120th continuous tick outside and preserves it through a later impact and reset', () => {
  const run = new CleanRun();
  run.begin(0);
  for (let tick = 1; tick <= 119; tick++) run.sample(tick, false);
  expect(run.fault).toBeNull();
  run.sample(120, false);
  run.sample(121, true, rear);
  run.stop('reset');
  expect([run.fault, run.failedAt, run.active]).toEqual(['outside', 120, false]);
  run.finish(200, 199.8);
  expect(run.completed).toBe(0);
});

it('isolates laps, repeated crossings, recovery and the cooldown lap from the previous result', () => {
  const clean = new CleanRun(),
    p = new GateProgress(gp, 0, gp.length, 2, clean);
  p.reset(gp.length - 1);
  for (let tick = 1; tick <= 2 * gp.length + 2; tick++) {
    const boundary = tick === gp.length + 1;
    p.advance(
      tick,
      (tick - 1) % gp.length,
      true,
      1,
      boundary || tick > 2 * gp.length + 1 ? rear : zero,
    );
    if (boundary) {
      expect(clean.lastFault).toBe('vehicle');
      expect(clean.lastFailedAt).toBe(tick);
      expect(clean.fault).toBeNull();
    }
  }
  expect(p.completed).toBe(2);
  expect(p.fault).toBeNull();
  expect(clean).toMatchObject({
    active: false,
    completed: 2,
    clean: 1,
    lastFault: null,
    lastFinish: p.finish,
  });
  expect(clean.lastSeconds).toBeCloseTo(gp.length / 120);
  p.reset(gp.length - 1);
  p.advance(1, 0, true, 1);
  p.reset(gp.length - 1);
  expect(clean).toMatchObject({ active: false, fault: 'reset', failedAt: 1, clean: 1 });
});

for (const track of [down, reverseRoute(down)]) {
  it(
    'observes a complete ' + track.direction + ' trip leg once and ignores automated stopping',
    () => {
      const clean = new CleanRun(),
        clock = new LapClock(track, 10, undefined, clean);
      const from = track.points[10]!.s;
      let tick = 0;
      for (let s = from + 1; s < track.length + 12; s++) {
        clock.advance(++tick, s, true, 1, clock.finished ? rear : zero);
      }
      expect(clock.valid).toBe(1);
      expect(clean).toMatchObject({
        clean: 1,
        completed: 1,
        lastSeconds: clock.last,
        lastFinish: clock.lastTick,
        active: false,
        fault: null,
      });
    },
  );
}
it('ends a recovered attempt and starts a fresh one only at the next legitimate line', () => {
  const clean = new CleanRun(),
    index = gp.points.length - 1,
    clock = new LapClock(gp, index, undefined, clean);
  const start = gp.points[index]!.s;
  for (let t = 1; t <= 12; t++) clock.advance(t, (start + t) % gp.length, true, 1);
  clock.recover(index);
  expect(clean).toMatchObject({ active: false, fault: 'recovery', failedAt: 12 });
  for (let t = 1; t <= gp.length + 4; t++) clock.advance(12 + t, (start + t) % gp.length, true, 1);
  expect(clean).toMatchObject({ completed: 1, clean: 1, lastFault: null });
});

it('refuses a skipped gate, reverse travel, a false deck and a finish across the runoff', () => {
  for (const reason of ['skip', 'reverse', 'deck', 'line']) {
    const clean = new CleanRun(),
      clock = new LapClock(gp, gp.points.length - 1, undefined, clean);
    let tick = 0;
    for (let d = gp.points.at(-1)!.s + 1; d <= 2 * gp.length + 1; d += 1) {
      if (reason === 'skip' && tick === 39) d += 25;
      if (reason === 'reverse' && tick === 39) {
        for (let n = 1; n <= 4; n++) clock.advance(++tick, d - gp.length - 1 - n, true, 1);
        for (let n = 3; n >= 0; n--) clock.advance(++tick, d - gp.length - 1 - n, true, 1);
      }
      clock.advance(
        ++tick,
        d % gp.length,
        reason !== 'line' || d < 2 * gp.length,
        reason === 'deck' && tick === 30 ? 4 : 1,
      );
    }
    expect(clean.clean, reason).toBe(0);
    expect(clean.lastFault ?? clean.fault, reason).toBe(
      reason === 'reverse' ? 'reverse' : 'shortcut',
    );
  }
});

it('ends an unfinished run even when a disqualified opponent gives the player the win', async () => {
  const { sim, game } = await prepareBattle(gp, 71, 'ff_compact', 'ff_compact', 0);
  try {
    const u = game.field.cars[0]!.driver.input;
    while (!game.judge.started && game.ticks < 2000) game.step(u);
    expect(game.clean?.active).toBe(true);
    game.progress[1]!.fault = 'shortcut';
    game.step(u);
    expect(game.judge.winner).toBe(0);
    expect(game.clean).toMatchObject({
      active: false,
      fault: 'retire',
      failedAt: game.ticks,
      completed: 0,
      clean: 0,
    });
    game.restart();
    while (!game.judge.started && game.ticks < 2000) game.step(u);
    expect(game.clean).toMatchObject({ active: true, fault: null, completed: 0, clean: 0 });
  } finally {
    sim.dispose();
  }
});
