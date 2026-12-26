import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { raceGrid } from '../../src/core/competition/grid';
import { CircuitDriver } from '../../src/core/competition/driver';
import { eventSetup } from '../../src/shared/circuit/events';
import { parseTrack, reverseRoute } from '../../src/shared/circuit/track';
import { smoothstep } from '../../src/shared/math';
import { parseProgressionState } from '../../src/shared/progression';
import { previousId } from '../../src/shared/storage-keys';
import { record } from '../browser/keyboard';
import { runRace } from '../competition/race-run';
import { build, folder, hash, verifiedSite } from '../mountain/site';
import { prepareBattle } from './duel-field';
import { mixedField } from './mixed-fields';

const { manifest } = verifiedSite();
function course(id: string) {
  return parseTrack(JSON.parse(readFileSync(join(build, 'circuits', id + '.json'), 'utf8')), id);
}
const road = course('haruna');
const seed = 71;
function write(name: string, controls: Float64Array) {
  const data = Buffer.from(controls.buffer, controls.byteOffset, controls.byteLength);
  writeFileSync(join(folder, name + '.f64.gz'), gzipSync(data));
  return hash(data);
}

// A separate target line for the player's steering on the first straight.
// The speed planner sees the original road. The opponent, wheels, gates,
// judge and both body poses are left entirely to the shipping simulation.
async function pass(up: boolean, tape?: Float64Array) {
  const track = up ? reverseRoute(road) : road;
  const route = up ? 'up' : 'down';
  const { sim, game } = await prepareBattle(track, seed, 'evo', 'ff_compact', 1);
  try {
    const { field, judge, progress, clean } = game;
    const me = field.cars[0]!,
      other = field.cars[1]!,
      solo = [me];
    const from = up ? 187 : 0,
      to = up ? 265 : 130;
    const targets = {
      ...track,
      points: track.points.map((p) => {
        const offset = 2.22 * smoothstep(from, from + 24, p.s) * (1 - smoothstep(to, to + 33, p.s));
        return { ...p, x: p.x + p.rx * offset, z: p.z + p.rz * offset };
      }),
    };
    const approach = new CircuitDriver(track, seed, 1, undefined, me.spec);
    approach.reset(true);
    const pace = new CircuitDriver(track, seed, 1, undefined, me.spec);
    const aim = new CircuitDriver(targets, seed, 1, undefined, me.spec);
    const raw = pace.input;
    const controls = tape ?? new Float64Array(3 * 90000);
    const gates: number[][] = [[], []];
    const revision = sim.getPoseRevision();
    let start = 0,
      cross = 0,
      valid = 0,
      clear = 0,
      closest = Infinity;
    while (judge.racing) {
      const i = 3 * game.ticks;
      assert(i + 2 < controls.length);
      if (!tape) {
        const s = me.loc.s;
        const u = s < from - 9 ? approach.drive(field.cars, 0) : pace.drive(solo, 0);
        controls[i] = judge.started ? u.throttle : 1;
        controls[i + 1] = u.brake;
        controls[i + 2] = s >= from - 9 && s <= to + 40 ? aim.drive(solo, 0).steer : u.steer;
      }
      raw.throttle = controls[i]!;
      raw.brake = controls[i + 1]!;
      raw.steer = controls[i + 2]!;
      game.step(raw);
      assert.equal(sim.getPoseRevision(), revision);
      assert(!judge.contact && !progress.some((p) => p.fault), 'Contact or fault at ' + game.ticks);
      for (const [j, p] of progress.entries()) {
        if (p.gate !== gates[j]!.length) gates[j]!.push(game.ticks);
        assert.equal(p.gate, gates[j]!.length);
      }
      if (!judge.started) continue;
      start ||= game.ticks;
      const gain = progress[0]!.distance - progress[1]!.distance;
      // Progress freezes at each finish even after that car leaves the road.
      if (progress[0]!.finish < 0 && Math.abs(gain) < judge.clearance)
        closest = Math.min(closest, Math.abs(me.loc.lateral - other.loc.lateral));
      if (gain >= 0) cross ||= game.ticks;
      if (gain > judge.clearance) clear ||= game.ticks;
      if (judge.validPass) valid ||= game.ticks;
      if (valid) assert(judge.validPass);
    }
    assert.equal(judge.winner, 0);
    assert.equal(judge.decision, 'pass');
    assert(start < cross && cross < clear && clear < valid);
    assert.equal(valid - clear + 1, 120);
    assert.equal(clean?.clean, 1);
    assert.equal(judge.decidedAt, Math.ceil(progress[0]!.finish));
    assert(progress[1]!.finish > progress[0]!.finish);
    assert(Number.isFinite(closest) && closest > me.spec.halfWidthM + other.spec.halfWidthM);
    const input = controls.subarray(0, game.ticks * 3);
    const report = {
      route,
      seed,
      start,
      cross,
      clear,
      valid,
      closest,
      gates,
      finish: progress.map((p) => p.finish),
      winner: judge.winner,
      decision: judge.decision,
      decided: judge.decidedAt,
      ticks: game.ticks,
      seconds: clean.lastSeconds,
      input: hash(Buffer.from(input.buffer, 0, input.byteLength)),
    };
    return { report, input };
  } finally {
    sim.dispose();
  }
}

const fixture = JSON.parse(
  gunzipSync(readFileSync('docs/data/drive/61a/saves.json.gz')).toString(),
)[2];
const initial = parseProgressionState(JSON.parse(fixture.storage[previousId + ':progression:v1']));
assert(initial);
const city = await record(true, 0, initial, 1);
assert.deepEqual(city, await record(true, 0, initial, 1));
console.log('city', city.frames.length, city.trips[0]!.progression.wallet);
const { id, player, config, roster } = mixedField('mix-gp-8');
const track = course(id);
const entries = raceGrid(track, eventSetup(id, player), { ...config, laps: 1 });
const options = { track, entries, laps: 1, seed, useCarProfile: true };
const race = await runRace(options);
assert.deepEqual(race.report, (await runRace(options, race.controls)).report);
assert.equal(write('race', race.controls), race.report.input);
console.log('race', race.report.ticks, race.report.rank);
const duels = [];
for (const up of [false, true]) {
  const { report, input } = await pass(up);
  assert.deepEqual(report, (await pass(up, input)).report);
  assert.equal(write(report.route, input), report.input);
  console.log(report.route, report.valid, report.decided, report.ticks, report.finish);
  duels.push(report);
}
export type Inputs = {
  zip: string;
  city: typeof city;
  roster: typeof roster;
  race: typeof race.report;
  duels: typeof duels;
};
const evidence: Inputs = { zip: manifest.zip, city, roster, race: race.report, duels };
writeFileSync(join(folder, 'inputs.json.gz'), gzipSync(JSON.stringify(evidence)));
