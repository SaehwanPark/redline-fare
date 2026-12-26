import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core/simulation';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import { mountainBattle } from '../../src/mountain-battle';
import { circuitLayout, reverseRoute } from '../../src/shared/circuit/track';
import { eventSetup } from '../../src/shared/circuit/events';
import { circuitPreset, courses } from '../../src/shared/circuit/setup';
import { DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { carId, isCar, isLegend, legends, sports, type CarId } from '../../src/shared/fleet';
import { readTrack } from '../legends/run';

const [id, model, mode, opponent] = process.argv.slice(2);
const course = courses.find((c) => c.id === id);
const mountain = readTrack(course?.id ?? 'haruna');
const track = id === 'up' ? reverseRoute(mountain) : mountain;
const route = { name: 'Full', from: 0, to: track.length };
const seed = 71,
  dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/57c/battle';
mkdirSync(dir, { recursive: true });
assert(isCar(model));
assert(course || id === 'up' || id === 'down');

async function prepare(car: CarId, other: CarId, leader: 0 | 1) {
  if (!course) {
    const duel = { rule: 'classic', leader, opponent: other === car ? null : other } as const;
    return mountainBattle(
      track,
      { uphill: id === 'up', time: 'midday', drill: null, car, duel },
      duel,
      seed,
    );
  }
  const spec = circuitPreset(eventSetup(course.id, car));
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, route)),
    presetId: spec.id,
    seed,
    drivingMode: 'Sport',
  });
  sim.loadPreset(spec, true);
  const game = new Battle(
    sim,
    track,
    route,
    spec,
    'Sport',
    {
      rule: 'classic',
      route: 3,
      level: 'Pro',
      leader,
      opponent:
        car === other
          ? { kind: 'oneMake' }
          : { kind: 'open', mode: 'Sport', model: other, parts: DEFAULT_UPGRADE_LOADOUT },
    },
    seed,
  );
  return { sim, game };
}
async function round(car: CarId, other: CarId, leader: 0 | 1, input?: Float64Array) {
  const { sim, game } = await prepare(car, other, leader);
  try {
    const { judge, field, progress } = game;
    const { cars } = field;
    assert.deepEqual(
      cars.map((c) => carId(c.spec)),
      [car, other],
    );
    assert.deepEqual(
      cars.map((c) => c.state.drivingMode),
      ['Sport', 'Sport'],
    );
    assert.equal(judge.clearance, cars[0]!.spec.halfLengthM + cars[1]!.spec.halfLengthM);
    const pilot = new CircuitDriver(track, seed, 1, undefined, sim.getPreset());
    pilot.reset(leader === 1);
    const tape = input ?? new Float64Array(180000 * 3);
    const history = createHash('sha256'),
      coords = new Float64Array(12);
    const gates: number[][] = [[], []],
      hits: number[] = [];
    const rev = sim.getPoseRevision();
    while (judge.racing && game.ticks * 3 < tape.length) {
      const k = game.ticks * 3,
        u = pilot.input;
      if (input) {
        u.throttle = tape[k]!;
        u.brake = tape[k + 1]!;
        u.steer = tape[k + 2]!;
      } else {
        if (judge.started && progress[0]!.finish < 0) pilot.drive(cars, 0);
        tape[k] = u.throttle;
        tape[k + 1] = u.brake;
        tape[k + 2] = u.steer;
      }
      game.step(u);
      if (cars[0]!.contact.began) hits.push(game.ticks);
      for (let i = 0; i < 2; i++) {
        const c = cars[i]!,
          v = c.state,
          p = progress[i]!,
          g = gates[i]!;
        if (p.gate !== g.length) {
          assert.equal(p.gate, g.length + 1);
          g.push(game.ticks);
        }
        const j = i * 6;
        coords[j] = v.position.x;
        coords[j + 1] = v.position.y;
        coords[j + 2] = v.position.z;
        coords[j + 3] = v.speedMs;
        coords[j + 4] = c.contact.mask;
        coords[j + 5] = v.track?.electric?.energyKWh ?? 0;
        assert(Number.isFinite(p.distance + v.speedMs + v.position.y + coords[j + 5]!));
      }
      history.update(coords);
    }
    assert.equal(sim.getPoseRevision(), rev);
    const finish = progress.map((p) => p.finish),
      faults = progress.map((p) => p.fault);
    const axes = tape.slice(0, game.ticks * 3);
    const row = {
      id,
      car,
      other,
      seed,
      leader,
      ticks: game.ticks,
      decided: judge.decidedAt,
      validPass: judge.validPass,
      decision: judge.decision,
      winner: judge.winner,
      hits,
      gates,
      finish,
      faults,
      history: history.digest('hex'),
      input: createHash('sha256').update(axes).digest('hex'),
    };
    const filename = [id, car, other, leader].join('-');
    if (!input) writeFileSync(dir + '/' + filename + '.f64.gz', gzipSync(axes, { level: 1 }));
    if (judge.racing || progress.some((p) => p.fault || p.finish < 0)) {
      throw Error(
        JSON.stringify({
          ...row,
          gates: gates.map((g) => g.length),
          hits: hits.slice(0, 10),
          s: cars.map((c) => c.loc.s),
          speed: cars.map((c) => c.state.speedKmh),
        }),
      );
    }
    assert(
      progress.every(
        (p) => p.completed === 1 && p.gate === track.gates.length + Number(track.closed),
      ),
    );
    if (judge.winner >= 0) {
      assert.equal(judge.winner, judge.chaser);
      assert(
        judge.decision === 'pass' && judge.validPass && finish[judge.chaser]! < finish[leader]!,
      );
    } else assert.equal(judge.decision, 'swap');
    return { row, axes, filename };
  } finally {
    sim.dispose();
  }
}
const others =
  mode === 'same' ? [model] : opponent ? [opponent] : isLegend(model) ? sports : legends;
for (const other of others)
  for (const leader of [0, 1] as const) {
    assert(isCar(other));
    try {
      const { row, axes, filename } = await round(model, other, leader);
      const replay = await round(model, other, leader, axes);
      assert.deepEqual(replay.row, row);
      writeFileSync(dir + '/' + filename + '.json.gz', gzipSync(JSON.stringify(row)));
      console.log(filename, row.ticks, row.decision, row.hits.length);
    } catch (e) {
      console.error(id, model, other, leader, e);
      process.exitCode = 1;
    }
  }
