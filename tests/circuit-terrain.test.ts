import { expect, it } from 'vitest';
import lab from '../dev/circuit/lab.json';
import { parseTrack, circuitLayout, TrackPosition } from '../src/shared/circuit/track';
import { circuitTiles } from '../src/shared/circuit/ribbon';
import { HeadlessSimulation } from '../src/core/simulation';
import { makeInput } from '../dev/headless/scenarios';

const track = parseTrack(lab, 'lab');
it('rejects non-finite samples, reversed distance and steps at the seam', () => {
  for (const [index, column, value] of [
    [1, 1, NaN],
    [3, 0, 0],
    [lab.points.length - 1, 2, 0.02],
  ] as const) {
    const bad = structuredClone(lab);
    bad.points[index]![column] = value;
    expect(() => parseTrack(bad, 'lab')).toThrow();
  }
  const tiles = circuitTiles(track);
  expect(tiles.flatMap((t) => t.floor.segments).sort((a, b) => a - b)).toEqual(
    track.points.map((_, i) => i),
  );
});
it('hits the outside barrier under power, resets on bank and climbs without losing the road', async () => {
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, 0),
    presetId: 'rr_classic',
  });
  try {
    const full = makeInput(1),
      v = sim.getSnapshot(),
      loc = new TrackPosition(track, 0);
    const touched = new Set<string>();
    let maxV = 0;
    for (let i = 0; i < 4200 && !v.totalCollisions; i++) {
      sim.step(full);
      loc.update(v.position);
      maxV = Math.max(maxV, v.speedKmh);
      touched.add(v.dominantSurface);
      if (loc.height < 0.45 || loc.height > 2.2 || v.uprightDot < 0.75)
        throw Error('uncontrolled takeoff or penetration');
    }
    expect(maxV).toBeGreaterThan(160);
    expect(touched.has('grass')).toBe(true);
    expect(v.totalCollisions).toBeGreaterThan(0);
    for (const i of [192, 40, 112, 240, 428, 0]) {
      sim.recoverCircuit(i);
      expect(v.speedMs).toBe(0);
      const here = new TrackPosition(track, i);
      for (let j = 0; j < 48; j++) sim.step(full);
      expect(here.update(v.position).height).toBeGreaterThan(0.7);
      expect(v.groundedWheels).toBe(4);
      expect(v.uprightDot).toBeGreaterThan(0.95);
    }
  } finally {
    sim.dispose();
  }
});

it('glances off either GP barrier without catching a triangle or a 200 m tile joint', async () => {
  const { skimCases, clearedJoint } = await import('../dev/art/rail-contact');
  const rows = await skimCases(false, true);
  expect(rows).toHaveLength(8);
  for (const row of rows) expect(clearedJoint(row), JSON.stringify(row)).toBe(true);
});
