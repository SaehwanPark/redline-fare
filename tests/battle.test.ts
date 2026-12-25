import { describe, expect, it } from 'vitest';
import {
  BattleJudge,
  defaultBattle,
  type BattlePosition,
  type Disqualification,
} from '../src/shared/circuit/battle';
import { GateProgress } from '../src/core/competition/progress';
import { readTrack } from '../dev/legends/run';

const car = (distance: number) => ({
  distance,
  inside: true,
  finish: -1,
  fault: null as Disqualification | null,
});
function start(rule: 'classic' | 'breakaway' = 'classic') {
  const judge = new BattleJudge({ ...defaultBattle, leader: 0, rule }, 4);
  const cars = [car(15), car(0)] as const;
  let tick = 0;
  function run(n: number, contact = false) {
    for (let i = 0; i < n; i++) judge.advance(++tick, cars, contact);
  }
  run(1);
  function finish(slot: 0 | 1, fraction = 1, contact = false) {
    cars[slot].finish = tick + fraction;
    run(1, contact);
  }
  return { judge, cars, run, finish };
}

describe.each(['classic', 'breakaway'] as const)('%s finish order', (rule) => {
  it('locks a clean pass while the other car runs out, including a close sprint', () => {
    const {
      judge,
      cars: [, chase],
      run,
      finish,
    } = start(rule);
    chase.distance = 19;
    run(10);
    expect(judge.held).toBe(0);
    chase.distance += 0.001;
    run(119);
    expect(judge.held).toBe(119);
    expect(judge.validPass).toBe(false);
    run(1);
    expect(judge.validPass).toBe(true);
    run(300);
    expect(judge.decision).toBe('running');
    chase.distance = 15.1;
    finish(1);
    expect(judge.decision).toBe('pass');
    expect(judge.over).toBe(false);
    run(40, true);
    expect(judge.decision).toBe('pass');
    finish(0);
    expect(judge.decision).toBe('pass');
    expect(judge.winner).toBe(1);
    expect(judge.held).toBe(120);
  });
  it.each([true, false])('resets on a repass and requires a new attempt (retake %s)', (retake) => {
    const {
      judge,
      cars: [, chase],
      run,
      finish,
    } = start(rule);
    chase.distance = 20;
    run(121);
    chase.distance = 14;
    run(1);
    expect(judge.validPass).toBe(false);
    expect(judge.held).toBe(0);
    if (retake) {
      chase.distance = 20;
      run(120);
      finish(1);
      finish(0);
      expect(judge.decision).toBe('pass');
    } else {
      finish(0);
      finish(1);
      expect(judge.decision).toBe('swap');
    }
  });
  it.each([0.25, 0.5, 0.75])('checks full separation at fraction %f on a late pass', (fraction) => {
    const {
      judge,
      cars: [, chase],
      run,
      finish,
    } = start(rule);
    chase.distance = 18.75;
    run(1);
    chase.distance = 19.25;
    finish(1, fraction);
    run(125);
    finish(0);
    expect(judge.decision).toBe(fraction > 0.5 ? 'pass' : 'swap');
  });
  it.each(['contact', 'outside'])('requires a fresh approach after %s', (event) => {
    for (const retry of [true, false]) {
      const {
        judge,
        cars: [, chase],
        run,
        finish,
      } = start(rule);
      chase.distance = 20;
      run(119);
      chase.inside = event !== 'outside';
      run(1, event === 'contact');
      chase.inside = true;
      chase.distance = 14;
      run(1);
      chase.distance = 20;
      run(121);
      expect(judge.held).toBe(0);
      if (retry) {
        chase.distance = 10;
        run(1);
        chase.distance = 20;
        run(120);
      }
      finish(1);
      finish(0);
      expect(judge.decision).toBe(retry ? 'pass' : 'swap');
    }
  });
  it('rejects a last-tick contact and a simultaneous finish', () => {
    for (const tie of [true, false]) {
      const {
        judge,
        cars: [lead, chase],
        run,
        finish,
      } = start(rule);
      chase.distance = 20;
      run(120);
      if (tie) {
        chase.distance = lead.distance;
        lead.finish = chase.finish = 122;
        run(1);
      } else {
        finish(1, 1, true);
        finish(0);
      }
      expect(judge.decision).toBe('swap');
    }
  });
});

describe('progress', () => {
  it('uses the local sector distance across the lap line, not a crossing in world space', () => {
    const track = readTrack('north');
    const p = new GateProgress(track, 0, track.length);
    p.reset(track.length - 1);
    p.advance(1, 0.1, true, 0.6);
    expect(p.distance).toBeCloseTo(0.1);
    expect(p.start).toBeCloseTo(1 / 1.1);
    p.advance(2, track.length / 2, true, 10);
    expect(p.fault).toBe('shortcut');
    expect(p.gate).toBe(1);
  });
});

