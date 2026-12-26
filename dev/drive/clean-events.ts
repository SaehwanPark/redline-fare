import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { HeadlessSimulation } from '../../src/core';
import { CircuitDriver } from '../../src/core/competition/driver';
import { Race } from '../../src/core/competition/race';
import { raceGrid } from '../../src/core/competition/grid';
import { eventSetup } from '../../src/shared/circuit/events';
import { reverseRoute, circuitLayout } from '../../src/shared/circuit/track';
import { readTrack } from '../legends/run';
import { prepareBattle } from './duel-field';
import { mixedField } from './mixed-fields';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/drive/58a',
  seed = 71;
mkdirSync(dir, { recursive: true });
const reference = JSON.parse(
  gunzipSync(readFileSync('docs/data/drive/57c/field.json.gz')).toString(),
);
const rows = [];
const legacy = 'artifacts/drive/57c';
function tape(path: string, digest: string) {
  const raw = gunzipSync(readFileSync(legacy + '/' + path + '.f64.gz'));
  assert.equal(createHash('sha256').update(raw).digest('hex'), digest);
  return new Float64Array(raw.buffer, raw.byteOffset, raw.length / 8);
}
async function round(id: string, leader: 0 | 1, wait: boolean) {
  const car = leader ? 'evo' : 'ae86',
    other = leader ? 'ae86' : 'evo';
  const track =
    id === 'down'
      ? readTrack('haruna')
      : id === 'up'
        ? reverseRoute(readTrack('haruna'))
        : readTrack(id);
  const prior = reference.mixed.find(
    (x: { id: string; car: string; other: string; leader: number }) =>
      x.id === id && x.car === car && x.other === other && x.leader === leader,
  );
  const axes = tape('mixed/' + [id, car, other, leader].join('-'), prior.input);
  const { sim, game } = await prepareBattle(track, seed, car, other, leader);
  try {
    const { judge, field, progress, clean } = game;
    assert(clean);
    const u = field.cars[0]!.driver.input;
    while (judge.racing && game.ticks * 3 < axes.length) {
      const i = game.ticks * 3;
      u.throttle = axes[i]!;
      u.brake = axes[i + 1]!;
      u.steer = axes[i + 2]!;
      game.step(u);
      if (!wait) game.settle(24);
    }
    assert(!judge.racing);
    assert.deepEqual(
      [judge.decision, judge.winner, judge.decidedAt],
      [prior.decision, prior.winner, prior.decided],
    );
    const p = progress[0]!;
    assert.equal(p.finish, prior.finish[0]);
    assert.equal(clean.completed, 1);
    assert.equal(clean.clean, 1, JSON.stringify({ id, car, leader, clean }));
    assert.equal(clean.lastFinish, Math.ceil(p.finish));
    assert(Math.abs(clean.lastSeconds - (p.finish - p.start) / 120) < 1e-8);
    return {
      id,
      car,
      other,
      leader,
      decision: judge.decision,
      winner: judge.winner,
      clean: clean.clean,
      finish: clean.lastFinish,
      time: clean.lastSeconds,
    };
  } finally {
    sim.dispose();
  }
}

async function race(wait: boolean) {
  const { id, player, config } = mixedField('mix-gp-8');
  const prior = reference.grids.find(
    (r: { id: string; rank: number[] }) => r.id === id && r.rank.length === 8,
  );
  const axes = tape('grids/gp-8', prior.input);
  const track = readTrack(id),
    entries = raceGrid(track, eventSetup(id, player), config);
  const me = entries[0]!;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, me.start),
    presetId: me.preset.id,
    drivingMode: me.mode,
    seed,
  });
  try {
    sim.loadPreset(me.preset, true);
    const game = new Race(sim, track, entries, config.laps, seed),
      u = new CircuitDriver(track, seed).input;
    u.throttle = u.steer = 1;
    while (game.countdown) game.step(u);
    const { clean } = game;
    const finishes = [];
    while (!game.results && game.ticks * 3 < axes.length) {
      const i = game.ticks * 3;
      u.throttle = axes[i]!;
      u.brake = axes[i + 1]!;
      u.steer = axes[i + 2]!;
      game.step(u);
      if (clean.completed !== finishes.length) {
        const j: number = clean.completed,
          line: number = prior.lines[0][j];
        assert.equal(clean.lastFinish, Math.ceil(line));
        assert(Math.abs(clean.lastSeconds - (line - prior.lines[0][j - 1]) / 120) < 1e-8);
        finishes.push({
          tick: clean.lastFinish,
          seconds: clean.lastSeconds,
          reason: clean.lastFault,
        });
      }
    }
    assert.equal(clean.clean, 5);
    assert(game.settling);
    const frozen = JSON.stringify(clean);
    while (game.settling) game.settle(wait ? 1 : 64);
    assert.equal(JSON.stringify(clean), frozen);
    assert.deepEqual([...game.board.rank], prior.rank);
    assert.deepEqual(
      game.progress.map((p) => p.finish),
      prior.finish,
    );
    return { id, laps: config.laps, rank: game.board.rank[0], ticks: game.ticks, finishes };
  } finally {
    sim.dispose();
  }
}
for (const id of ['gp', 'north', 'south', 'down', 'up']) {
  for (const leader of [0, 1] as const) {
    const row = await round(id, leader, true);
    assert.deepEqual(await round(id, leader, false), row);
    console.log(id, row.car, row.decision, row.winner, row.finish);
    rows.push(row);
  }
}
const result = await race(true);
assert.deepEqual(await race(false), result);
console.log(result.id, result.laps, result.rank, result.ticks);
writeFileSync(dir + '/events.json', JSON.stringify({ seed, rows, result }, null, 2) + '\n');
