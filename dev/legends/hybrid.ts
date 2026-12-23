import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { HeadlessSimulation } from '../../src/core/simulation';
import { legendPreset } from '../../src/shared/circuit/legends';
import { circuitLayout } from '../../src/shared/circuit/track';
import { makeInput } from '../headless/scenarios';
import { straight } from './straight';

const p = legendPreset('one'),
  track = p.track!,
  energy = track.electric!;
const layout = circuitLayout(straight(), 10);
async function fixture() {
  const sim = await HeadlessSimulation.create({
    layout,
    presetId: p.id,
    drivingMode: 'Sport',
    seed: 731,
  });
  sim.loadPreset(p, true);
  return sim;
}
async function height(race: boolean) {
  const sim = await fixture();
  try {
    const spec = race ? p : { ...p, track: { ...track, frontDropM: 0, rearDropM: 0 } };
    sim.loadPreset(spec, true);
    const u = makeInput(0, 0, 0, 0, false);
    const v = sim.getSnapshot();
    const point = new Vector3();
    const y = (z: number) =>
      v.position.y + point.set(0, -spec.halfHeightM, z).applyQuaternion(v.rotation).y;
    for (let i = 0; i < 600; i++) sim.step(u);
    const count = 1800;
    let front = 0,
      rear = 0,
      minF = 1,
      minR = 1,
      maxF = 0,
      maxR = 0;
    const compression = [0, 0, 0, 0];
    const mounts = [0, 0, 0, 0],
      inverse = new Quaternion();
    let error = 0;
    for (let i = 0; i < count; i++) {
      sim.step(u);
      assert.equal(v.groundedWheels, 4);
      // Reconstruct the actual ray origins independently from the snapshot.
      // Contacts are queried before the Rapier step, so use the pre-step pose.
      inverse.copy(v.prevRotation).invert();
      for (const w of v.wheels) {
        point.copy(w.worldPos);
        point.y -= spec.wheelRadiusM;
        const height =
          point.sub(v.prevPosition).applyQuaternion(inverse).y +
          w.suspensionLength +
          spec.wheelRadiusM;
        mounts[w.index] = mounts[w.index]! + height / count;
        const drop = w.index < 2 ? spec.track!.frontDropM : spec.track!.rearDropM;
        error = Math.max(error, Math.abs(height + spec.halfHeightM - 0.28 - drop));
      }
      const f = y(-spec.frontAxleZM),
        r = y(spec.rearAxleZM);
      minF = Math.min(minF, f);
      minR = Math.min(minR, r);
      maxF = Math.max(maxF, f);
      maxR = Math.max(maxR, r);
      front += f / count;
      rear += r / count;
      for (let k = 0; k < 4; k++)
        compression[k] = compression[k]! + v.wheels[k]!.compression / count;
    }
    return { count, front, rear, minF, minR, maxF, maxR, compression, mounts, error };
  } finally {
    sim.dispose();
  }
}
async function straightRun(turn: boolean) {
  const sim = await fixture();
  try {
    const u = makeInput(1, 0, 0, 0, false),
      v = sim.getSnapshot();
    let top = 0,
      peak = 0,
      governed = 0,
      turnTick = 0,
      brakeTick = 0,
      recorded = false;
    const thresholds: number[] = [];
    const shifts: number[] = [];
    const samples = [];
    const read = (state: string) => {
      const d = v.track!,
        h = d.hybrid!,
        e = d.electric!;
      return {
        state,
        tick: v.tick,
        speed: v.speedKmh,
        gear: v.gear,
        rpm: v.engineRpm,
        turn: v.yawRateRadS * v.forwardSpeedMs,
        engineKW: h.engineKW,
        crankKW: h.crankKW,
        frontKW: h.frontKW,
        generatorKW: h.generatorKW,
        compressorKW: h.compressorKW,
        outputKW: h.outputKW,
        governor: h.governor,
        ventRad: h.ventRad,
        boost: d.boost,
        motorRpm: e.motorRpm,
        motorKW: e.motorKW,
        front: d.axleFrontNm,
        rear: d.axleRearNm,
        frontLoad: d.frontDownN,
        rearLoad: d.rearDownN,
        drag: d.dragN,
        angle: e.wingRad,
        opening: e.opening,
        regen: e.regenKW,
        energy: e.energyKWh,
      };
    };
    for (let i = 0; i < 5800; i++) {
      const prevGear = v.gear;
      if (turn && v.speedKmh > 225 && !turnTick) {
        turnTick = v.tick;
        samples.push(read('straight'));
        u.steer = 0.26;
      }
      if (!turn && v.position.z < -1450 && !brakeTick) {
        samples.push(read('governed'));
        u.throttle = 0;
        u.brake = 1;
        brakeTick = v.tick;
      }
      sim.step(u);
      const d = v.track!,
        h = d.hybrid!,
        e = d.electric!;
      assert(h.outputKW <= 782 && e.motorRpm <= 50000);
      if (v.gear > prevGear) {
        assert(d.axleFrontNm > 0 && d.axleRearNm === 0);
        shifts.push(v.tick);
      }
      top = Math.max(top, v.speedKmh);
      peak = Math.max(peak, h.outputKW);
      if (h.governor < 1) governed++;
      if (v.speedKmh >= 100 * (thresholds.length + 1)) thresholds.push(v.tick / 120);
      if (v.tick % 120 === 0 && !brakeTick) samples.push(read('pull'));
      if (turnTick && !recorded && e.opening < 1) {
        recorded = true;
        samples.push(read('corner entry'));
      }
      if (turnTick && e.opening === 0) {
        samples.push(read('corner'));
        break;
      }
      if (brakeTick && v.tick === brakeTick + 1) {
        samples.push(read('braking'));
        assert(e.opening === 0 && h.ventRad === 0.49 && e.regenKW > 0);
      }
      if (brakeTick && v.speedKmh < 5) {
        samples.push(read('stop'));
        break;
      }
    }
    assert(
      !v.totalCollisions &&
        !sim.limitCounts.speed &&
        !sim.limitCounts.vertical &&
        !v.track!.angularLimits,
    );
    if (turn) {
      const held = samples.find((s) => s.state === 'straight')!;
      const corner = samples.at(-1)!;
      assert(
        held.opening === 1 &&
          corner.state === 'corner' &&
          corner.opening === 0 &&
          corner.ventRad === 0.49,
      );
      assert(held.front > 0 && held.rear > 0 && corner.frontLoad > held.frontLoad);
    } else {
      assert(top > 351 && top <= 352 && governed > 120 && peak > 781.9 && shifts.length === 6);
      assert(samples.at(-1)?.state === 'stop');
      for (const [i, real] of [2.9, 7, 15.6].entries())
        assert(Math.abs(thresholds[i]! / real - 1) < 0.025);
    }
    return { top, peak, governed, thresholds, shifts, samples };
  } finally {
    sim.dispose();
  }
}

