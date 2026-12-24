import { expect, it } from 'vitest';
import { battleCars, opponentModel } from '../src/data/duel';
import { lineUp } from '../src/data/circuit-grid';
import { BattleJudge, defaultBattle, type Opponent } from '../src/shared/circuit/battle';
import { levels } from '../src/shared/circuit/difficulty';
import { eventSetup } from '../src/shared/circuit/events';
import { models, raceChoice } from '../src/shared/circuit/grid';
import { legends, legendPreset } from '../src/shared/circuit/legends';
import { rivalDuel } from '../src/shared/circuit/rivals';
import { courses, circuitPreset, parseSetup } from '../src/shared/circuit/setup';
import { VEHICLE_PRESETS } from '../src/shared/presets';
import { DEFAULT_UPGRADE_LOADOUT } from '../src/shared/upgrades';

const parts = { brakes: 2, turbo: 1, suspension: 0, tires: 2 } as const;
const player = circuitPreset(parseSetup({ parts }));
const custom = {
  kind: 'open',
  model: 'fr_grand',
  mode: 'Sport',
  parts: DEFAULT_UPGRADE_LOADOUT,
} as const;
const pair = (opponent: Opponent) =>
  battleCars('gp', player, 'Comfort', { ...defaultBattle, opponent });

it('shares my effective spec by default and keeps each custom car separate', () => {
  const [me, copy] = battleCars('gp', player, 'Comfort', defaultBattle);
  expect(defaultBattle.level).toBe('Pro');
  expect(copy).toEqual(me);
  expect(me.preset).toBe(player);
  expect(me.mode).toBe('Comfort');
  const stock = pair(custom);
  expect(stock[0]).toEqual(me);
  expect(stock[1]).toEqual({ preset: VEHICLE_PRESETS.fr_grand, mode: 'Sport' });
  const [, tuned] = pair({ ...custom, parts, mode: 'Drift' });
  expect(tuned.preset).toEqual(circuitPreset(parseSetup({ car: 'fr_grand', parts })));
  expect(tuned.mode).toBe('Drift');
  for (const model of legends) {
    expect(pair({ ...custom, model, mode: 'Drift', parts })[1]).toEqual({
      preset: legendPreset(model),
      mode: 'Sport',
    });
  }
  expect(player).toEqual(circuitPreset(parseSetup({ parts })));
});

it('uses the same matched class as the two-car race for every course, level and model', () => {
  for (const { id } of courses)
    for (const level of levels)
      for (const model of models) {
        const duel = { ...defaultBattle, level, opponent: { kind: 'class' } as const };
        const race = lineUp(eventSetup(id, model), {
          ...raceChoice(id),
          count: 2,
          format: 'class',
          level,
        });
        expect(opponentModel(id, model, duel)).toBe(race[1]!.model);
      }
  const [me, ai] = pair({ kind: 'class' });
  expect(me).toEqual({ preset: VEHICLE_PRESETS.ff_compact, mode: 'Sport' });
  expect(ai.mode).toBe('Sport');
});

it('keeps a seeded draw across replays and role or difficulty changes', () => {
  const draws = new Set<string>();
  for (let seed = 0; seed < 150; seed++) {
    const opponent = { kind: 'random', seed } as const;
    const first = opponentModel('gp', player.id, { ...defaultBattle, opponent });
    expect(
      opponentModel('gp', player.id, { ...defaultBattle, opponent, level: 'Expert', leader: 0 }),
    ).toBe(first);
    draws.add(first);
  }
  expect(draws).toEqual(new Set(models.filter((m) => m !== player.id)));
});

it('reserves both half lengths in either direction even for very different cars', () => {
  const [first, second] = pair({ ...custom, model: 'idr' });
  const clearance = first.preset.halfLengthM + second.preset.halfLengthM;
  expect(first.preset.halfLengthM).not.toBe(second.preset.halfLengthM);
  for (const leader of [0, 1] as const) {
    const judge = new BattleJudge({ ...defaultBattle, leader }, clearance);
    const car = (distance: number) => ({ distance, finish: -1, inside: true, fault: null });
    const cars = [car(0), car(0)];
    cars[leader]!.distance = clearance + 1;
    judge.advance(1, cars, false);
    cars[leader]!.distance = 0;
    cars[judge.chaser]!.distance = clearance;
    judge.advance(2, cars, false);
    expect(judge.held).toBe(0);
    cars[judge.chaser]!.distance += 0.001;
    judge.advance(3, cars, false);
    expect(judge.held).toBe(1);
  }
});

it('ignores open-field overrides in a fixed rival event', () => {
  const contest = { ...rivalDuel(0, 1), opponent: custom, level: 'Rookie' as const };
  const [me, ai] = battleCars('gp', VEHICLE_PRESETS.ff_compact, 'Sport', contest);
  expect(me).toEqual(ai);
  expect(ai.preset.id).toBe('ff_compact');
});
