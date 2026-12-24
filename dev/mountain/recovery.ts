import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { MountainCar } from '../../src/shared/mountain-cars';
import { bench } from './bench';

// Record the same pedals, steering reversal and release in both directions.
export async function recovery(id: MountainCar) {
  const { stage, v, drive, sim } = await bench(id);
  const hash = createHash('sha256');
  try {
    for (const sign of [-1, 1]) {
      stage(65, 350, sign * 7);
      let held = 0,
        recovery = -1;
      const yaw = [];
      for (let tick = 0; tick < 524; tick++) {
        const steer = tick < 70 ? 0 : tick < 210 ? sign * 0.22 : tick < 258 ? -sign * 0.24 : 0;
        const gas = tick < 114 ? 0.19 : tick < 158 ? 0 : tick < 210 ? 0.65 : 0;
        const { front } = drive(gas, steer);
        if (id === 'nsx') assert.equal(front, 0);
        hash.update(
          JSON.stringify([
            v.position,
            v.rotation,
            v.yawRateRadS,
            v.speedMs,
            v.engineRpm,
            v.gear,
            v.wheels.map((w) => w.normalLoadN),
          ]),
        );
        if (tick === 157 || tick === 209 || tick === 257) yaw.push(v.yawRateRadS.toFixed(4));
        if (tick >= 258 && recovery === -1) {
          held = Math.abs(v.yawRateRadS) < 0.05 ? held + 1 : 0;
          if (held === 30) recovery = tick - 258 - 29;
        }
      }
      console.log(id, sign, yaw.join(' / '), recovery);
      assert(recovery >= 0 && recovery < 240);
    }
    return hash.digest('hex');
  } finally {
    sim.dispose();
  }
}
