import { describe, expect, it } from 'vitest';
import { parseReplayDocument } from '../src/core/replay';
import {
  VEHICLE_PRESET_ORDER,
  VEHICLE_PRESETS,
  cloneVehiclePreset,
  parseVehiclePreset,
} from '../src/shared/presets';

describe('preset & replay schema guards', () => {
  it('accepts every built-in preset after JSON round-trip', () => {
    for (const id of VEHICLE_PRESET_ORDER) {
      const raw: unknown = JSON.parse(JSON.stringify(VEHICLE_PRESETS[id]));
      const parsed = parseVehiclePreset(raw);
      expect(parsed).not.toBeNull();
      expect(parsed?.id).toBe(id);
    }
  });

  it('rejects malformed presets and inverted slip plateaus', () => {
    const bad = cloneVehiclePreset(VEHICLE_PRESETS.ff_compact);
    bad.tire.slipAnglePlateauEndRad = 0.01;
    bad.tire.slipAnglePlateauStartRad = 0.2;
    expect(parseVehiclePreset(bad)).toBeNull();

    expect(parseVehiclePreset({ id: 'unknown' })).toBeNull();
    expect(parseVehiclePreset(null)).toBeNull();
  });

  it('validates replay documents strictly', () => {
    expect(parseReplayDocument({ schemaVersion: 2 })).toBeNull();
    const valid = parseReplayDocument({
      schemaVersion: 1,
      seed: 42,
      presetId: 'fr_coupe',
      drivingMode: 'Sport',
      dtSec: 1 / 120,
      totalTicks: 10,
      samples: [{ tick: 0, throttle: 1, brake: 0, steer: 0, handbrake: 0, isDigitalSteer: true }],
    });
    expect(valid?.samples).toHaveLength(1);
    const response = (keyboardResponse: unknown) =>
      parseReplayDocument({
        ...valid,
        samples: [{ ...valid?.samples[0], keyboardResponse }],
      });
    expect(response(70)?.samples[0]?.keyboardResponse).toBe(70);
    expect(response(151)).toBeNull();
    expect(response('100')).toBeNull();
    const levels = { response: 120, countersteer: 50, stability: 0 };
    const withAssists = (assists: unknown) =>
      parseReplayDocument({ ...valid, samples: [{ ...valid?.samples[0], assists }] });
    expect(withAssists(levels)?.samples[0]?.assists).toEqual(levels);
    for (const invalid of [
      {},
      null,
      { ...levels, response: 49 },
      { ...levels, countersteer: 1.5 },
      { ...levels, stability: 101 },
    ])
      expect(withAssists(invalid)).toBeNull();
  });
});
