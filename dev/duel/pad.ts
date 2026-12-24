import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core';
import { Race } from '../../src/core/competition/race';
import { raceGrid } from '../../src/core/competition/grid';
import { raceChoice } from '../../src/shared/circuit/grid';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import { battleRoutes, type BattleSetup } from '../../src/shared/circuit/battle';
import { styles, type Difficulty } from '../../src/shared/circuit/difficulty';
import { circuitLayout } from '../../src/shared/circuit/track';
import { circuitPreset, parseSetup, type Setup } from '../../src/shared/circuit/setup';
import type { RawInputFrame } from '../../src/shared/types';
import index from '../../src/data/generated/circuit-index.json';
import { readTrack } from '../legends/run';

function padReader() {
  let digital = true;
  return (u: RawInputFrame) => {
    const axis = u.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
    u.steer =
      Math.abs(axis) <= 0.12 ? 0 : -Math.sign(axis) * ((Math.abs(axis) - 0.12) / (1 - 0.12));
    if (u.steer) digital = false;
    u.isDigitalSteer = digital;
    if (!u.steer && u.throttle <= 0.05 && u.brake <= 0.05 && !u.handbrake) u.throttle = u.brake = 0;
    return [axis, u.throttle, u.brake, u.handbrake];
  };
}

// Sample a standard pad at the same 60 Hz used by the screen recorder. The
// opponent, staging, crossing times and verdict all come from the game.
export async function battleTape(
  setup: Setup,
  contest: BattleSetup,
  level: Difficulty,
  pace: number,
  stop = Infinity,
  drive?: (game: Battle, u: RawInputFrame) => void,
) {
  const track = readTrack(setup.id);
  const section = battleRoutes(setup.id, index[setup.id])[contest.route]!;
  const spec = circuitPreset(setup);
  const seed = 71;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, section)),
    presetId: spec.id,
    seed,
    drivingMode: setup.mode,
  });
  try {
    sim.loadPreset(spec, true);
    const game = new Battle(sim, track, section, spec, setup.mode, contest, seed);
    const { judge, field, progress } = game;
    const pilot = new CircuitDriver(track, seed, pace, styles[level]);
    pilot.reset(judge.leader === 1);
    const u = { ...pilot.input };
    const frames = [];
    const sample = padReader();
    while (judge.decision === 'running' && game.ticks < stop) {
      if (judge.started) {
        Object.assign(u, pilot.drive(field.cars, 0));
        drive?.(game, u);
      } else {
        u.steer = u.brake = 0;
        u.throttle = 1;
      }
      const pad = sample(u);
      for (let i = 0; i < 2 && judge.decision === 'running'; i++) game.step(u);
      const v = sim.getSnapshot();
      const a = progress[0]!,
        b = progress[1]!;
      frames.push({
        pad,
        tick: game.ticks,
        gear: v.gear,
        cue: v.tireCue,
        speed: v.speedMs,
        player: a.distance,
        opponent: b.distance,
        lateral: field.cars[0]!.loc.lateral,
        pass: judge.validPass,
        inside: a.inside && b.inside,
        kerb: v.wheels.reduce(
          (n, w, i) => n + (w.grounded && w.surface === 'kerb' ? 1 << i : 0),
          0,
        ),
        contacts: v.totalCollisions,
      });
      assert(game.ticks < 120 * 1800);
    }
    return {
      setup,
      contest,
      level,
      pace,
      section,
      frames,
      finish: progress.map((p) => p.finish),
      start: progress.map((p) => p.start),
      decision: judge.decision,
      winner: judge.winner,
    };
  } finally {
    sim.dispose();
  }
}
export type Tape = Awaited<ReturnType<typeof battleTape>>;

// Start on pole in the GP one-make race to hear acceleration, braking and
// downshifts before the first hairpin. Continue long enough to hear the loop.
export async function raceTape(seconds: number, count: 2 | 4 = 4) {
  const track = readTrack('gp'),
    setup = parseSetup({});
  const race = { ...raceChoice('gp'), count, position: 'front' as const };
  const grid = raceGrid(track, setup, race);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, grid[0]!.start),
    presetId: setup.car,
    drivingMode: setup.mode,
    seed: race.seed,
  });
  try {
    sim.loadPreset(grid[0]!.preset, true);
    const game = new Race(sim, track, grid, race.laps, race.seed);
    const pilot = new CircuitDriver(track, 71, 1.02, styles.Expert);
    const sample = padReader();
    const u = { ...pilot.input, throttle: 1 };
    const frames = [];
    for (let i = 0; i < seconds * 60 + 2; i++) {
      if (!game.countdown) Object.assign(u, pilot.drive(game.field.cars, 0));
      const pad = sample(u);
      game.step(u);
      game.step(u);
      const v = sim.getSnapshot();
      assert(!game.over && !v.totalCollisions);
      frames.push({ pad, tick: game.ticks, speed: v.speedMs });
    }
    return frames.slice(2);
  } finally {
    sim.dispose();
  }
}
