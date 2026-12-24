import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import { battleRoutes } from '../../src/shared/circuit/battle';
import { circuitLayout } from '../../src/shared/circuit/track';
import { circuitPreset, parseSetup, courses } from '../../src/shared/circuit/setup';
import index from '../../src/data/generated/circuit-index.json';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';

const [course, section, role, seedText] = process.argv.slice(2);
const id = courses.find((c) => c.id === course)!.id,
  seed = Number(seedText);
const track = readTrack(id),
  route = battleRoutes(id, index[id])[Number(section)]!;
const marathon = process.argv.includes('--swaps');
const model = marathon || id === 'north' ? 'idr' : id === 'gp' ? 'ff_compact' : 'rr_classic';
const setup = parseSetup({
  id,
  car: model,
  group: model === 'idr' ? 'legends' : 'road',
  legend: model,
});
const spec = circuitPreset(setup);
const start = battleGrid(track, route);
const leader = role === '0' ? 0 : 1;
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/29/battles';
mkdirSync(out, { recursive: true });

async function run(tape?: Float64Array) {
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    seed,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(spec, true);
    const game = new Battle(
      sim,
      track,
      route,
      spec,
      'Sport',
      { leader, rule: 'classic', route: Number(section) },
      seed,
    );
    const { judge, field, progress } = game;
    const driver = new CircuitDriver(track, seed + 32);
    const n = marathon ? 100 : 1;
    const axes =
      tape ?? new Float64Array(n * 3 * 120 * Math.ceil((route.to - route.from) / 10 + 60));
    const history = createHash('sha256'),
      measurements = new Float64Array(12);
    const rounds = [];
    let i = 0;
    const initial = [NaN, NaN];
    for (let round = 1; round <= n; round++) {
      assert.equal(judge.round, round);
      assert.equal(judge.leader, (leader + round - 1) % 2);
      assert(!judge.started && judge.decision === 'running');
      driver.reset();
      const gateLog: number[][] = [],
        contacts: number[] = [],
        changes: number[][] = [];
      const speeds = [0, 0],
        energy = [0, 0];
      let rank = judge.leader,
        both = 0,
        maxStop = 0;
      for (let j = 0; j < 2; j++) {
        const v = field.cars[j]!.state;
        const key = j === judge.leader ? 0 : 1;
        assert.equal(v.tick, key ? 0 : 120);
        energy[j] = v.track?.electric?.energyKWh ?? 0;
        if (round === 1) initial[key] = energy[j]!;
        assert.equal(energy[j], initial[key]);
        assert.equal(v.totalCollisions, 0);
      }
      while (judge.decision === 'running' && i < axes.length) {
        const u = driver.input;
        if (!tape) {
          if (judge.started) driver.drive(field.cars, 0);
          axes[i] = u.throttle;
          axes[i + 1] = u.brake;
          axes[i + 2] = u.steer;
        } else {
          u.throttle = axes[i]!;
          u.brake = axes[i + 1]!;
          u.steer = axes[i + 2]!;
        }
        i += 3;
        const a = progress[0]!.gate,
          b = progress[1]!.gate;
        game.step(u);
        const tick = game.ticks;
        let moving = false;
        for (let j = 0; j < 2; j++) {
          const car = field.cars[j]!,
            v = car.state,
            p = progress[j]!;
          if (p.gate !== (j === 0 ? a : b)) {
            gateLog.push([tick, j, p.gate]);
            if (p.gate === 1) speeds[j] = v.speedMs;
          }
          if (v.speedMs > 0.5) moving = true;
          if (!Number.isFinite(p.distance + v.speedMs + v.position.y) || p.fault)
            throw Error(
              JSON.stringify({
                id,
                section,
                round,
                tick,
                j,
                fault: p.fault,
                distance: p.distance,
                loc: car.loc.s,
                lateral: car.loc.lateral,
                tactic: car.driver.tactic,
              }),
            );
          const k = j * 6;
          measurements[k] = v.position.x;
          measurements[k + 1] = v.position.y;
          measurements[k + 2] = v.position.z;
          measurements[k + 3] = p.distance;
          measurements[k + 4] = car.contact.mask;
          measurements[k + 5] = v.speedMs;
        }
        history.update(measurements);
        if (field.cars[0]!.contact.began) contacts.push(tick);
        both = moving ? 0 : both + 1;
        maxStop = Math.max(maxStop, both);
        const first = progress[0]!.distance > progress[1]!.distance ? 0 : 1;
        if (rank !== first) {
          rank = first;
          changes.push([tick, rank]);
        }
      }
      assert.equal(judge.decision, 'swap');
      assert.equal(judge.winner, -1);
      const times = progress.map((p) => p.start);
      const delta = times[judge.chaser]! - times[judge.leader]!;
      assert(
        Math.abs(delta - 120) < 0.2 &&
          Math.ceil(times[judge.chaser]!) - Math.ceil(times[judge.leader]!) === 120,
      );
      assert(Math.abs(speeds[0]! - speeds[1]!) < 0.01);
      assert(progress.every((p) => p.finish > 0) && maxStop < 1200);
      assert.equal(sim.getPoseRevision(), 0);
      rounds.push({
        round,
        leader: judge.leader,
        times,
        speeds,
        energy,
        delta,
        gateLog,
        contacts,
        changes,
        maxStop,
        finish: progress.map((p) => p.finish),
        ticks: game.ticks,
        result: judge.decision,
      });
      for (let j = 0; j < 150; j++) game.step(driver.input);
      assert.equal(judge.round, round + 1);
      assert(!judge.over && judge.leader !== rounds.at(-1)!.leader);
    }
    judge.concede(0, 'retire');
    assert.equal(judge.winner, 1);
    const controls = axes.subarray(0, i);
    return {
      controls,
      report: {
        id,
        section: Number(section),
        leader,
        seed,
        model,
        rounds,
        after: judge.round,
        retire: judge.winner,
        input: createHash('sha256').update(controls).digest('hex'),
        history: history.digest('hex'),
      },
    };
  } finally {
    sim.dispose();
  }
}
const { controls, report } = await run();
if (!process.argv.includes('--trial')) assert.deepEqual((await run(controls)).report, report);
writeFileSync(
  out + '/' + (marathon ? 'swaps' : [id, section, leader, seed].join('-')) + '.json',
  JSON.stringify({ revision: sourceRevision(), ...report }),
);
console.log(
  report.id,
  report.section,
  report.leader,
  report.seed,
  report.rounds.length,
  report.rounds[0]!.delta,
);
