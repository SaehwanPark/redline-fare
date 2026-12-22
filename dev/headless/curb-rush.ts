import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { CitySimulation } from '../../src/core';
import { PHILLY_GRAPH, PHILLY_CITY_PACK, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { issued } from '../browser/licensed';
import { drive } from './route-driver';
import { makeInput } from './scenarios';

// The original three-minute instrument stopped before the first receipt.
// Keep those failed reports and every frame. Match the 120 Hz positions and
// continue the identical controller to find the actual settlement tick.
const [folder] = process.argv.slice(2);
const path = 'docs/metrics/1.33.0-short-run.json.gz';
const backends = ['default', 'webgl2'];
const original = folder ? undefined : JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));
const runs = backends.map((key) => {
  const summary = folder
    ? JSON.parse(readFileSync(join(folder, key + '.json'), 'utf8'))
    : original[key].summary;
  const csv: string = folder ? readFileSync(join(folder, key + '.csv'), 'utf8') : original[key].csv;
  assert.equal(summary.revision, 'fdf9d8e81a42de52cfb287c72160d1b90b875992');
  assert.equal(summary.backend.endsWith('WebGL2'), key === 'webgl2');
  assert.equal(summary.trips, 0);
  assert.equal(summary.chunks, 11);
  assert.equal(summary.poseChanges, 0);
  assert.equal(summary.stage, 'evening_rush');
  const [header, ...lines] = csv.trim().split('\n');
  assert.equal(header, summary.fields.join(','));
  assert.equal(lines.length, summary.frames);
  const rows = lines.map((s) => s.split(',').map(Number));
  return { key, summary, csv, rows, index: 0 };
});
const sim = await CitySimulation.create({
  layout: PHILLY_WORLD_LAYOUT,
  roadGraph: PHILLY_GRAPH,
  cityPack: PHILLY_CITY_PACK,
  seed: 20261219,
  presetId: 'ff_compact',
  autoCycleTime: true,
  autoTroubles: true,
  timeOfDay: 'midday',
  drivingMode: 'Comfort',
  startingProgression: issued,
});
try {
  assert(sim.spawnCall({ tier: 'standard_vip', autoAccept: false }));
  sim.setTimeOfDay('evening_rush');
  sim.setAutoCycleTime(false);
  const v = sim.getVehicleSnapshot();
  const digest = createHash('sha256');
  const changes = [];
  const sample = new Float64Array(5);
  while (v.tick < 25200 && sim.dispatch.getPhase() !== 'settled') {
    const phase = sim.dispatch.getPhase();
    if (v.tick === 960) assert(sim.acceptOffer());
    const u = v.tick < 960 ? makeInput() : drive(sim);
    sample.set([v.tick, u.throttle, u.brake, u.steer, +u.isDigitalSteer]);
    digest.update(sample);
    sim.step(u);
    if (phase !== sim.dispatch.getPhase()) changes.push([v.tick, sim.dispatch.getPhase()]);
    for (const capture of runs) {
      const row = capture.rows[capture.index];
      if (row && row[0] === v.tick) {
        assert.equal(row[6], v.position.x);
        assert.equal(row[7], v.position.z);
        capture.index++;
      }
    }
  }
  assert.equal(v.tick, 24638);
  assert.equal(sim.getProgression().completedCalls, 1);
  assert.equal(v.totalCollisions, 0);
  assert.equal(sim.sim.getPoseRevision(), 0);
  const result = {
    changes,
    input: digest.digest('hex'),
    report: sim.dispatch.getSnapshot().lastSettlement,
  };
  for (const run of runs) assert.equal(run.index, run.rows.length);
  if (folder) {
    const files = Object.fromEntries(runs.map(({ key, summary, csv }) => [key, { summary, csv }]));
    writeFileSync(path, gzipSync(JSON.stringify({ ...files, result })));
  } else assert.deepEqual(result, original.result);
  console.log(
    runs.map((r) => r.index),
    changes,
    (v.tick - 960) / 120,
  );
} finally {
  sim.dispose();
}
