import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { circuitLayout, type Track } from '../../src/shared/circuit/track';
import { HeadlessSimulation } from '../../src/core';
import { CircuitField, stationBefore } from '../../src/core/competition/field';
import { courses } from '../../src/shared/circuit/setup';
import {
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
  type VehiclePreset,
} from '../../src/shared/presets';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import { sourceRevision } from '../headless/revision';
import { readTrack } from '../legends/run';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/31';
const seed = 71;
async function collide(track: Track, rear: VehiclePreset, front: VehiclePreset) {
  const start = stationBefore(track, 150);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: rear.id,
    drivingMode: 'Sport',
    seed,
  });
  try {
    sim.loadPreset(rear, true);
    const field = new CircuitField(
      sim,
      track,
      [
        { start, preset: rear, mode: 'Sport', speed: 27 },
        { start: start + 2, preset: front, mode: 'Sport', speed: 7 },
      ],
      seed,
    );
    const a = field.cars[0]!,
      b = field.cars[1]!;
    const opening = b.loc.s - a.loc.s - rear.halfLengthM - front.halfLengthM;
    assert(opening > 0);
    const log = [];
    for (let t = 1; t <= 180; t++) {
      field.step(a.driver.roll(a, 27));
      assert.equal(!!a.contact.began, !!b.contact.began);
      assert.equal(!!a.contact.mask, !!b.contact.mask);
      if (a.contact.began) {
        assert.deepEqual([a.contact.began, b.contact.began], [2, 1]);
        const impulse = a.state.lastImpulseNs;
        assert(impulse > 0 && impulse === b.state.lastImpulseNs);
        log.push([t, impulse, a.state.speedMs, b.state.speedMs]);
      }
      assert.equal(a.state.tick, t);
      assert.equal(b.state.tick, t);
      assert(Number.isFinite(a.loc.s + b.loc.s + a.state.speedMs + b.state.speedMs));
    }
    assert.equal(sim.getPoseRevision(), 0);
    assert(log.length > 0);
    return {
      id: track.id,
      rear: rear.track?.model ?? rear.id,
      front: front.track?.model ?? front.id,
      opening,
      log,
    };
  } finally {
    sim.dispose();
  }
}
const rows = [];
for (const { id } of courses) {
  const track = readTrack(id);
  for (const road of VEHICLE_PRESET_ORDER)
    for (const legend of legends) {
      const a = VEHICLE_PRESETS[road],
        b = legendPreset(legend);
      for (const [rear, front] of [
        [a, b],
        [b, a],
      ] as const) {
        const test = await collide(track, rear, front);
        assert.deepEqual(await collide(track, rear, front), test);
        rows.push(test);
      }
    }
  console.log(id, rows.length);
}
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/mixed.json', JSON.stringify({ revision: sourceRevision(), seed, rows }));
