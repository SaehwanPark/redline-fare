import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PHILLY_GRAPH } from '../../src/data/philly-city';
import { SimEventBus } from '../../src/shared/events';
import { SeededRng } from '../../src/shared/math';
import { createNpcRenderBuffer } from '../../src/shared/phase2-types';
import { TrafficManager } from '../../src/traffic';
import { behindBuilding } from '../blocked-car';
import { checkInitialTraffic } from './traffic-starts';

const measure = process.argv.includes('--measure-only');
function observe(night: boolean) {
  const x = 2.4,
    z = 160;
  const eye = { x, y: 3.5, z: z + 7.3 };
  const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
  const rng = new SeededRng(1);
  traffic.reset(rng, 'evening_rush', x, z);
  const buffer = createNpcRenderBuffer(48);
  const pool = traffic['npcs'];
  const previous = pool.map((n) => ({ ...n }));
  const events = [];
  const timings = [];
  let visible = 0,
    peak = 0,
    recovered = -1;
  for (let tick = 1; tick <= 3600; tick++) {
    if (tick === 1 && night) traffic.setTimeOfDay('late_night');
    const t = performance.now();
    traffic.step(1 / 120, tick, tick / 120, rng, x, z, 0, -1, 0, false);
    timings.push(performance.now() - t);
    const count = traffic.writeRenderBuffer(buffer);
    assert(count === traffic.getSummary().activeNpcCount && count <= 48);
    peak = Math.max(peak, count);
    if (recovered < 0 && count === (night ? 14 : 44)) recovered = tick;
    for (const n of pool) {
      const p = previous[n.id]!;
      const added = n.active && (!p.active || p.generation !== n.generation);
      if (added || (p.active && !n.active)) {
        const pos = added ? n : p;
        const distance = Math.hypot(pos.worldX - x, pos.worldZ - z);
        const inView =
          z - pos.worldZ + 7.3 >
          Math.abs(pos.worldX - x) / ((Math.tan((55 * Math.PI) / 360) * 16) / 9);
        const blocked = inView && behindBuilding(eye, pos.worldX, pos.worldZ);
        if (inView && !blocked) visible++;
        const reason = added
          ? 'spawn'
          : (n.retiredFor ??
            (p.physicsMode === 'dynamic'
              ? 'collision'
              : distance > 395
                ? 'distance'
                : p.stuckTimerSec > 8.4
                  ? 'deadlock'
                  : 'density'));
        events.push({
          tick,
          id: n.id,
          generation: pos.generation,
          reason,
          x: pos.worldX,
          z: pos.worldZ,
          distance,
          inView,
          blocked,
        });
      } else if (p.active && n.active) {
        assert(Math.hypot(n.worldX - p.worldX, n.worldZ - p.worldZ) < 0.5);
      }
      Object.assign(p, n);
    }
  }
  timings.sort((a, b) => a - b);
  const summary = {
    night,
    peak,
    visible,
    screened: events.filter((e) => e.blocked).length,
    recovered,
    count: buffer.count,
    p95Ms: timings[3420],
    reasons: events.reduce<Record<string, number>>((a, e) => {
      a[e.reason] = (a[e.reason] ?? 0) + 1;
      return a;
    }, {}),
  };
  console.log(
    summary,
    events.filter((e) => e.id === 30),
  );
  mkdirSync('artifacts', { recursive: true });
  writeFileSync(
    'artifacts/continuity-' + (night ? 'night' : 'rush') + '.json',
    JSON.stringify({ summary, events }, null, 2),
  );
  if (!measure) {
    assert.equal(visible, 0);
    if (night) assert(recovered > 0 && buffer.count === 14);
  }
}
observe(false);
observe(true);
checkInitialTraffic(measure);

function transition(type: 'wreck' | 'distance' | 'deadlock') {
  const rng = new SeededRng(1);
  const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
  traffic.reset(rng, 'evening_rush', 2.4, 160);
  const npc = traffic['npcs'][30]!;
  const x = npc.worldX,
    z = npc.worldZ + (type === 'wreck' ? 10 : type === 'distance' ? 410 : 90);
  if (type === 'wreck') traffic.promoteNpcToDynamic(30);
  else npc.forcedStallForTest = true;
  const generation = npc.generation;
  const start = npc.s;
  for (let tick = 1; tick <= 1250; tick++) {
    // One short look away and back, followed by a sustained turn.
    const back = (tick > 730 && tick < 830) || tick > 1060;
    traffic['spawnCheckAccumSec'] = 0;
    traffic.step(
      1 / 120,
      tick,
      tick / 120,
      rng,
      x,
      z + (tick > 1060 ? 24 : 0),
      0,
      back ? 1 : -1,
      0,
      false,
    );
    const proxies = traffic.collectHybridProxies(x, z + (tick > 1060 ? 24 : 0));
    if (tick <= 1195) assert(npc.active && generation === npc.generation, type + ' ' + tick);
    if (type === 'wreck') assert.equal(proxies[npc.id]!.active, npc.active);
  }
  if (type === 'deadlock') assert(npc.active && npc.s > start + 1);
  else assert(!npc.active && npc.retiredFor === (type === 'wreck' ? 'collision' : 'distance'));
  console.log(type, npc.retiredFor, npc.s - start);
}
if (!measure) {
  transition('wreck');
  transition('distance');
  transition('deadlock');
}
