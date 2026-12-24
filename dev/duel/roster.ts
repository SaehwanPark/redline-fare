import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { HeadlessSimulation } from '../../src/core';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import { battleRoutes, type BattleSetup, type Opponent } from '../../src/shared/circuit/battle';
import { styles, levels } from '../../src/shared/circuit/difficulty';
import { circuitLayout } from '../../src/shared/circuit/track';
import { circuitPreset, parseSetup, type Setup } from '../../src/shared/circuit/setup';
import { DEFAULT_UPGRADE_LOADOUT } from '../../src/shared/upgrades';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';
import index from '../../src/data/generated/circuit-index.json';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/duel/35';
const track = readTrack('gp'),
  section = battleRoutes('gp', index.gp)[1]!;
const road = parseSetup({
  mode: 'Comfort',
  parts: { suspension: 1, turbo: 2, tires: 1, brakes: 0 },
});
const prototype = parseSetup({ group: 'legends', legend: 'evo' });
const pairs: [Setup, Opponent][] = [
  [road, { kind: 'oneMake' }],
  [road, { kind: 'class' }],
  [
    road,
    {
      kind: 'open',
      model: 'fr_grand',
      mode: 'Sport',
      parts: { suspension: 2, turbo: 0, tires: 2, brakes: 1 },
    },
  ],
  [prototype, { kind: 'open', model: 'idr', mode: 'Sport', parts: DEFAULT_UPGRADE_LOADOUT }],
  [prototype, { kind: 'random', seed: 14625 }],
];

async function run(s: Setup, setup: BattleSetup, tape?: Float64Array) {
  const preset = circuitPreset(s);
  const seed = setup.opponent?.kind === 'random' ? setup.opponent.seed : 71;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, battleGrid(track, section)),
    seed,
    drivingMode: s.mode,
  });
  try {
    sim.loadPreset(preset, true);
    const game = new Battle(sim, track, section, preset, s.mode, setup, seed);
    const { field, progress, judge } = game;
    const level = setup.level!;
    assert.equal(field.cars[1]!.driver.style, styles[level]);
    const spec = () =>
      field.entries.map(({ preset: p, mode }, i) => {
        assert.equal(mode, field.cars[i]!.state.drivingMode);
        return {
          model: p.track?.model ?? p.id,
          mode,
          half: p.halfLengthM,
          spring: p.suspension.springRateNm,
          torque: p.drivetrain.peakTorqueNm,
          mu: p.tire.peakMu,
          brake: p.brakeForceMaxN,
        };
      });
    const cars = spec();
    assert.equal(judge.clearance, cars[0]!.half + cars[1]!.half);
    assert.deepEqual(sim.getPreset(), field.entries[0]!.preset);
    const pilot = new CircuitDriver(track, seed, 1, styles[level]);
    pilot.reset(judge.leader === 1);
    const hash = createHash('sha256');
    const xyz = new Float64Array(10);
    const axes = tape ?? new Float64Array(3 * 120 * 180);
    let n = 0,
      hits = 0;
    while (judge.decision === 'running' && n < axes.length) {
      const u = pilot.input;
      if (tape) {
        u.steer = axes[n]!;
        u.throttle = axes[n + 1]!;
        u.brake = axes[n + 2]!;
      } else {
        if (judge.started) pilot.drive(field.cars, 0);
        axes.set([u.steer, u.throttle, u.brake], n);
      }
      n += 3;
      game.step(u);
      for (let i = 0; i < 2; i++) {
        const c = field.cars[i]!,
          v = c.state;
        assert(Number.isFinite(c.loc.s + c.loc.height + v.speedMs));
        xyz.set([v.position.x, v.position.y, v.position.z, v.speedMs, c.contact.mask], 5 * i);
      }
      if (field.cars[0]!.contact.began) hits++;
      hash.update(xyz);
    }
    assert.equal(sim.getPoseRevision(), 0);
    assert(progress.every((p) => p.finish > 0 && !p.fault));
    assert.equal(hits, 0);
    const report = {
      seed,
      level,
      leader: setup.leader,
      opponent: setup.opponent,
      cars,
      clearance: judge.clearance,
      hits,
      start: progress.map((p) => p.start),
      finish: progress.map((p) => p.finish),
      verdict: judge.decision,
      history: hash.digest('hex'),
      input: createHash('sha256').update(axes.subarray(0, n)).digest('hex'),
    };
    if (judge.decision === 'swap') {
      for (let i = 0; i < 150; i++) game.step(pilot.input);
      assert.equal(judge.leader, 1 - setup.leader);
      assert.equal(judge.round, 2);
      assert.deepEqual(spec(), cars);
      assert(field.cars.every((c, i) => c.state.tick === (i === judge.leader ? 120 : 0)));
    }
    game.restart();
    assert.equal(judge.leader, setup.leader);
    assert.deepEqual(spec(), cars);
    return { report, tape: axes.subarray(0, n) };
  } finally {
    sim.dispose();
  }
}

const rows = [];
for (const [s, opponent] of pairs) {
  for (const level of levels)
    for (const leader of [0, 1] as const) {
      const setup: BattleSetup = { opponent, level, leader, rule: 'classic', route: 1 };
      const { report, tape } = await run(s, setup);
      assert.deepEqual((await run(s, setup, tape)).report, report);
      console.log(
        opponent.kind,
        report.cars[1]!.model,
        level,
        leader,
        report.verdict,
        report.hits,
        report.finish.map(Math.ceil),
      );
      rows.push(report);
    }
}
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/roster.json', JSON.stringify({ revision: sourceRevision(), rows }));
