import { describe, expect, it } from 'vitest';
import { VEHICLE_PRESETS, VEHICLE_PRESET_ORDER, parseVehiclePreset } from '../src/shared/presets';
import {
  VEHICLE_ECONOMY_CATALOG,
  canPurchaseUpgrade,
  canPurchaseVehicle,
  createInitialProgression,
  parseProgressionState,
  purchaseUpgrade,
  purchaseVehicle,
  recordTripEarnings,
  selectOwnedVehicle,
} from '../src/shared/progression';
import { applyUpgradeLoadout, DEFAULT_UPGRADE_LOADOUT } from '../src/shared/upgrades';

describe('8-vehicle catalog, tuning tradeoffs, and progression', () => {
  it('exposes 8 valid FF/FR/AWD/RR presets passing schema validation', () => {
    expect(VEHICLE_PRESET_ORDER.length).toBe(8);
    const byDt = { FF: 0, FR: 0, AWD: 0, RR: 0 };
    for (const id of VEHICLE_PRESET_ORDER) {
      const p = VEHICLE_PRESETS[id];
      expect(parseVehiclePreset(p)).not.toBeNull();
      byDt[p.drivetrain.type] += 1;
      expect(VEHICLE_ECONOMY_CATALOG[id].farePrestigeMultiplier).toBeGreaterThanOrEqual(1);
    }
    expect(byDt).toEqual({ FF: 2, FR: 2, AWD: 2, RR: 2 });
  });

  it('enforces explicit performance-vs-comfort tradeoffs on upgrades', () => {
    const stock = applyUpgradeLoadout(VEHICLE_PRESETS.ff_compact, DEFAULT_UPGRADE_LOADOUT);
    const tuned = applyUpgradeLoadout(VEHICLE_PRESETS.ff_compact, {
      suspension: 2,
      turbo: 2,
      tires: 2,
      brakes: 2,
    });
    expect(tuned.preset.suspension.springRateNm).toBeGreaterThan(
      stock.preset.suspension.springRateNm,
    );
    expect(tuned.preset.drivetrain.peakTorqueNm).toBeGreaterThan(
      stock.preset.drivetrain.peakTorqueNm,
    );
    expect(tuned.preset.tire.peakMu).toBeGreaterThan(stock.preset.tire.peakMu);
    expect(tuned.preset.brakeForceMaxN).toBeGreaterThan(stock.preset.brakeForceMaxN);

    // Comfort & wet-rail penalties must strictly worsen
    expect(tuned.comfort.rideHarshnessMult).toBeGreaterThan(stock.comfort.rideHarshnessMult);
    expect(tuned.comfort.launchSharpnessMult).toBeGreaterThan(stock.comfort.launchSharpnessMult);
    expect(tuned.comfort.wetRailGripMult).toBeLessThan(stock.comfort.wetRailGripMult);
    expect(tuned.comfort.brakingHarshnessMult).toBeGreaterThan(stock.comfort.brakingHarshnessMult);
  });

  it('preserves legacy balances without inventing past passenger ratings', () => {
    const original = createInitialProgression('ff_compact', 165);
    const legacy = {
      ownedVehicleIds: original.ownedVehicleIds,
      activeVehicleId: original.activeVehicleId,
      wallet: original.wallet,
      completedCalls: 12,
      totalEarnings: 305,
      upgradesByVehicle: { ff_compact: { ...DEFAULT_UPGRADE_LOADOUT, turbo: 1 } },
    };
    const restored = parseProgressionState(legacy)!;
    expect(restored.ratedCalls).toBe(0);
    expect(restored.upgradesByVehicle.ff_compact.turbo).toBe(1);
    const next = recordTripEarnings(recordTripEarnings(restored, 77, 3.5), 54, 4);
    expect(parseProgressionState(JSON.parse(JSON.stringify(next)))).toMatchObject({
      wallet: 296,
      completedCalls: 14,
      ratedCalls: 2,
      totalStars: 7.5,
    });
    expect(parseProgressionState({ ...next, totalStars: 11 })).toBeNull();
    expect(parseProgressionState({ ...next, ratedCalls: 15 })).toBeNull();
  });

  it('rejects unaffordable purchases, unowned selection and damaged saves', () => {
    const state = createInitialProgression('ff_compact', 179);
    expect(canPurchaseVehicle(state, 'ff_exec')).toBe(false);
    expect(purchaseVehicle(state, 'ff_exec')).toBeNull();
    expect(selectOwnedVehicle(state, 'ff_exec')).toBeNull();
    expect(canPurchaseUpgrade(state, 'ff_exec', 'brakes')).toBe(false);
    expect(purchaseUpgrade(state, 'ff_exec', 'brakes')).toBeNull();
    expect(
      purchaseUpgrade(createInitialProgression('ff_compact', 94), 'ff_compact', 'brakes'),
    ).toBeNull();
    expect(
      purchaseUpgrade(createInitialProgression('ff_compact', 95), 'ff_compact', 'brakes')?.wallet,
    ).toBe(0);
    expect(parseProgressionState({ ...state, activeVehicleId: 'ff_exec' })).toBeNull();
    expect(parseProgressionState({ ...state, wallet: -1 })).toBeNull();
    expect(
      parseProgressionState({
        ...state,
        upgradesByVehicle: {
          ...state.upgradesByVehicle,
          ff_compact: { ...DEFAULT_UPGRADE_LOADOUT, turbo: 3 },
        },
      }),
    ).toBeNull();
  });
});
