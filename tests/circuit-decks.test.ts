import { CircuitField } from '../src/core/competition/field';
import { BattleJudge, defaultBattle } from '../src/shared/circuit/battle';
import { expect, it } from 'vitest';
import { HeadlessSimulation } from '../src/core/simulation';
import { circuitLayout, parseTrack } from '../src/shared/circuit/track';
import { makeInput } from '../dev/headless/scenarios';
import lab from '../dev/circuit/lab.json';

// Isolate two crossing decks 7 m apart at the same horizontal coordinates.
// Keep a full suspension footprint and several locator windows on either side.
function crossing() {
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
  return track;
}

it('keeps all four wheel rays and surface tags on their own deck at a crossing', async () => {
  const track = crossing();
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

it('keeps the leader hundreds of metres ahead as two live cars cross in plan', async () => {
  const track = crossing();
  const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, 39), seed: 71 });
  try {
    const preset = sim.getPreset();
    const field = new CircuitField(
      sim,
      track,
      [39, 179].map((start) => ({ start, mode: 'Sport', preset, speed: 6 })),
      71,
    );
    const [a, b] = field.cars;
    const judge = new BattleJudge(defaultBattle, 2 * preset.halfLengthM);
    let nearest = Infinity;
    for (let tick = 1; tick <= 150; tick++) {
      field.roll(6);
      const lower = a!.state.position,
        upper = b!.state.position;
      nearest = Math.min(nearest, Math.hypot(upper.x - lower.x, upper.z - lower.z));
      expect(upper.y - lower.y).toBeGreaterThan(6);
      expect(b!.loc.s - a!.loc.s).toBeGreaterThan(450);
      judge.advance(
        tick,
        field.cars.map((c) => ({ distance: c.loc.s, finish: -1, fault: null, inside: true })),
        !!a!.contact.mask,
      );
    }
    expect(nearest).toBeLessThan(0.1);
    expect(a!.contact.impacts).toBe(0);
    expect(judge.held).toBe(0);
    expect(judge.decision).toBe('running');
  } finally {
    sim.dispose();
  }
});
