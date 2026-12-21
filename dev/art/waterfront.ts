import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { HeadlessSimulation } from '../../src/core';
import { PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { makeInput } from '../headless/scenarios';
import { sourceRevision } from '../headless/revision';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/waterfront';
const before = process.argv.includes('--before');
const seed = 20261219;
const gas = makeInput(1);
const paths: [string, number, number, number, number][] = [
  // Name, x, z, yaw and maximum travel to an unguarded stretch of water.
  ['merge', -741.4473, -415.472, 0, 26],
  ['market', -776, -210, 0, 15],
  ['south', -740, 631, 0, 15],
  ['east-end', -698, 210, 0, 15],
  ['west-bank', -800, 735, -Math.PI / 2, 16],
  ['east-bank', -674, 310, Math.PI / 2, 22],
  ['gate-north', 320, -210, 0, 7],
  ['gate-south', 320, -210, Math.PI, 7],
  ['gate-through', 310, -210, -Math.PI / 2, 0],
];
for (let i = 0; i < 6; i++) paths.push(['dock-' + i, -658, -795 + i * 26, Math.PI / 2, 13]);

async function drive(car: (typeof VEHICLE_PRESET_ORDER)[number]) {
  const sim = await HeadlessSimulation.create({ layout, seed, presetId: car });
  const rows = [];
  try {
    for (const [id, x, z, yaw, limit] of paths) {
      sim.reset(seed);
      sim.teleportToPose(x, z, yaw);
      const v = sim.getSnapshot();
      const revision = sim.getPoseRevision();
      const frames = [];
      let furthest = 0,
        first = 0;
      for (let i = 0; i < 720; i++) {
        sim.step(gas);
        const d = (x - v.position.x) * Math.sin(yaw) + (z - v.position.z) * Math.cos(yaw);
        furthest = Math.max(d, furthest);
        if (!first && v.totalCollisions) first = v.tick;
        if (i % 30 === 29 || v.tick === first)
          frames.push([v.tick, d, v.speedKmh, v.lastImpulseNs, v.position.y, v.uprightDot]);
        // Keep the comparison local, before reaching the next intersection.
        if (id !== 'merge' && d > (limit || 23) + 1) break;
      }
      assert.equal(sim.getPoseRevision(), revision);
      const pass = limit ? first > 0 && furthest < limit : !first && furthest > 23;
      rows.push({ car, id, first, furthest, pass, frames });
      console.log(car, id, first, furthest.toFixed(2), pass);
    }
  } finally {
    sim.dispose();
  }
  return rows;
}

const rows = [];
for (const car of VEHICLE_PRESET_ORDER) rows.push(...(await drive(car)));
mkdirSync(dir, { recursive: true });
const results = { seed, revision: sourceRevision(), gas, paths, rows };
writeFileSync(join(dir, 'waterfront.json.gz'), gzipSync(JSON.stringify(results)));
assert.equal(rows.length, 120);
assert(rows.every((r) => r.pass === (!before || r.id === 'gate-through')));
