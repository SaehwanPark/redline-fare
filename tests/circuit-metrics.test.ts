import { it, expect } from 'vitest';
import { ManeuverMetrics, yawReference } from '../dev/circuit/metrics';
import lab from '../dev/circuit/lab.json';
import { circuitLayout, parseTrack, TrackPosition } from '../src/shared/circuit/track';
import { HeadlessSimulation } from '../src/core/simulation';

it('uses signed curvature across the seam and nearest-rank wheel statistics', async () => {
  const track = parseTrack(lab, 'lab');
  const circle = {
    ...track,
    length: Math.PI * 20,
    points: track.points.map((p, i) => {
      const a = (2 * Math.PI * i) / track.points.length;
      return { ...p, s: 10 * a, rx: Math.cos(a), rz: Math.sin(a) };
    }),
  };
  const curve = yawReference(circle);
  expect(curve[0]).toBeCloseTo(-0.1, 9);
  const stats = new ManeuverMetrics(curve, 20);
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, 0) });
  try {
    const v = { ...structuredClone(sim.getSnapshot()), forwardSpeedMs: 10, yawRateRadS: -1 };
    const loc = new TrackPosition(circle, 0);
    for (let i = 1; i <= 20; i++) {
      v.tick = i;
      v.wheels[0].grounded = i !== 1;
      v.wheels[0].normalLoadN = 100 * i;
      v.wheels[0].slipRatio = i === 20 ? -0.17 : 0.16;
      v.steeringAngleRad = i <= 5 ? 0.04 : 0;
      stats.sample(v, loc);
    }
    expect(stats.summary().flN).toEqual([1000, 1900, 2000]);
    expect(stats.summary(0, 1).flN[0]).toBe(0);
    expect(stats.summary().yawErrorDegS[2]).toBeCloseTo(0, 9);
    expect(stats.summary().correctionsHz).toEqual([1, 1, 1]);
    expect(stats.totals()).toMatchObject({ brakeSlipTicks: 1, driveSlipTicks: 0 });
    expect(() => stats.summary(1, 1)).toThrow();
    expect(() => stats.sample(v, loc)).toThrow();
  } finally {
    sim.dispose();
  }
});
