import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core/simulation';
import { circuitLayout, TrackPosition } from '../../src/shared/circuit/track';
import { makeInput } from '../headless/scenarios';
import { testCar } from './test-car';
import { straight } from './straight';

async function exercise(kind: string, replay?: number[]) {
  const track = straight(kind === 'crest');
  const spec = testCar();
  assert(spec.track);
  spec.track = { ...spec.track, powerKW: 1100 };
  spec.drivetrain.peakTorqueNm = 1400;
  spec.drivetrain.finalDriveRatio = 3.1;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, 10),
    presetId: spec.id,
    drivingMode: 'Sport',
    seed: 731,
  });
  sim.loadPreset(spec, true);
  const loc = new TrackPosition(track, 10),
    v = sim.getSnapshot(),
    u = makeInput(0, 0, 0, 0, false),
    tape: number[] = [];
  let wallOverlap = 0,
    peak = 0,
    maxSide = 0,
    maxHeight = 0,
    minHeight = 10,
    brakeAt = 0,
    contact = 0,
    after = 0,
    abs = 0,
    crest = Infinity,
    compression = 0,
    minUpright = 1,
    impactSpeed = 0;
  const wall = kind === 'skim' || kind === 'crash';
  for (let t = 0; t < 7200; t++) {
    if (!wall && !brakeAt && v.speedKmh >= 400 && loc.s > 2100) brakeAt = loc.s;
    u.brake = brakeAt ? 1 : 0;
    u.throttle = brakeAt ? 0 : 1;
    u.steer = wall && !contact && v.speedKmh > 225 ? (kind === 'skim' ? 0.011 : 0.9) : 0;
    if (replay) {
      u.throttle = replay[t * 3]!;
      u.brake = replay[t * 3 + 1]!;
      u.steer = replay[t * 3 + 2]!;
    }
    tape.push(u.throttle, u.brake, u.steer);
    sim.step(u);
    loc.update(v.position);
    assert(Number.isFinite(loc.lateral + loc.height + v.speedMs + v.uprightDot));
    for (const w of v.wheels) assert(Number.isFinite(w.normalLoadN + w.slipRatio + w.slipAngleRad));
    minUpright = Math.min(minUpright, v.uprightDot);
    peak = Math.max(peak, v.speedKmh);
    minHeight = Math.min(minHeight, loc.height);
    maxHeight = Math.max(maxHeight, loc.height);
    maxSide = Math.max(maxSide, Math.abs(loc.lateral));
    const q = v.rotation;
    const reach =
      spec.halfWidthM * Math.abs(1 - 2 * (q.y * q.y + q.z * q.z)) +
      spec.halfLengthM * 2 * Math.abs(q.x * q.z + q.w * q.y) +
      spec.halfHeightM * 2 * Math.abs(q.x * q.y - q.w * q.z);
    wallOverlap = Math.max(wallOverlap, Math.abs(loc.lateral) + reach - 10);
    if (v.track?.absMask) abs++;
    const load = v.wheels.reduce((a, w) => a + w.normalLoadN, 0);
    if (loc.s > 1760 && loc.s < 1840) crest = Math.min(crest, load);
    if (loc.s > 1590 && loc.s < 1640) compression = Math.max(compression, load);
    if (v.totalCollisions && !contact) {
      contact = t;
      impactSpeed = v.speedKmh;
    }
    if (wall && contact && t === contact + 120) {
      sim.recoverCircuit(40);
      loc.index = 40;
      after = v.tick;
    }
    if ((after && v.tick > after + 360) || (brakeAt && v.speedKmh < 5) || loc.s > 3900) break;
  }
  const result = {
    kind,
    peak,
    maxSide,
    wallOverlap,
    maxHeight,
    minHeight,
    minUpright,
    brakeAt,
    stop: brakeAt ? loc.s - brakeAt : 0,
    contact,
    impactSpeed,
    after,
    final: v.speedKmh,
    abs,
    crest: Number.isFinite(crest) ? crest : null,
    compression,
    limits: sim.limitCounts,
    angular: v.track?.angularLimits,
  };
  if (!replay) console.log(JSON.stringify(result));
  assert(
    wallOverlap === 0 &&
      maxSide < 10 &&
      minHeight > spec.halfHeightM - 0.01 &&
      maxHeight < 1.5 &&
      minUpright > 0.75,
  );
  if (wall)
    assert(
      contact && after && v.speedKmh > 70 && v.groundedWheels === 4 && sim.getPoseRevision() === 1,
    );
  else {
    assert(
      peak >= 400 && brakeAt && v.speedKmh < 5 && abs > 0 && !contact && !sim.getPoseRevision(),
    );
    assert(!sim.limitCounts.speed && !sim.limitCounts.vertical && !v.track?.angularLimits);
    if (kind === 'crest') assert(crest > 0 && compression > crest * 1.2);
  }
  sim.dispose();
  return { result, tape };
}
for (const kind of ['straight', 'crest', 'skim', 'crash']) {
  const a = await exercise(kind);
  assert.deepEqual(await exercise(kind, a.tape), a);
}
