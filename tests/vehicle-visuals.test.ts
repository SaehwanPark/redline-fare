import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildWheel } from '../src/renderer/alloy-wheel';
import { buildCoachwork } from '../src/renderer/vehicle-coachwork';
import { VEHICLE_PRESETS } from '../src/shared/presets';

describe('garage body geometry', () => {
  it('keeps the lamp faces clear of the paint for every vehicle', () => {
    for (const preset of Object.values(VEHICLE_PRESETS)) {
      const parts = buildCoachwork(preset);
      function bounds(key: keyof typeof parts) {
        const geometry = parts[key].build();
        geometry.computeBoundingBox();
        geometry.dispose();
        const box = geometry.boundingBox;
        if (!box || box.isEmpty()) throw Error('Missing ' + key);
        return box;
      }
      const body = bounds('paint');
      expect(body.min.z).toBeCloseTo(-preset.halfLengthM, 1);
      expect(body.max.z).toBeCloseTo(preset.halfLengthM, 1);
      expect(bounds('heads').min.z).toBeLessThan(body.min.z);
      for (const key of ['hazards', 'reverse', 'brakes'] as const) {
        expect(bounds(key).max.z).toBeGreaterThan(body.max.z);
      }
    }
  });
});

// Recorded upper bounds include the former pillar tips and exclude the wheels.
it('keeps the launch dimensions with finite normals and fewer triangles for each model', () => {
  const heights = {
    ff_compact: 0.505,
    ff_exec: 0.5238,
    fr_coupe: 0.351,
    fr_grand: 0.3414,
    awd_hatch: 0.505,
    awd_rally: 0.505,
    rr_targa: 0.3318,
    rr_classic: 0.3221,
  };
  for (const p of Object.values(VEHICLE_PRESETS)) {
    const wheel = buildWheel(p.id);
    const wheelCost = wheel.getAttribute('position').count / 3;
    wheel.dispose();
    expect(wheelCost).toBeLessThan(1200);
    const box = new THREE.Box3();
    let total = 4 * wheelCost;
    for (const [name, batch] of Object.entries(buildCoachwork(p))) {
      const g = batch.build();
      g.computeBoundingBox();
      box.union(g.boundingBox!);
      const n = g.getAttribute('normal');
      let error = 0;
      for (let i = 0; i < n.count; i++)
        error = Math.max(error, Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1));
      expect(error, name).toBeLessThan(0.001);
      total += n.count / 3;
      g.dispose();
    }
    expect(total).toBeLessThan(11818);
    expect(box.min.x).toBeCloseTo(-p.halfWidthM - 0.224, 4);
    expect(box.max.x).toBeCloseTo(p.halfWidthM + 0.224, 4);
    expect(box.min.z).toBeCloseTo(-p.halfLengthM - 0.044, 4);
    expect(box.max.z).toBeCloseTo(p.halfLengthM + 0.047, 4);
    expect(box.min.y).toBeCloseTo(-0.807, 4);
    expect(box.max.y).toBeCloseTo(heights[p.id], 4);
  }
});
