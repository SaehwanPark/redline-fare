import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PHILLY_GRAPH } from '../../src/data/philly-city';
import { SimEventBus } from '../../src/shared/events';
import { SeededRng } from '../../src/shared/math';
import type { NpcArchetype } from '../../src/shared/phase2-types';
import { TrafficManager, NPC_ARCHETYPE_ORDER } from '../../src/traffic';
import { isolatedTraffic } from './traffic-fixture';

const measure = process.argv.includes('--measure-only');
const scenarios = [
  'wrong-way',
  'cut-in',
  'cross',
  'rear',
  'stop',
  'parallel',
  'away',
  'opposite',
] as const;
type Scenario = (typeof scenarios)[number] | 'direct';
const dir = 'artifacts/conflicts';
mkdirSync(dir, { recursive: true });
function run(kind: NpcArchetype, scenario: Scenario, blocked: boolean, speed = 20, mirror = false) {
  const rng = new SeededRng(20261219);
  const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
  const { place, lane } = isolatedTraffic(
    traffic,
    PHILLY_GRAPH,
    'ew_0_0_0_' + (mirror ? 'r' : 'f'),
  );
  const parked = kind === 'double_parked';
  const npc = place(0, kind, 15, parked ? 0 : 10);
  const other = blocked ? place(1, 'commuter', 15, 10, 1) : null;
  const width = npc.widthM / 2 + 0.92,
    depth = npc.lengthM / 2 + 2.3;
  const log = [];
  let first = Infinity,
    gapAtLight = Infinity,
    minGap = Infinity,
    impact = 0,
    dodge = 0,
    emergency = 0;
  for (let tick = 0; tick < 480; tick++) {
    const t = tick / 120;
    let s = 50 - speed * t,
      lat = 0,
      v = -speed,
      side = 0,
      heading = -1;
    switch (scenario) {
      case 'wrong-way':
        lat = -(width - 0.14);
        break;
      case 'cut-in':
        s = 32 + t * 3;
        lat = Math.max(0, 3.6 - 4 * t);
        v = 3;
        side = lat > 0 ? -4 : 0;
        heading = 1;
        break;
      case 'cross':
        s = 35;
        lat = 16 - 8 * t;
        v = 0;
        side = -8;
        heading = 0;
        break;
      case 'rear':
        s = -7 + 20 * t;
        lat = -(width - 0.14);
        v = 20;
        heading = 1;
        break;
      case 'stop':
        s = 34 + Math.min(t, 0.4) * 10;
        v = t < 0.4 ? 10 : 0;
        heading = 1;
        break;
      case 'parallel':
        s = 10 + t * 15;
        lat = -3.6;
        v = 15;
        heading = 1;
        break;
      case 'away':
        s = 27 + t * 20;
        v = 20;
        heading = 1;
        break;
      case 'opposite':
        lat = -3.6;
        break;
    }
    const before = npc.speedMs;
    traffic['spawnCheckAccumSec'] = 0;
    traffic.step(
      1 / 120,
      tick,
      t,
      rng,
      lane.startX + s * lane.dirX + lat * lane.rightX,
      lane.startZ + s * lane.dirZ + lat * lane.rightZ,
      heading ? heading * lane.dirX : -lane.rightX,
      heading ? heading * lane.dirZ : -lane.rightZ,
      Math.hypot(v, side),
      false,
      v * lane.dirX + side * lane.rightX,
      v * lane.dirZ + side * lane.rightZ,
    );
    const lateral =
      (npc.worldX - lane.startX) * lane.rightX + (npc.worldZ - lane.startZ) * lane.rightZ;
    const gap = Math.abs(s - npc.s) - (heading ? depth : npc.lengthM / 2 + 0.92);
    const edgeGap = Math.abs(lat - lateral) - (heading ? width : npc.widthM / 2 + 2.3);
    const separation = Math.max(gap, edgeGap);
    const accel = (npc.speedMs - before) * 120;
    if (npc.brakeOn && !Number.isFinite(first)) {
      first = t;
      gapAtLight = Math.abs(s - (npc.s - npc.speedMs / 120)) - depth;
    }
    if (accel < -6.9) emergency++;
    dodge = Math.max(dodge, Math.abs(lateral));
    minGap = Math.min(minGap, separation);
    log.push({
      tick,
      ttc: npc.contactSec,
      limit: npc.accelerationLimit,
      accel,
      light: npc.brakeOn,
      gap,
      edgeGap,
      lateral,
      speed: npc.speedMs,
    });
    if (!measure) {
      assert(npc.active && Math.abs(lateral) + npc.widthM / 2 < 1.8);
      if (other)
        assert(
          Math.abs(npc.worldZ - other.worldZ) > (npc.widthM + other.widthM) / 2 ||
            Math.abs(npc.worldX - other.worldX) > (npc.lengthM + other.lengthM) / 2,
        );
      if (parked) assert(npc.speedMs === 0 && npc.s === 15);
    }
    if (separation <= 0) {
      impact = Math.hypot(v - npc.speedMs, side);
      break;
    }
  }
  const name = [kind, scenario, blocked, speed, mirror].join('-');
  writeFileSync(dir + '/' + name + '.json', JSON.stringify(log));
  return { name, first, gapAtLight, minGap, impact, dodge, emergency };
}
const rows = [];
for (const mirror of [false, true]) {
  let prior = 0;
  for (const speed of [0, 10, 20, 30]) {
    const r = run('commuter', 'direct', false, speed, mirror);
    rows.push(r);
    console.log(r);
    if (!measure) {
      assert(r.gapAtLight >= prior - 0.01 && (speed < 20 || r.first <= 0.1));
      assert(r.impact <= [0, 10.1, 20.1, 33][speed / 10]!);
      prior = r.gapAtLight;
    }
  }
}
for (const kind of NPC_ARCHETYPE_ORDER)
  for (const scenario of scenarios)
    for (const blocked of [false, true]) {
      const r = run(kind, scenario, blocked);
      rows.push(r);
      if (r.impact) console.log('contact', r.name, r.impact);
      if (!measure) {
        if (scenario === 'parallel' || scenario === 'away' || scenario === 'opposite')
          assert.equal(r.emergency, 0, r.name);
        if (kind !== 'double_parked') assert.equal(r.impact, 0, r.name);
      }
    }
writeFileSync(dir + '/summary.json', JSON.stringify(rows, null, 2));
