import assert from 'node:assert/strict';
import { legendPreset } from '../../src/shared/circuit/legends';
import { circuitLayout, parseTrack, TrackPosition } from '../../src/shared/circuit/track';
import { HeadlessSimulation } from '../../src/core/simulation';
import { aerodynamicLoads, TrackDynamics } from '../../src/physics/track-dynamics';
import { computeEffectiveMu } from '../../src/physics/tire-model';
import { LimitDriver } from './driver';
import { clamp01 } from '../../src/shared/math';

// Independent design load from the Spa report. This flat circle is not
// Pouhon geometry. It uses neither a Nordschleife section nor its seeds.
const speed = 260 / 3.6,
  g = 9.81,
  target = 5.5,
  radius = speed ** 2 / (g * target);
function setup(mu: number, previous: boolean) {
  const p = legendPreset('evo'),
    spec = p.track!;
  if (previous) {
    p.dragAreaCdA = 1.55;
    p.track = {
      ...spec,
      frontLiftArea: 1.95,
      rearLiftArea: 2.28,
      hybrid: { ...spec.hybrid!, generatorKW: 114, temporaryBoost: false },
      electric: { ...spec.electric!, initialKWh: 12, capacityKWh: 12 },
    };
  }
  p.tire.peakMu = mu;
  return p;
}
function steady(previous: boolean) {
  const p = setup(1, previous),
    spec = p.track!,
    d = new TrackDynamics(spec);
  aerodynamicLoads(spec, p.dragAreaCdA, speed * speed, d);
  const weight = p.massKg * g,
    lateral = weight * target;
  const front = (p.rearAxleZM - p.comOffsetZM) / (p.frontAxleZM + p.rearAxleZM);
  const roll = (lateral * spec.cgHeightM) / (4 * p.halfTrackM);
  return [true, false].map((leading) => {
    const split = leading ? front : 1 - front;
    const normal = (weight * split + (leading ? d.frontDownN : d.rearDownN)) / 2;
    const loads = [normal - roll, normal + roll];
    // At unit peak coefficient, sum both tyre capacities on each axle.
    const available = loads.reduce(
      (sum, n) => sum + computeEffectiveMu(p.tire, 1, n, leading) * n,
      0,
    );
    const power = leading ? spec.hybrid!.frontKW : spec.hybrid!.engineKW;
    const drag = ((d.dragN + p.rollingResistanceN) * power) / spec.powerKW;
    const required = Math.hypot(lateral * split, drag) / available;
    return { leading, loads, drag, required };
  });
}
async function circle(sign: number, mu: number, previous = false) {
  const n = 206;
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const t = (i * 2 * Math.PI) / n;
    return [
      radius * t,
      sign * radius * Math.cos(t),
      0,
      -radius * Math.sin(i === n ? 0 : t),
      10,
      10,
      0,
      4,
      0,
      0,
    ];
  });
  const gates = [0, 50, 100, 150];
  const track = parseTrack(
    {
      id: 'ring',
      version: 1,
      points,
      gates,
      recovery: gates,
      sectors: [65, 133],
      landmarks: [['Arc', 0]],
    },
    'ring',
  );
  const p = setup(mu, previous);
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, 0),
    seed: 731,
    presetId: p.id,
    drivingMode: 'Sport',
  });
  try {
    sim.loadPreset(p, true);
    const v = sim.getSnapshot(),
      loc = new TrackPosition(track, 0),
      driver = new LimitDriver(track, p, 731, 1);
    // Aim for the centre of the lane, not the shortest possible circle.
    track.points.forEach((a, i) => {
      driver.path.x[i] = a.x;
      driver.path.z[i] = a.z;
    });
    let peak = 0,
      total = 0,
      sumSpeed = 0,
      offset = 0,
      count = 0;
    for (let i = 0; i < 4800; i++) {
      const u = driver.drive(v, loc);
      u.throttle = clamp01(0.8 * (speed - v.speedMs) + 0.46) * Math.min(1, 0.45 + i / 900);
      u.brake = 0;
      sim.step(u);
      loc.update(v.position);
      if (v.totalCollisions || Math.abs(loc.lateral) > 8.9) break;
      peak = Math.max(peak, v.speedKmh);
      if (i >= 2400) {
        total += Math.abs(v.yawRateRadS * v.forwardSpeedMs) / g;
        sumSpeed += v.speedKmh;
        offset = Math.max(offset, Math.abs(loc.lateral));
        count++;
      }
    }
    const sustained = count === 2400;
    return {
      sign,
      mu,
      previous,
      ticks: v.tick,
      peak,
      count,
      offset,
      meanG: sustained ? total / count : null,
      meanSpeed: sustained ? sumSpeed / count : null,
    };
  } finally {
    sim.dispose();
  }
}
const before = steady(true),
  after = steady(false),
  runs: Awaited<ReturnType<typeof circle>>[] = [];
for (const sign of [-1, 1]) {
  runs.push(await circle(sign, 1.96, true));
  for (const mu of [2.38, 2.4, 2.42, 2.44, 2.46, 2.48]) runs.push(await circle(sign, mu));
}
console.log(JSON.stringify({ radius, before, after, runs }, null, 2));
const uniform = (r: Awaited<ReturnType<typeof circle>>) =>
  r.meanG !== null &&
  Math.abs(r.meanG - target) < 0.1 &&
  r.meanSpeed !== null &&
  Math.abs(r.meanSpeed - 260) < 2;
assert(runs.filter((r) => r.mu === legendPreset('evo').tire.peakMu).every(uniform));
assert(
  Math.min(
    ...runs
      .filter(
        (r) =>
          uniform(r) &&
          runs.some((other) => other.mu === r.mu && other.sign !== r.sign && uniform(other)),
      )
      .map((r) => r.mu),
  ) === legendPreset('evo').tire.peakMu,
);
