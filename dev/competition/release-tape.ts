import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HeadlessSimulation } from '../../src/core';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import { CircuitField, stationBefore } from '../../src/core/competition/field';
import { raceGrid } from '../../src/core/competition/grid';
import { Race } from '../../src/core/competition/race';
import { battleRoutes, defaultBattle } from '../../src/shared/circuit/battle';
import { raceChoice, type RaceSetup } from '../../src/shared/circuit/grid';
import { circuitPreset, parseSetup, type CourseId } from '../../src/shared/circuit/setup';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import index from '../../src/data/generated/circuit-index.json';

export type EventKind = 'race' | 'battle' | 'live';
const seed = 71;
const model = 'rr_classic';

// Run the full layout. A decided battle ends the tape so the tab can
// immediately start a fresh match and omit the next rolling entry.
export async function competitionTape(
  site: string,
  id: CourseId,
  kind: EventKind,
  seconds: number,
  count: RaceSetup['count'] = 8,
) {
  const track = parseTrack(
    JSON.parse(readFileSync(join(site, 'circuits', id + '.json'), 'utf8')),
    id,
  );
  const setup = parseSetup({ id, car: model, mode: 'Sport' });
  const preset = circuitPreset(setup);
  const config = raceChoice(id);
  config.count = count;
  if (seconds > 180) config.laps = 5;
  const grid = raceGrid(track, setup, config);
  const duel = { ...defaultBattle, route: 3 };
  const section = battleRoutes(id, index[id])[duel.route]!;
  const start =
    kind === 'race'
      ? grid[0]!.start
      : kind === 'battle'
        ? battleGrid(track, section)
        : stationBefore(track, 125);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: preset.id,
    drivingMode: 'Sport',
    seed,
  });
  try {
    sim.loadPreset(preset, true);
    const game =
      kind === 'race'
        ? new Race(sim, track, grid, config.laps, seed)
        : kind === 'battle'
          ? new Battle(sim, track, section, preset, 'Sport', duel, seed)
          : new CircuitField(
              sim,
              track,
              [start, stationBefore(track, 110)].map((start) => ({
                start,
                preset,
                mode: 'Sport',
              })),
              seed,
            );
    const cars = game instanceof CircuitField ? game.cars : game.field.cars;
    const player = cars[0]!;
    const pilot = new CircuitDriver(track, seed);
    pilot.reset(kind === 'battle');
    const initial = cars.map((c) => c.state.tick);
    const stride = 11 + cars.length - 1;
    const length = (seconds + 3) * 120;
    const data = new Float64Array((length + 1200) * stride);
    let n = 0,
      warmup = 0;
    while (n < length + warmup) {
      const active =
        game instanceof Race ? !game.countdown : !(game instanceof Battle) || game.judge.started;
      const u = active ? pilot.drive(cars, 0) : pilot.input;
      if (!active) {
        assert(++warmup < 1200);
        u.throttle = 1;
      }
      const i = stride * n;
      data[i] = u.throttle;
      data[i + 1] = u.brake;
      data[i + 2] = u.steer;
      game.step(u);
      const { state } = player;
      const { position: p, rotation: q } = state;
      data[i + 3] = state.tick;
      data[i + 4] = p.x;
      data[i + 5] = p.y;
      data[i + 6] = p.z;
      data[i + 7] = q.x;
      data[i + 8] = q.y;
      data[i + 9] = q.z;
      data[i + 10] = q.w;
      for (let j = 1; j < cars.length; j++) {
        const c = cars[j]!;
        assert.equal(c.state.tick - initial[j]!, state.tick - initial[0]!);
        data[i + 10 + j] = c.loc.s;
      }
      n++;
      if (game instanceof Battle && game.results) {
        assert.equal(game.judge.decision, 'pass');
        assert(game.judge.validPass && game.progress.every((p) => p.finish >= 0));
        break;
      }
      if (!(game instanceof CircuitField))
        assert(!game.results && (game instanceof Race || game.judge.decision === 'running'));
    }
    assert.equal(sim.getPoseRevision(), 0);
    if (!(game instanceof CircuitField)) assert(game.progress.every((c) => !c.fault));
    const bytes = Buffer.from(data.buffer, 0, n * stride * 8);
    return {
      id,
      kind,
      model,
      seconds,
      seed,
      warmup,
      stride,
      initial,
      finish: game instanceof Battle && game.results ? n : 0,
      laps: kind === 'race' ? config.laps : 1,
      digest: createHash('sha256').update(bytes).digest('hex'),
      data: bytes.toString('base64'),
    };
  } finally {
    sim.dispose();
  }
}
export type CompetitionTape = Awaited<ReturnType<typeof competitionTape>>;
