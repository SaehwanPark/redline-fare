import { describe, expect, it } from 'vitest';
import { CircuitField } from '../src/core/competition/field';
import { GateProgress } from '../src/core/competition/progress';
import { oneMake, Race } from '../src/core/competition/race';
import { RaceBoard, validLaps } from '../src/shared/circuit/race';
import { circuitLayout } from '../src/shared/circuit/track';
import { readTrack } from '../dev/legends/run';
import { HeadlessSimulation } from '../src/core';
import { circuitPreset, parseSetup } from '../src/shared/circuit/setup';
import { makeInput } from '../dev/headless/scenarios';

const track = readTrack('gp');
const length = track.length;
function enter(laps: number) {
  const p = new GateProgress(track, 0, length, laps);
  p.reset(length - 1);
  p.advance(1, 0.125, true, 0.5);
  return p;
}
function lap(p: GateProgress, last: number, tick: number) {
  for (let s = 1; s < length; s += 2) p.advance(++tick, s, true, 0.5);
  p.advance(++tick, last, true, 0.5);
  return tick;
}
describe.each([1, 2, 3, 5])('%i laps', (laps) => {
  it('counts the first crossing as zero, ignores oscillation and never repeats a finish', () => {
    const p = enter(laps);
    expect(p.completed).toBe(0);
    p.advance(2, length - 0.5, true, 0.5);
    p.advance(3, 0.7, true, 0.5);
    expect(p.gate).toBe(1);
    let tick = 3;
    for (let i = 0; i < laps; i++) {
      tick = lap(p, 0, tick);
      expect(p.completed).toBe(i + 1);
      expect(p.finish).toBe(i + 1 === laps ? tick : -1);
    }
    p.advance(tick + 1, 1, true, 0.5);
    expect(p.finish).toBe(tick);
    expect(p.gate).toBe(track.gates.length * laps + 1);
    expect(p.fault).toBeNull();
  });
  it('sorts a lapped car by race distance and orders sub-tick finishes with shared ties', () => {
    const cars = Array.from({ length: 4 }, () => enter(laps));
    const board = new RaceBoard(cars, laps);
    let tick = 1;
    for (let n = 0; n < laps; n++) tick = lap(cars[2]!, 1, tick);
    cars[3]!.advance(2, 2, true, 0.6);
    board.update();
    expect(board.order[0]).toBe(2);
    expect(board.order[1]).toBe(3);
    for (const i of [0, 1, 3]) {
      let t = 1;
      for (let n = 0; n < laps; n++) t = lap(cars[i]!, i === 3 ? 0.2 : 0.5, t);
    }
    board.update();
    expect([...board.rank]).toEqual([2, 2, 1, 4]);
    expect(board.pending).toBe(0);
    expect(cars[2]!.finish).toBeCloseTo(tick - 0.5, 8);
    expect(cars[0]!.finish).toBeCloseTo(tick - 1 / 3, 8);
  });
  it('rejects a jump, reverse run, or off-track lap crossing', () => {
    const a = enter(laps),
      b = enter(laps),
      c = enter(laps),
      d = enter(laps);
    a.advance(2, 100, true, 0.5);
    b.advance(2, length - 1.9, true, 0.5);
    b.advance(3, length - 3.1, true, 0.5);
    for (let i = 1; i < length; i++) c.advance(i + 1, i, true, 0.5);
    c.advance(Math.ceil(length) + 1, 0, false, 0.5);
    expect([a.fault, b.fault, c.fault]).toEqual(['shortcut', 'reverse', 'shortcut']);
    expect(c.completed).toBe(0);
    const board = new RaceBoard([a, b, c, d], laps);
    expect([...board.rank]).toEqual([0, 0, 0, 1]);
  });
  it('locks the grid, restarts from scratch and distinguishes recovery from retirement', async () => {
    const preset = circuitPreset(parseSetup({}));
    const entries = oneMake(track, preset, 'Sport');
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(track, entries[0]!.start),
      seed: 71,
      drivingMode: 'Sport',
    });
    try {
      sim.loadPreset(preset, true);
      const race = new Race(sim, track, entries, laps, 71);
      const input = makeInput(1),
        player = race.field.cars[0]!;
      const initial = { ...player.state.position };
      for (let i = 0; i < 360; i++) race.step(input);
      expect(player.state.position).toEqual(initial);
      expect(player.state.tick).toBe(0);
      for (let i = 0; i < 90; i++) race.step(input);
      expect(player.state.speedMs).toBeGreaterThan(0);
      race.withdraw('recovery');
      expect(race.progress[0]!.fault).toBe('recovery');
      expect(race.board.rank[0]).toBe(0);
      race.restart();
      expect(player.state.position).toEqual(initial);
      expect(race.countdown).toBe(360);
      expect(race.board.pending).toBe(4);
      race.withdraw('retire');
      race.step(input);
      expect(race.progress[0]!.fault).toBe('retire');
      expect(race.ticks).toBe(0);
    } finally {
      sim.dispose();
    }
  });
});
it('only permits whole lap counts in the supported range', () => {
  expect([0, 1, 2, 3, 4, 5, 6, NaN, 1.5].filter((n) => validLaps(n))).toEqual([1, 2, 3, 4, 5]);
});

it('brakes through GP runoff despite full throttle without changing the supplied controls', async () => {
  const preset = circuitPreset(parseSetup({}));
  const start = 3;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    seed: 71,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(preset, true);
    const field = new CircuitField(
      sim,
      track,
      [
        { preset, mode: 'Sport', start, lateral: 10, speed: 25 },
        { preset, mode: 'Sport', start: 70, speed: 25 },
      ],
      71,
    );
    const car = field.cars[0]!;
    const p = enter(1);
    for (let s = 1; s < car.loc.s; s++) p.advance(s + 1, s, true, 0.5);
    const input = Object.freeze(makeInput(1));
    for (let tick = 1; tick <= 600; tick++) {
      field.step(input);
      p.tick(tick, car);
      if (tick === 120) expect(car.state.speedMs).toBeGreaterThan(20);
    }
    expect(p.fault).toBeNull();
    expect(car.state.penalty).toBe('outside');
    expect(input.throttle).toBe(1);
    expect(p.gate).toBeGreaterThan(1);
    expect(car.state.speedMs).toBeGreaterThan(8);
    expect(car.state.speedMs).toBeLessThan(10.5);
  } finally {
    sim.dispose();
  }
});

it('retires a stranded field after exactly two minutes without a gate and resets the watchdog', async () => {
  const preset = circuitPreset(parseSetup({}));
  const entries = oneMake(track, preset, 'Sport');
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, entries[0]!.start),
    seed: 71,
    drivingMode: 'Sport',
  });
  try {
    const game = new Race(sim, track, entries, 1, 71);
    game.field.step = () => {};
    for (const reason of ['retire', 'recovery'] as const) {
      expect(() => game.settle(1)).toThrow('Player is still racing');
      game.withdraw(reason);
      expect(game.settling).toBe(true);
      expect(game.board.nextFinisher).toBe(1);
      expect(game.settle(14399)).toBe(3);
      expect(game.settle(64)).toBe(0);
      expect(game.ticks).toBe(14400);
      expect(game.progress.map((c) => c.fault)).toEqual([reason, 'retire', 'retire', 'retire']);
      expect(game.settling).toBe(false);
      expect(game.board.nextFinisher).toBe(0);
      game.restart();
    }
  } finally {
    sim.dispose();
  }
});
