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

  it('validates purchase, upgrade, earnings, and save JSON round-trip', () => {
    let state = createInitialProgression('ff_compact', 0);
    expect(canPurchaseVehicle(state, 'ff_exec')).toBe(false);
    state = recordTripEarnings(state, 350);
    expect(canPurchaseVehicle(state, 'ff_exec')).toBe(true);
    const bought = purchaseVehicle(state, 'ff_exec');
    expect(bought).not.toBeNull();
    state = bought!;
    expect(state.wallet).toBe(170);
    expect(state.activeVehicleId).toBe('ff_exec');

    expect(canPurchaseUpgrade(state, 'ff_exec', 'suspension')).toBe(true);
    const upgraded = purchaseUpgrade(state, 'ff_exec', 'suspension');
    expect(upgraded).not.toBeNull();
    state = upgraded!;
    expect(state.upgradesByVehicle.ff_exec.suspension).toBe(1);

    const parsed = parseProgressionState(JSON.parse(JSON.stringify(state)));
    expect(parsed).toEqual(state);
    expect(parseProgressionState({ wallet: -10 })).toBeNull();
  });
});
