import { expect, it } from 'vitest';
import { HeadlessSimulation } from '../src/core/simulation';
import { circuitLayout, parseTrack } from '../src/shared/circuit/track';
import { makeInput } from '../dev/headless/scenarios';
import lab from '../dev/circuit/lab.json';

// Isolate two crossing decks 7 m apart at the same horizontal coordinates.
// Keep a full suspension footprint and several locator windows on either side.
it('keeps all four wheel rays and surface tags on their own deck at a crossing', async () => {
  const track = parseTrack(lab, 'lab');
  for (const start of [40, 180]) {
    for (let j = -15; j <= 15; j++) {
      const upper = start === 180;
      Object.assign(track.points[start + j]!, {
        x: upper ? 3 * j : 0,
        z: upper ? 0 : -3 * j,
        y: upper ? 7 : 0,
        rx: upper ? 0 : 1,
        rz: upper ? 1 : 0,
        bank: 0,
        grade: 0,
        concrete: upper,
      });
    }
  }
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, 40) });
  try {
    for (const index of [40, 180, 40]) {
      sim.recoverCircuit(index);
      const upper = index === 180;
      const v = sim.getSnapshot();
      for (let j = 0; j < 70; j++) sim.step(makeInput(1));
      expect(v.groundedWheels).toBe(4);
      for (const wheel of v.wheels) {
        expect(wheel.surface).toBe(upper ? 'concrete' : 'asphalt');
        expect(wheel.worldPos.y - sim.getPreset().wheelRadiusM).toBeCloseTo(upper ? 7 : 0, 3);
      }
    }
  } finally {
    sim.dispose();
  }
});
