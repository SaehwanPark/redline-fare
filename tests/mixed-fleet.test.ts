import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readEntry, writeEntry, readSetup, writeSetup } from '../src/circuit-store';
import { battleChoice, raceChoice } from '../src/shared/circuit/contest';
import { eventSetup } from '../src/shared/circuit/events';
import { HeadlessSimulation } from '../src/core';
import { Battle, battleGrid } from '../src/core/competition/battle';
import { battleRoutes } from '../src/shared/circuit/battle';
import { rivalDuel, rivals } from '../src/shared/circuit/rivals';
import { circuitLayout } from '../src/shared/circuit/track';
import { mountainPreset } from '../src/shared/mountain-cars';
import { readTrack } from '../dev/legends/run';
import index from '../src/data/generated/circuit-index.json';
import { carId, fleet } from '../src/shared/fleet';
import { selectedCar } from '../src/shared/circuit/setup';
import { DEFAULT_UPGRADE_LOADOUT } from '../src/shared/upgrades';
import { classPool, lineUp } from '../src/data/circuit-grid';
import { opponentModel } from '../src/data/duel';
import { sharedLimit } from '../src/shared/circuit/grid';

const records = new Map<string, string>();
beforeEach(() => {
  records.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('restores all eighteen actual drivers and custom opponents independently of solo and official events', () => {
  const solo = eventSetup('south', 'nsx');
  writeSetup(solo);
  for (const model of fleet) {
    const player = eventSetup('gp', model);
    const battle = {
      ...battleChoice,
      opponent: { kind: 'open', model: 'evo', mode: 'Sport', parts: DEFAULT_UPGRADE_LOADOUT },
    } as const;
    const race = {
      ...raceChoice('north'),
      format: 'open',
      count: 8,
      opponents: ['r32', 'ff_compact', 'idr', 'gc8', 'gt2', 'one', 'evo6'],
    } as const;
    expect(writeEntry(player, battle)).toBe(true);
    expect(writeEntry(eventSetup('north', model), race)).toBe(true);
    expect(readEntry('battle')).toEqual({ setup: player, contest: battle });
    const saved = readEntry('race')!;
    expect(selectedCar(saved.setup)).toBe(model);
    expect(saved.contest).toEqual(race);
    const field = lineUp(saved.setup, race);
    expect(field.map((c) => c.model)).toEqual([model, ...race.opponents]);
    expect(sharedLimit(field)).toBe(5);
    expect(classPool('north', 'Pro', model)).not.toContain(model);
    expect(readSetup()).toEqual(solo);
  }
  expect(records.size).toBe(3);
});

it('never promotes damaged selections to fixed rival, extra laps or a different car', () => {
  const setup = eventSetup('gp', 'r32');
  const key = 'drive-lets-drive:circuit:battle:v1';
  const opponent = { kind: 'random', seed: 0 } as const;
  writeEntry(setup, { ...battleChoice, opponent });
  expect(readEntry('battle')?.contest).toEqual({ ...battleChoice, opponent });
  records.set(
    key,
    JSON.stringify({ car: 'r32', setup, field: { kind: 'open', model: 'bad', rival: 2 } }),
  );
  expect(readEntry('battle')?.contest).toEqual(battleChoice);
  records.set(key, JSON.stringify({ car: 'evo', setup, field: {} }));
  expect(readEntry('battle')).toBeNull();
  records.set(
    'drive-lets-drive:circuit:race:v1',
    JSON.stringify({
      car: 'r32',
      setup,
      field: { count: 8, format: 'open', laps: 99, opponents: ['idr', 'bad'] },
    }),
  );
  expect(readEntry('race')?.contest).toEqual(raceChoice('gp'));
});

it('keeps the five official rivals on the assigned car even when a donor chassis matches', async () => {
  for (const [i, rival] of rivals.entries()) {
    const { id, model } = rival;
    const course = readTrack(id),
      route = battleRoutes(id, index[id])[rival.route]!;
    const spec = mountainPreset(model);
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(course, battleGrid(course, route)),
      presetId: spec.id,
      seed: 71,
      drivingMode: 'Sport',
    });
    try {
      const enter = (preset: typeof spec) =>
        new Battle(sim, course, route, preset, 'Sport', rivalDuel(i, 1), 71);
      for (const other of fleet) {
        const candidate = mountainPreset(other);
        if (other !== model && candidate.id === spec.id)
          expect(() => enter(candidate)).toThrow('Invalid rival event');
      }
      const game = enter(spec);
      expect(game.field.cars.map((c) => carId(c.spec))).toEqual([model, model]);
    } finally {
      sim.dispose();
    }
  }
});

it('uses the same stock car in both formats when the measured class has no other models', () => {
  for (const model of ['idr', 'evo'] as const) {
    const s = eventSetup('north', model);
    expect(classPool(s.id, 'Pro', model)).toHaveLength(0);
    expect(opponentModel(s.id, model, { ...battleChoice, opponent: { kind: 'class' } })).toBe(
      model,
    );
    const rivals = lineUp(s, { ...raceChoice(s.id), format: 'class', count: 8 });
    expect(rivals.every((c) => c.model === model)).toBe(true);
  }
});
