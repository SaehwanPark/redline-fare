import assert from 'node:assert/strict';
import { bench, gears } from './bench';
import { recovery } from './recovery';

// Sample a sustained load after the initial pitch transient.
async function axles(id: 'nsx' | 'ae86') {
  const { p, v, stage, drive, sim } = await bench(id);
  function frontShare() {
    const [a, b, c, d] = v.wheels;
    const front = a.normalLoadN + b.normalLoadN;
    const gross = front + c.normalLoadN + d.normalLoadN;
    assert.equal(v.groundedWheels, 4);
    return { gross, front, share: front / gross };
  }
  try {
    stage(0);
    for (let i = 0; i < 360; i++) drive(0);
    const { gross, front, share } = frontShare();
    assert(
      Math.abs(share - p.mountain!.frontWeight) < 0.02 &&
        Math.abs(gross / (9.81 * p.massKg) - 1) < 0.03,
    );
    let accel = 0,
      braking = 0;
    stage(50);
    for (let i = 0; i < 100; i++) {
      const { rear } = drive(1);
      if (i >= 30) {
        assert(rear > 0);
        accel += frontShare().share / 70;
      }
    }
    stage(50);
    const start = v.position.z;
    let ticks = 0;
    while (v.speedKmh > 1 && ticks < 480) {
      drive(0, 0, 1);
      if (ticks >= 30 && ticks < 100) braking += frontShare().share / 70;
      ticks++;
    }
    const distance = start - v.position.z;
    console.log(
      id,
      front.toFixed(1),
      (gross - front).toFixed(1),
      [share, accel, braking].map((x) => (100 * x).toFixed(2)),
      distance.toFixed(3),
      ticks,
    );
    assert(ticks >= 100 && ticks < 480 && accel < share && braking > share);
    if (id === 'nsx') assert(Math.abs(distance / 13 - 1) < 0.2);
  } finally {
    sim.dispose();
  }
}

await axles('nsx');
await axles('ae86');
await gears('nsx');
await recovery('nsx');
// 1.63.0 reference poses, revs and wheel loads for both turns, 524 ticks each.
assert.equal(
  await recovery('fr_coupe'),
  'b39738d8418f0b52fcbdf743e3857e1c8feb7d65c9a603b6304ab183143b6b45',
);
assert.equal(
  await recovery('rr_classic'),
  '12cb40af76e82706b86c52a420174a1460b3bbec920a1b2bd18263c1451e5eda',
);
assert.equal(
  await recovery('ae86'),
  '6c8c8d647e134213acbaa49ef39975e9f1d4aa9430eec82b24b35fee125dc25f',
);
