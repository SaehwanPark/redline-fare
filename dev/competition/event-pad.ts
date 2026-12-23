import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { Race } from '../../src/core/competition/race';
import { raceGrid } from '../../src/core/competition/grid';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import { battleRoutes } from '../../src/shared/circuit/battle';
import { circuitLayout } from '../../src/shared/circuit/track';
import { circuitPreset, type CourseId } from '../../src/shared/circuit/setup';
import { eventSetup } from '../../src/shared/circuit/events';
import { finishHeat } from '../../src/shared/circuit/championship';
import { rivalDuel, rivals, challengeResult } from '../../src/shared/circuit/rivals';
import { raceChoice, type Model } from '../../src/shared/circuit/grid';
import index from '../../src/data/generated/circuit-index.json';
import { readTrack } from '../legends/run';

const seed = 71;
function axesFor(game: Race | Battle, pace: number) {
  const pilot = new CircuitDriver(game.field.track, seed, pace);
  const u = { ...pilot.input },
    axes: number[] = [];
  let digital = true,
    round = 0;
  while (!game.results) {
    const active = game instanceof Race ? !game.countdown : game.judge.started;
    if (game instanceof Battle && game.judge.round !== round) {
      round = game.judge.round;
      pilot.reset(game.judge.leader === 1);
    }
    if (active) Object.assign(u, pilot.drive(game.field.cars, 0));
    else {
      u.throttle = 1;
      u.steer = u.brake = 0;
    }
    const axis = u.steer ? -Math.sign(u.steer) * (0.12 + 0.88 * Math.abs(u.steer)) : 0;
    u.steer =
      Math.abs(axis) <= 0.12 ? 0 : -Math.sign(axis) * ((Math.abs(axis) - 0.12) / (1 - 0.12));
    if (u.steer) digital = false;
    u.isDigitalSteer = digital;
    if (!u.steer && u.throttle <= 0.05 && u.brake <= 0.05) u.throttle = u.brake = 0;
    axes.push(axis, u.throttle, u.brake);
    for (let i = 0; i < 6 && !game.results; i++) game.step(u);
    assert(axes.length < 20 * 3 * 1800);
  }
  const input = createHash('sha256').update(Float64Array.from(axes)).digest('hex');
  return { axes, input };
}

export async function cupPad(id: CourseId, model: Model) {
  const track = readTrack(id),
    setup = eventSetup(id, model);
  const r = raceChoice(id),
    entries = raceGrid(track, setup, r);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, entries[0]!.start),
    seed,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(entries[0]!.preset, true);
    const game = new Race(sim, track, entries, r.laps, seed);
    const tape = axesFor(game, 1.1);
    assert(!game.progress[0]!.fault, JSON.stringify([id, game.ticks, game.progress[0]!.fault]));
    const pending = game.board.pending;
    while (game.settle(500)) assert(game.ticks < 200000);
    const heat = finishHeat(id, game.board);
    assert(heat.times.every((t) => typeof t === 'number'));
    return { ...tape, heat, pending };
  } finally {
    sim.dispose();
  }
}
export async function rivalPad(i: number, leader: 0 | 1) {
  const { id, model } = rivals[i]!;
  const config = rivalDuel(i, leader);
  const spec = circuitPreset(eventSetup(id, model));
  const route = battleRoutes(id, index[id])[config.route]!;
  const track = readTrack(id);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, route)),
    seed,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(spec, true);
    const game = new Battle(sim, track, route, spec, 'Sport', config, seed);
    const tape = axesFor(game, 1.13);
    const result = challengeResult(game.judge);
    assert.equal(result.winner, 0, JSON.stringify(result));
    return { ...tape, result };
  } finally {
    sim.dispose();
  }
}
