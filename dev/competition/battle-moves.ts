import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { Battle, battleGrid } from '../../src/core/competition/battle';
import { CircuitDriver } from '../../src/core/competition/driver';
import { battleRoutes } from '../../src/shared/circuit/battle';
import { circuitLayout } from '../../src/shared/circuit/track';
import { circuitPreset, parseSetup, courses, type CourseId } from '../../src/shared/circuit/setup';
import index from '../../src/data/generated/circuit-index.json';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';

const seed = 71,
  spec = circuitPreset(parseSetup({}));
const out = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/29/moves';
mkdirSync(out, { recursive: true });
async function drive(
  id: CourseId,
  leader: 0 | 1,
  slow: boolean,
  rule: 'classic' | 'breakaway',
  tape?: Float64Array,
) {
  const track = readTrack(id),
    route = battleRoutes(id, index[id])[0]!;
  const start = battleGrid(track, route);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    seed,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(spec, true);
    const game = new Battle(sim, track, route, spec, 'Sport', { leader, rule, route: 0 }, seed);
    const { judge, field, progress } = game;
    const a = field.cars[0]!,
      b = field.cars[1]!;
    const driver = new CircuitDriver(track, seed, 1.13);
    driver.reset(true);
    const axes = tape ?? new Float64Array(3 * 120 * 650);
    let i = 0,
      clear = 0,
      firstPass = -1;
    const contacts: number[] = [],
      log: number[][] = [],
      changes: number[][] = [];
    let front = leader;
    while (judge.decision === 'running' && i < axes.length) {
      const u = driver.input;
      if (!tape) {
        if (slow) driver.roll(a, 12);
        else driver.drive(field.cars, 0);
        axes[i] = u.throttle;
        axes[i + 1] = u.brake;
        axes[i + 2] = u.steer;
      } else {
        u.throttle = axes[i]!;
        u.brake = axes[i + 1]!;
        u.steer = axes[i + 2]!;
      }
      i += 3;
      const ga = progress[0]!.gate,
        gb = progress[1]!.gate;
      game.step(u);
      if (a.contact.began) contacts.push(game.ticks);
      if (ga !== progress[0]!.gate || gb !== progress[1]!.gate)
        log.push([game.ticks, progress[0]!.gate, progress[1]!.gate]);
      const first = progress[0]!.distance > progress[1]!.distance ? 0 : 1;
      if (front !== first) {
        front = first;
        changes.push([game.ticks, front]);
      }
      if (
        judge.started &&
        progress[judge.chaser]!.distance - progress[leader]!.distance > 2 * spec.halfLengthM &&
        progress.every((p) => p.inside) &&
        !a.contact.mask
      )
        clear++;
      else clear = 0;
      if (judge.validPass && firstPass < 0) {
        firstPass = game.ticks;
        assert.equal(clear, 120);
        assert(!judge.over && progress.every((p) => p.finish < 0));
      }
      if (progress.some((p) => p.finish < 0)) assert.equal(judge.decision, 'running');
      assert(
        Number.isFinite(
          a.state.speedMs + b.state.speedMs + progress[0]!.distance + progress[1]!.distance,
        ),
      );
    }
    assert.equal(sim.getPoseRevision(), 0);
    assert.deepEqual(contacts, []);
    assert(progress.every((p) => p.finish > 0));
    assert.equal(game.ticks, Math.ceil(Math.max(progress[0]!.finish, progress[1]!.finish)));
    if (slow && leader === 1) {
      assert.equal(judge.decision, rule === 'classic' ? 'swap' : 'breakaway');
      assert(progress[0]!.finish - progress[1]!.finish >= 360);
    } else {
      assert.equal(judge.winner, 1 - leader);
      assert.equal(judge.decision, 'pass');
      assert(firstPass > 0 && firstPass < progress[1 - leader]!.finish);
      assert(progress[1 - leader]!.finish < progress[leader]!.finish);
      assert.equal(judge.held, 120);
    }
    const controls = axes.subarray(0, i);
    return {
      controls,
      report: {
        id,
        leader,
        rule,
        slow,
        seed,
        contacts,
        log,
        changes,
        firstPass,
        finish: progress.map((p) => p.finish),
        ticks: game.ticks,
        decision: judge.decision,
        winner: judge.winner,
        hash: createHash('sha256').update(controls).digest('hex'),
      },
    };
  } finally {
    sim.dispose();
  }
}
const reports: Awaited<ReturnType<typeof drive>>['report'][] = [];
for (const { id } of courses) {
  for (const [leader, slow, rule] of [
    [0, true, 'classic'],
    [1, false, 'classic'],
    [0, true, 'breakaway'],
    [1, false, 'breakaway'],
    [1, true, 'classic'],
    [1, true, 'breakaway'],
  ] as const) {
    const first = await drive(id, leader, slow, rule);
    assert.deepEqual((await drive(id, leader, slow, rule, first.controls)).report, first.report);
    console.log(id, leader, rule, first.report.decision, first.report.ticks);
    reports.push(first.report);
  }
  const a = reports.at(-2)!,
    b = reports.at(-1)!;
  assert.equal(b.ticks, a.ticks);
  assert.deepEqual(a.finish, b.finish);
}
writeFileSync(out + '/moves.json', JSON.stringify({ revision: sourceRevision(), reports }));
