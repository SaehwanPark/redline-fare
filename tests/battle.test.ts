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
  return { judge, cars, run };
}

describe('full body passes', () => {
  it('only counts ticks from the chasing start, requires daylight and gives the 120th tick priority', () => {
    const {
      judge,
      cars: [lead, chase],
      run,
    } = start();
    chase.distance = 19;
    run(10);
    expect(judge.held).toBe(0);
    chase.distance += 0.001;
    run(119);
    expect(judge.held).toBe(119);
    expect(judge.over).toBe(false);
    lead.finish = chase.finish = 130.5;
    run(1);
    expect(judge.winner).toBe(1);
    run(1);
    expect(judge.held).toBe(120);
  });
  it('cancels on a repass and never counts the road after the finish', () => {
    const {
      judge,
      cars: [lead, chase],
      run,
    } = start();
    chase.distance = 20;
    run(119);
    chase.distance = 10;
    run(1);
    expect(judge.held).toBe(0);
    chase.distance = 20;
    chase.finish = 121.7;
    run(121);
    lead.finish = 242.5;
    run(1);
    expect(judge.decision).toBe('swap');
  });
  it.each(['contact', 'outside'])('requires a fresh approach after %s', (event) => {
    const {
      judge,
      cars: [, chase],
      run,
    } = start();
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
    chase.distance = 10;
    run(1);
    chase.distance = 20;
    run(120);
    expect(judge.decision).toBe('pass');
  });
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
  it.each([359.999, 360, 360.001])('only awards a time margin in Breakaway at %f ticks', (gap) => {
    for (const rule of ['classic', 'breakaway'] as const) {
      const {
        judge,
        cars: [lead, chase],
        run,
      } = start(rule);
      lead.finish = 10.5;
      run(10);
      if (rule === 'classic') expect(judge.decision).toBe('swap');
      else expect(judge.decision).toBe('running');
      run(359);
      chase.finish = lead.finish + gap;
      run(1);
      expect(judge.decision).toBe(rule === 'breakaway' && gap >= 360 ? 'breakaway' : 'swap');
    }
  });
  it('rejects a stalled chaser at 3 s in Breakaway', () => {
    const {
      judge,
      cars: [lead],
      run,
    } = start('breakaway');
    lead.finish = 2;
    run(360);
    expect(judge.over).toBe(false);
    run(1);
    expect(judge.winner).toBe(0);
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
  it('waits for the chasing car to enter', () => {
    const judge = new BattleJudge(defaultBattle, 4);
    const cars: BattlePosition[] = [car(-2), car(4)];
    judge.advance(2, cars, false);
    expect(judge.started).toBe(false);
  });
});