describe('rounds and violations', () => {
  it.each([359, 359.9, 359.999, 360, 360.001, 360.1, 361])(
    'only awards a time margin in Breakaway at %f ticks',
    (gap) => {
      for (const rule of ['classic', 'breakaway'] as const) {
        const {
          judge,
          cars: [lead, chase],
          run,
        } = start(rule);
        lead.finish = 10.5;
        run(10);
        expect(judge.decision).toBe('running');
        run(359);
        chase.finish = lead.finish + gap;
        run(1);
        expect(judge.decision).toBe(rule === 'breakaway' && gap >= 360 ? 'breakaway' : 'swap');
      }
    },
  );
  it('keeps a slow or temporarily stopped driver eligible after the other finish', () => {
    const {
      judge,
      cars: [, chase],
      run,
      finish,
    } = start('breakaway');
    finish(0);
    for (let i = 0; i < 5; i++) {
      run(3599);
      expect(judge.decision).toBe('breakaway');
      expect(judge.racing).toBe(true);
      expect(judge.decidedAt).toBe(362);
      chase.distance += 0.5;
      run(1);
    }
    finish(1);
    expect(judge.decision).toBe('breakaway');
  });
  it.each([0, 1] as const)('retires only the immobile car once %i finishes', (slot) => {
    const { judge, run, finish } = start();
    finish(slot);
    run(3599);
    expect(judge.decision).toBe('running');
    run(1);
    expect(judge.stalled).toBe(true);
    expect(judge.decision).toBe('retire');
    expect(judge.winner).toBe(slot);
    judge.reset();
    expect(judge.waitingTicks).toBe(0);
  });
  it('exchanges only between undecided rounds and retries simultaneous violations', () => {
    const { judge, cars, run } = start();
    cars[0].fault = 'reverse';
    cars[1].fault = 'shortcut';
    run(1);
    expect(judge.decision).toBe('both');
    judge.next();
    expect(judge.round).toBe(1);
    expect(judge.leader).toBe(0);
    cars[0].fault = null;
    run(1);
    expect(judge.winner).toBe(0);
    judge.next();
    expect(judge.over).toBe(true);
    judge.reset();
    cars[1].fault = null;
    cars[0].fault = 'reverse';
    run(1);
    expect(judge.winner).toBe(1);
  });
  it.each(['recovery', 'retire'] as const)('ends on %s even before the gate', (reason) => {
    const judge = new BattleJudge(defaultBattle, 4);
    judge.concede(0, reason);
    judge.concede(1, reason);
    expect(judge.winner).toBe(1);
    expect(judge.decision).toBe(reason);
  });
  it('swaps twice in Classic despite large gaps, then permits retirement', () => {
    const judge = new BattleJudge(defaultBattle, 4);
    const cars = [car(150), car(150)];
    for (let i = 0; i < 2; i++) {
      cars[judge.leader]!.finish = 100;
      cars[judge.chaser]!.finish = 1600;
      judge.advance(1600, cars, false);
      expect(judge.decision).toBe('swap');
      judge.next();
      expect(judge.leader).toBe(i);
    }
    expect(judge.round).toBe(3);
    judge.concede(0, 'retire');
    expect(judge.winner).toBe(1);
  });
  it('waits for the chasing car to enter', () => {
    const judge = new BattleJudge(defaultBattle, 4);
    const cars: BattlePosition[] = [car(-2), car(4)];
    judge.advance(2, cars, false);
    expect(judge.started).toBe(false);
  });
});

it.each([0, 1] as const)(
  'locks a win against leader %i even on a later fault or stall',
  (leader) => {
    for (const fault of [null, 'reverse', 'recovery'] as const) {
      const judge = new BattleJudge({ ...defaultBattle, leader }, 4);
      const a = car(10),
        b = car(0);
      const cars = leader ? [b, a] : [a, b];
      judge.advance(1, cars, false);
      b.distance = 16;
      b.finish = 2;
      judge.advance(2, cars, false);
      expect(judge).toMatchObject({
        winner: 1 - leader,
        decision: 'pass',
        decidedAt: 2,
        over: false,
      });
      if (fault === 'recovery') judge.concede(leader, fault);
      else a.fault = fault;
      for (let i = 3; i <= 3602; i++) judge.advance(i, cars, true);
      expect(judge).toMatchObject({
        winner: 1 - leader,
        decision: 'pass',
        decidedAt: 2,
        over: true,
      });
    }
  },
);
it('discards all transient state on 100 consecutive exchanges', () => {
  const judge = new BattleJudge(defaultBattle, 4);
  for (let i = 0; i < 100; i++) {
    const a = car(20),
      b = car(0);
    const cars = judge.leader ? [b, a] : [a, b];
    judge.advance(1, cars, false);
    a.finish = b.finish = 2;
    judge.advance(2, cars, true);
    expect(judge.decision).toBe('swap');
    judge.next();
    expect(judge).toMatchObject({
      round: i + 2,
      leader: i % 2,
      decision: 'running',
      started: false,
      winner: -1,
      held: 0,
      validPass: false,
      rejection: null,
      waitingTicks: 0,
      decidedAt: -1,
    });
  }
});

it('honours a trailing disqualification until the Breakaway margin is locked', () => {
  for (const after of [false, true]) {
    const { judge, cars, finish, run } = start('breakaway');
    finish(0, 0.4);
    run(after ? 360 : 359);
    expect(judge.decision).toBe(after ? 'breakaway' : 'running');
    cars[1].fault = 'reverse';
    run(1);
    expect(judge).toMatchObject({
      winner: 0,
      over: true,
      decision: after ? 'breakaway' : 'reverse',
    });
  }
});

it('ends the run-out after thirty seconds without revoking the gap', () => {
  const { judge, finish, run } = start('breakaway');
  finish(0);
  run(3599);
  expect(judge.racing).toBe(true);
  run(1);
  expect(judge).toMatchObject({ winner: 0, over: true, stalled: true, decision: 'breakaway' });
});
