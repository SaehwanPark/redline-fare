import assert from 'node:assert/strict';
import { TrackDynamics } from '../../src/physics/track-dynamics';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import { sourceRevision } from '../headless/revision';

const car = legends.find((k) => k === process.argv[2]);
assert(car && global.gc, 'Supply a hybrid model and --expose-gc');
const spec = legendPreset(car);
const track = spec.track!;
assert(track.hybrid);
const dt = 1 / 120;
const count = 16384;
const out = {
  frontLeftTorqueNm: 0,
  frontRightTorqueNm: 0,
  rearLeftTorqueNm: 0,
  rearRightTorqueNm: 0,
  engineBrakeRearExtraN: 0,
  tcsActive: false,
  shiftedFrom: 7,
  shiftedTo: 7,
};
// Cyclic input repeatedly exercises both directions of the electric bus.
// Re-create the rig before the sample so the actuator and energy paths repeat.
function cycle(d: TrackDynamics) {
  const e = d.electric!;
  for (let i = 0; i < count; i++) {
    const t = i % 420,
      brake = t >= 240;
    out.frontLeftTorqueNm = 0;
    out.rearLeftTorqueNm = brake ? 0 : 1500;
    const speed = 72 + 11 * Math.sin(i / 96);
    d.input.speed = speed;
    d.input.throttle = brake ? 0 : 1;
    d.input.rpm = 8900;
    d.input.brake = brake ? 0.7 : 0;
    d.drive(spec, out, dt);
    if (brake) e.blend(3700, speed, dt, 3000);
  }
}

const bytes = new Float64Array(9);
let final = 0;
for (let i = -40; i < bytes.length; i++) {
  const d = new TrackDynamics(track);
  if (i >= 0) global.gc();
  const before = process.memoryUsage().heapUsed;
  cycle(d);
  const used = process.memoryUsage().heapUsed - before;
  if (i >= 0) bytes[i] = used;
  if (i === -40) final = d.electric!.energyKWh;
  assert.equal(d.electric!.energyKWh, final);
}
const good = bytes.filter((b) => b >= 0).sort();
const medianBytesPerTick = good[Math.floor(good.length / 2)]! / count;
console.log(
  JSON.stringify(
    {
      car,
      revision: sourceRevision(),
      node: process.version,
      count,
      bytes: [...bytes],
      medianBytesPerTick,
      final,
    },
    null,
    2,
  ),
);
assert(good.length >= 5 && medianBytesPerTick < 1);
