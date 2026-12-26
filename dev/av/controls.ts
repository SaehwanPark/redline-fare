// Generate only on the 1.84.1 checkout. Later builds replay the frozen
// prefixes, never the output of their own driver.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core';
import { CircuitDriver } from '../../src/core/competition/driver';
import { raceGrid } from '../../src/core/competition/grid';
import { Race } from '../../src/core/competition/race';
import { eventSetup } from '../../src/shared/circuit/events';
import { raceChoice } from '../../src/shared/circuit/grid';
import { circuitLayout, parseTrack } from '../../src/shared/circuit/track';
import { build, folder, verifiedSite, hash } from '../mountain/site';
import type { Inputs } from '../drive/candidate-inputs';

const { manifest } = verifiedSite();
const load = (file: string) => gunzipSync(readFileSync(file));
const input: Inputs = JSON.parse(load('docs/data/drive/62a/inputs.json.gz').toString());
assert.equal(input.zip, manifest.zip);
const root = 'docs/data/av/63a';
function save(name: string, data: Buffer) {
  writeFileSync(join(root, name + '.gz'), gzipSync(data, { level: 9 }));
  console.log(name, data.byteLength, hash(data));
}
for (const [name, source, ticks, digest] of [
  ['gp', 'race', 2700, input.race.input],
  ['down', 'down', 960, input.duels[0]!.input],
  ['up', 'up', 2520, input.duels[1]!.input],
] as const) {
  const tape = load(join(folder, source + '.f64.gz'));
  assert.equal(hash(tape), digest);
  save(name + '.f64', tape.subarray(0, ticks * 24));
}

for (const id of ['south', 'north'] as const) {
  const track = parseTrack(
    JSON.parse(readFileSync(join(build, 'circuits', id + '.json'), 'utf8')),
    id,
  );
  const entries = raceGrid(track, eventSetup(id, 'r32'), {
    ...raceChoice(id),
    count: 2,
    laps: 1,
    format: 'open',
    opponents: ['ff_compact'],
  });
  const me = entries[0]!;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, me.start),
    presetId: me.preset.id,
    drivingMode: me.mode,
    seed: 71,
  });
  try {
    sim.loadPreset(me.preset, true);
    const game = new Race(sim, track, entries, 1, 71);
    const pilot = new CircuitDriver(track, 71, me.pace, me.style, me.preset);
    const line = new CircuitDriver(
      {
        ...track,
        points: track.points.map((p) => ({ ...p, x: p.x + 2.5 * p.rx, z: p.z + 2.5 * p.rz })),
      },
      71,
      me.pace,
      me.style,
      me.preset,
    );
    while (game.countdown) game.step(pilot.input);
    const axes = new Float64Array(3 * 7200);
    let pass = 0;
    let rank = game.board.rank[0];
    while (game.ticks < 7200) {
      const field = id === 'south' ? game.field.cars.slice(0, 1) : game.field.cars;
      const u = pilot.drive(field, 0);
      if (id === 'south' && (!pass || game.ticks < pass + 110))
        u.steer = line.drive(field, 0).steer;
      axes.set([u.throttle, u.brake, u.steer], game.ticks * 3);
      game.step(u);
      const own = game.progress[0]!;
      assert(!own.fault && !game.over);
      if (rank !== game.board.rank[0]) {
        rank = game.board.rank[0];
        console.log(id, 'rank', game.ticks, rank, own.distance);
        if (rank === 1) pass ||= game.ticks;
      }
      if (game.field.cars[0]!.contact.began) console.log(id, 'contact', game.ticks);
      if (game.ticks % 1200 === 0) console.log(id, game.ticks, Math.round(own.distance), own.gate);
    }
    if (id === 'south') assert(pass > 0);
    const length = id === 'south' ? Math.ceil((pass + 240) / 120) * 120 : 7200;
    save(id + '.f64', Buffer.from(axes.buffer, 0, length * 24));
  } finally {
    sim.dispose();
  }
}
