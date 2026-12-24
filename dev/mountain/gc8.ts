import assert from 'node:assert/strict';
import { bench, gears } from './bench';

await gears('gc8');
for (const id of ['gc8', 'awd_hatch'] as const) {
  const { sim, stage, drive, v } = await bench(id);
  try {
    for (const sign of [-1, 1]) {
      stage(70);
      let delay = 0,
        maxSlip = 0,
        prior = 0;
      for (let i = 0; i < 310; i++) {
        drive(
          i < 70 ? 0.18 : i < 175 ? 0 : 0.92,
          i < 60 ? 0 : i < 128 ? 0.26 * sign : i < 219 ? -0.26 * sign : 0,
        );
        if (i === 127) prior = v.yawRateRadS;
        if (i >= 128 && !delay && prior * v.yawRateRadS < 0) delay = i - 127;
        for (const w of v.wheels)
          maxSlip = Math.max(maxSlip, (Math.abs(w.slipAngleRad) * 180) / Math.PI);
      }
      console.log(id, sign, delay, maxSlip.toFixed(3), v.speedKmh.toFixed(2));
      assert(Math.abs(prior) > 0.08 && delay > 0 && delay <= 120 && maxSlip > 0);
    }
  } finally {
    sim.dispose();
  }
}
