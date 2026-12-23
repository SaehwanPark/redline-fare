import assert from 'node:assert/strict';
import { ElectricDrive } from '../../src/physics/electric-drive';
import { legendPreset } from '../../src/shared/circuit/legends';
import { sourceRevision } from '../headless/revision';

// Isolate the frequently written charge field. The harness includes
// arithmetic and the heap counter itself. A negative delta flags a GC.
const motor = new ElectricDrive(legendPreset('idr').track!.electric!);
const count = 16384;
const dt = 1 / 120;
function drive() {
  for (let i = 0; i < count; i++) motor.supply(170 + 165 * Math.sin(i / 120), dt);
}
function brake() {
  for (let i = 0; i < count; i++) {
    motor.regenKW = 0;
    motor.blend(2600, 50 + 20 * Math.sin(i / 120), dt, 2800);
  }
}
function measure(run: () => void) {
  const bytes = new Float64Array(9);
  let final = 0;
  for (let i = -40; i < bytes.length; i++) {
    motor.energyKWh = 82.5;
    motor.motorKW = 0;
    motor.recoveredKWh = motor.lossesKWh = motor.deliveredKWh = 0;
    if (i >= 0) global.gc!();
    const start = process.memoryUsage().heapUsed;
    run();
    const used = process.memoryUsage().heapUsed - start;
    if (i >= 0) bytes[i] = used;
    if (i === -40) final = motor.energyKWh;
    assert.equal(final, motor.energyKWh);
  }
  const good = bytes.filter((b) => b >= 0).sort();
  assert(good.length >= 5);
  return {
    bytes: [...bytes],
    medianBytesPerCall: good[Math.floor(good.length / 2)]! / count,
    final,
  };
}
assert(global.gc, 'Run with --expose-gc');
console.log(
  JSON.stringify(
    {
      revision: sourceRevision(),
      node: process.version,
      count,
      drive: measure(drive),
      brake: measure(brake),
    },
    null,
    2,
  ),
);
