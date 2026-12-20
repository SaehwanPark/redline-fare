import { describe, expect, it } from 'vitest';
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
