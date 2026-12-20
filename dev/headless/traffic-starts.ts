import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { PHILLY_GRAPH } from '../../src/data/philly-city';
import { TIME_STAGE_ORDER } from '../../src/shared';
import { SimEventBus } from '../../src/shared/events';
import { SeededRng } from '../../src/shared/math';
import { overlapsNpc } from '../../src/shared/vehicle-clearance';
import { TIME_OF_DAY_PROFILES, TrafficManager } from '../../src/traffic';

export function checkInitialTraffic(measure: boolean) {
  const traffic = new TrafficManager(PHILLY_GRAPH, new SimEventBus(64));
  const rows = TIME_STAGE_ORDER.map((timeOfDay) => {
    const target = TIME_OF_DAY_PROFILES[timeOfDay].targetNpcCount;
    const overlaps = [];
    const seeds = 500;
    let placed = 0;
    for (let seed = 0; seed < seeds; seed++) {
      traffic.reset(new SeededRng(seed), timeOfDay, 2.4, 160);
      const pool = traffic['npcs'].filter((n) => n.active);
      placed += pool.length;
      for (const a of pool)
        for (const b of pool) {
          if (a.id >= b.id || Math.hypot(a.worldX - b.worldX, a.worldZ - b.worldZ) > 10) continue;
          if (
            overlapsNpc(
              a.worldX,
              a.worldZ,
              a.yawRad,
              {
                halfLengthM: a.lengthM / 2,
                halfWidthM: a.widthM / 2,
              },
              {
                x: b.worldX,
                z: b.worldZ,
                yawRad: b.yawRad,
                halfLengthM: b.lengthM / 2,
                halfWidthM: b.widthM / 2,
              },
              0,
            )
          )
            overlaps.push([seed, a.id, b.id]);
        }
    }
    return { timeOfDay, seeds, target, placed, overlaps };
  });
  writeFileSync('artifacts/traffic-starts.json', JSON.stringify(rows));
  for (const { timeOfDay, seeds, target, placed, overlaps } of rows) {
    console.log(timeOfDay, placed, 'cars', overlaps.length, 'overlaps in', seeds, 'starts');
    if (measure) continue;
    assert.equal(placed, target * seeds);
    assert.equal(overlaps.length, 0);
  }
}
