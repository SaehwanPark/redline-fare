import assert from 'node:assert/strict';
import { HeadlessSimulation } from '../../src/core/simulation';
import { legendPreset } from '../../src/shared/circuit/legends';
import { circuitLayout } from '../../src/shared/circuit/track';
import { makeInput } from '../headless/scenarios';
import { drive, readTrack } from './run';
import { straight } from './straight';

const spec = legendPreset('evo'),
  track = spec.track!,
  hybrid = track.hybrid!,
  battery = track.electric!;
const layout = circuitLayout(straight(), 10);
async function pull(assist: boolean) {
  const sim = await HeadlessSimulation.create({
    layout,
    presetId: spec.id,
    drivingMode: 'Sport',
    seed: 731,
  });
  try {
    // Suppress only positive front axle torque. Both runs retain the same
    // exhaust generator, brake blending, charge limit and rear power curve.
    const preset = assist
      ? spec
      : { ...spec, track: { ...track, hybrid: { ...hybrid, frontKW: 0 } } };
    sim.loadPreset(preset, true);
    const v = sim.getSnapshot(),
      u = makeInput(1, 0, 0, 0, false);
    const samples = [],
      shifts = [];
    let peakKW = 0,
      peakRegen = 0,
      peakExhaust = 0,
      top = 0,
      brakeTick = 0;
    const read = (state: string) => {
      const d = v.track!,
        e = d.electric!,
        h = d.hybrid!;
      return {
        state,
        tick: v.tick,
        kmh: v.speedKmh,
        gear: v.gear,
        front: d.axleFrontNm,
        rear: d.axleRearNm,
        engineKW: h.engineKW,
        frontKW: h.frontKW,
        exhaustKW: h.generatorKW,
        regenKW: e.regenKW,
        energy: e.energyKWh,
        delivered: e.deliveredKWh,
        recovered: e.recoveredKWh,
        losses: e.lossesKWh,
        opening: e.opening,
        loadN: [d.frontDownN, d.rearDownN],
        dragN: d.dragN,
      };
    };
    let next = 100;
    for (let i = 0; i < 6600; i++) {
      const gear = v.gear;
      if (!brakeTick && v.position.z < -1400) {
        brakeTick = v.tick;
        samples.push(read('straight'));
        u.throttle = 0;
        u.brake = 1;
      }
      sim.step(u);
      const d = v.track!,
        e = d.electric!,
        h = d.hybrid!;
      assert(
        h.outputKW <= track.powerKW && h.governor === 1 && h.crankKW === 0 && h.compressorKW === 0,
      );
      assert(
        Math.abs(battery.initialKWh + e.recoveredKWh - e.deliveredKWh - e.lossesKWh - e.energyKWh) <
          1e-8,
      );
      if (!assist) assert(d.axleFrontNm === 0 && e.motorKW === 0 && e.deliveredKWh === 0);
      peakKW = Math.max(peakKW, h.outputKW);
      peakRegen = Math.max(peakRegen, e.regenKW);
      peakExhaust = Math.max(peakExhaust, h.generatorKW);
      top = Math.max(top, v.speedKmh);
      if (v.gear > gear) {
        assert(d.axleRearNm === 0 && d.axleFrontNm > 0 === assist);
        shifts.push(read('shift'));
      }
      if (v.tick === 120) samples.push(read('one second'));
      if (v.speedKmh >= next) {
        samples.push(read('speed ' + next));
        next += 100;
      }
      if (brakeTick && v.tick === brakeTick + 1) {
        samples.push(read('braking'));
        assert(e.opening === 0 && !h.generatorKW && !h.frontKW);
      }
      if (brakeTick && v.speedKmh < 5) {
        samples.push(read('stop'));
        break;
      }
    }
    assert(
      samples.at(-1)?.state === 'stop' &&
        !v.totalCollisions &&
        !sim.limitCounts.speed &&
        !sim.limitCounts.vertical &&
        !v.track!.angularLimits,
    );
    assert(
      peakKW <= (assist ? track.powerKW : hybrid.engineKW) &&
        peakExhaust <= hybrid.generatorKW + 1e-7 &&
        peakRegen <= battery.chargeKW + 1e-7,
    );
    return { assist, top, peakKW, peakRegen, peakExhaust, samples, shifts };
  } finally {
    sim.dispose();
  }
}
async function energy(id: string) {
  const t = readTrack(id);
  let previous = t.length - 600;
  const gates: number[] = [];
  const { report } = await drive({
    track: t,
    spec,
    device: 'analog',
    laps: 1,
    pace: 0.99,
    seed: 731,
    inspect(v, s) {
      if (previous - s > t.length / 2) gates.push(v.track!.electric!.deliveredKWh);
      previous = s;
    },
  });
  assert(report.valid === 1 && gates.length === 2);
  const mj = 3.6 * (gates[1]! - gates[0]!);
  return {
    id,
    input: report.input,
    length: t.length,
    gates,
    mj,
    mjPer7004m: (mj * 7004) / t.length,
  };
}
const enabled = await pull(true),
  disabled = await pull(false);
const a = enabled.samples.find((s) => s.state === 'speed 200')!,
  b = disabled.samples.find((s) => s.state === 'speed 200')!;
assert(a.front > 0 && a.energy < b.energy && b.energy === battery.capacityKWh && a.tick < b.tick);
assert(
  enabled.peakRegen > 0 && enabled.peakExhaust > 0 && !disabled.peakExhaust && !disabled.peakRegen,
);
assert(enabled.samples.at(-1)!.energy > enabled.samples.at(-3)!.energy);
console.log(
  JSON.stringify(
    { enabled, disabled, comparison: [await energy('gp'), await energy('south')] },
    null,
    2,
  ),
);