async function boundary(initialKWh: number) {
  const sim = await fixture();
  try {
    const u = makeInput(1, 0, 0, 0, false),
      v = sim.getSnapshot();
    for (let i = 0; i < 1200 && v.speedKmh < 150; i++) sim.step(u);
    // The isolated battery swap changes neither speed nor pose.
    sim.loadPreset({ ...p, track: { ...track, electric: { ...energy, initialKWh } } }, false);
    u.throttle = 0;
    u.brake = 0.75;
    for (let i = 0; i < 48; i++) sim.step(u);
    const after = v.track!.electric!.energyKWh;
    if (initialKWh === energy.capacityKWh) assert.equal(after, initialKWh);
    else assert(after > initialKWh);
    u.throttle = 1;
    u.brake = 0;
    for (let i = 0; i < 960; i++) {
      sim.step(u);
      const e = v.track!.electric!,
        h = v.track!.hybrid!;
      assert(e.energyKWh >= 0 && e.energyKWh <= energy.capacityKWh && e.motorKW * e.regenKW === 0);
      assert(h.generatorKW * h.compressorKW === 0);
      assert(
        Math.abs(initialKWh + e.recoveredKWh - e.deliveredKWh - e.lossesKWh - e.energyKWh) < 1e-8,
      );
    }
    const e = v.track!.electric!;
    const result = {
      initialKWh,
      afterBraking: after,
      final: e.energyKWh,
      delivered: e.deliveredKWh,
      recovered: e.recoveredKWh,
      losses: e.lossesKWh,
    };
    sim.loadPreset(p, true);
    sim.reset();
    assert(v.track!.electric!.energyKWh === energy.initialKWh && v.track!.hybrid!.outputKW === 0);
    return result;
  } finally {
    sim.dispose();
  }
}
const road = await height(false),
  race = await height(true);
const drop = [road.front - race.front, road.rear - race.rear];
assert(
  Math.abs(drop[0]! - 0.037) < 0.001 && Math.abs(drop[1]! - 0.03) < 0.001,
  JSON.stringify({ road, race, drop }),
);
const mountDelta = race.mounts.map((m, i) => m - road.mounts[i]!);
assert(
  mountDelta.every((d, i) => Math.abs(d - (i < 2 ? 0.037 : 0.03)) < 1e-5),
  JSON.stringify({ mountDelta, road, race }),
);
const pull = await straightRun(false),
  turn = await straightRun(true);
const boundaries = [];
for (const initial of [0, 0.000001, energy.capacityKWh - 0.001, energy.capacityKWh])
  boundaries.push(await boundary(initial));
console.log(JSON.stringify({ road, race, drop, mountDelta, pull, turn, boundaries }, null, 2));
