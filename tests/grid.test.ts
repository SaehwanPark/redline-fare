import { describe, it, expect } from 'vitest';
import {
  raceChoice,
  gridSizes,
  positions,
  sameClass,
  models,
  sharedLimit,
  startPlace,
} from '../src/shared/circuit/grid';
import { levels } from '../src/shared/circuit/difficulty';
import { lineUp } from '../src/data/circuit-grid';
import { raceGrid } from '../src/core/competition/grid';
import { oneMake, Race } from '../src/core/competition/race';
import { parseSetup, courses, circuitPreset } from '../src/shared/circuit/setup';
import { isVehicleId } from '../src/shared/presets';
import { readTrack } from '../dev/legends/run';
import { circuitLayout } from '../src/shared/circuit/track';
import { HeadlessSimulation } from '../src/core';
import { makeInput } from '../dev/headless/scenarios';

const gp = readTrack('gp');
const s = parseSetup({ mode: 'Comfort', parts: { tires: 1, turbo: 2, brakes: 0, suspension: 1 } });

describe('race roster and limits', () => {
  it('keeps the original four-car grid and the selected parts and mode', () => {
    const entries = raceGrid(gp, s, raceChoice('gp'));
    const original = oneMake(gp, circuitPreset(s), s.mode);
    expect(
      entries.map(({ mode, preset, start, lateral }) => ({ mode, preset, start, lateral })),
    ).toEqual(original);
    expect(entries.every((e) => e.speed === 0)).toBe(true);
  });
  it('includes the exact five-percent boundary and excludes the next millisecond', () => {
    expect([94.999, 95, 100, 105, 105.001].map((t) => sameClass(t, 100))).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
  });
  it('only selects cars within the measured class for this course and level', () => {
    for (const { id } of courses)
      for (const level of levels)
        for (const m of models) {
          const setup = parseSetup({
            id,
            group: isVehicleId(m) ? 'road' : 'legends',
            car: m,
            legend: m,
          });
          const drivers = lineUp(setup, {
            ...raceChoice(id),
            format: 'class',
            level,
            count: gridSizes.at(-1)!,
          });
          expect(drivers[0]!.model).toBe(m);
          expect(drivers.every((d) => Math.abs(d.median / drivers[0]!.median - 1) <= 0.05)).toBe(
            true,
          );
        }
    const roster = raceGrid(gp, s, { ...raceChoice('gp'), format: 'class' });
    expect(roster[0]!.preset).toEqual(circuitPreset(parseSetup({})));
    expect(roster.every((e) => e.mode === 'Sport')).toBe(true);
    expect(s.parts.turbo).toBe(2);
  });
  it('gives every driver a distinct starting place and repeats a random draw on restart', () => {
    for (const count of gridSizes)
      for (const position of positions) {
        const r = { ...raceChoice('gp'), count, position };
        const field = lineUp(s, r);
        expect(field.map((d) => d.place).sort()).toEqual(
          Array.from({ length: count }, (_, i) => i),
        );
        expect(field[0]!.place).toBe(startPlace(r));
      }
    const r = { ...raceChoice('gp'), position: 'draw' as const };
    expect(new Set(Array.from({ length: 100 }, (_, seed) => startPlace({ ...r, seed }))).size).toBe(
      4,
    );
  });
  it('preserves a custom field including duplicates, validates the shared limit and leaves physics alone', () => {
    const r = {
      ...raceChoice('gp'),
      format: 'open' as const,
      opponents: ['evo', 'idr', 'evo'] as const,
    };
    const drivers = lineUp(s, r);
    expect(drivers.map((d) => d.model)).toEqual([s.car, ...r.opponents]);
    const max = sharedLimit(drivers);
    expect(max).toBe(5);
    for (const laps of [0, max + 1, 0.5, NaN])
      expect(() => raceGrid(gp, s, { ...r, laps })).toThrow(RangeError);
    const first = raceGrid(gp, s, { ...r, laps: 1, level: 'Rookie' });
    const last = raceGrid(gp, s, { ...r, laps: max, level: 'Expert' });
    expect(first.map((e) => e.preset)).toEqual(last.map((e) => e.preset));
    expect(first[0]!.mode).toBe('Comfort');
    expect(first[2]!.mode).toBe('Sport');
    expect(first[1]!.style).not.toEqual(last[1]!.style);
  });
  it('holds rolling speed under automatic control, locks the pedals and restores the grid', async () => {
    const r = { ...raceChoice('gp'), start: 'rolling' as const };
    const entries = raceGrid(gp, s, r);
    const sim = await HeadlessSimulation.create({
      layout: circuitLayout(gp, entries[0]!.start),
      seed: r.seed,
      drivingMode: s.mode,
    });
    try {
      sim.loadPreset(entries[0]!.preset, true);
      const game = new Race(sim, gp, entries, 1, r.seed);
      const input = makeInput(1, 1, 1);
      const start = game.field.cars.map((c) => c.loc.s);
      for (let i = 0; i < 360; i++) game.step(input);
      expect(game.ticks).toBe(0);
      for (const [i, c] of game.field.cars.entries()) {
        expect(c.loc.s - start[i]!).toBeGreaterThan(33);
        expect(c.loc.s).toBeLessThan(gp.length);
        expect(c.state.speedMs).toBeGreaterThan(11);
        expect(game.progress[i]!.gate).toBe(0);
      }
      game.step(input);
      expect(game.ticks).toBe(1);
      game.restart();
      expect(game.field.cars.map((c) => c.loc.s)).toEqual(start);
      expect(game.countdown).toBe(360);
    } finally {
      sim.dispose();
    }
  });
});
