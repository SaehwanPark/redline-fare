import { isVehicleId, VEHICLE_PRESET_ORDER } from './presets';
import type { VehicleId } from './types';
import {
  DEFAULT_UPGRADE_LOADOUT,
  UPGRADE_CATALOG,
  isUpgradeLoadout,
  type UpgradeLoadout,
  type UpgradeSlot,
  type UpgradeTier,
} from './upgrades';

export type VehicleTierClass = 'starter' | 'vip_black' | 'sport' | 'endgame';

export interface VehicleEconomyMeta {
  readonly id: VehicleId;
  readonly price: number;
  readonly tierClass: VehicleTierClass;
  /** Multiplier on base/VIP fare rewarded for operating a higher-class chassis. */
  readonly farePrestigeMultiplier: number;
  readonly basePerfScore: number; // 0..100 display rating
  readonly baseComfortScore: number; // 0..100 display rating
  readonly tagline: string;
}

/**
 * Starter (FF $0) -> Executive VIP -> FR/AWD Sport -> Endgame Classic RR ($1850) progression.
 * Typical call payout averages $55-$120, reaching the endgame RR in ~20-28 rides with upgrades.
 */
export const VEHICLE_ECONOMY_CATALOG: Readonly<Record<VehicleId, VehicleEconomyMeta>> = {
  ff_compact: {
    id: 'ff_compact',
    price: 0,
    tierClass: 'starter',
    farePrestigeMultiplier: 1.0,
    basePerfScore: 46,
    baseComfortScore: 78,
    tagline: 'Starter FF commuter — forgiving grip & soft ride.',
  },
  ff_exec: {
    id: 'ff_exec',
    price: 180,
    tierClass: 'vip_black',
    farePrestigeMultiplier: 1.22,
    basePerfScore: 54,
    baseComfortScore: 94,
    tagline: 'Executive sedan with a 22% base fare bonus.',
  },
  fr_coupe: {
    id: 'fr_coupe',
    price: 320,
    tierClass: 'sport',
    farePrestigeMultiplier: 1.18,
    basePerfScore: 69,
    baseComfortScore: 68,
    tagline: 'Crisp rear-drive coupe — joyful exit oversteer.',
  },
  awd_hatch: {
    id: 'awd_hatch',
    price: 520,
    tierClass: 'sport',
    farePrestigeMultiplier: 1.24,
    basePerfScore: 75,
    baseComfortScore: 74,
    tagline: 'All-weather grip king on cobbles & wet trolley rails.',
  },
  fr_grand: {
    id: 'fr_grand',
    price: 720,
    tierClass: 'vip_black',
    farePrestigeMultiplier: 1.34,
    basePerfScore: 81,
    baseComfortScore: 80,
    tagline: 'Fast grand tourer built for I-676 & Kelly Drive.',
  },
  awd_rally: {
    id: 'awd_rally',
    price: 980,
    tierClass: 'sport',
    farePrestigeMultiplier: 1.32,
    basePerfScore: 88,
    baseComfortScore: 60,
    tagline: 'Turbo AWD rocket with razor-sharp corner launch.',
  },
  rr_targa: {
    id: 'rr_targa',
    price: 1380,
    tierClass: 'endgame',
    farePrestigeMultiplier: 1.44,
    basePerfScore: 91,
    baseComfortScore: 62,
    tagline: 'Classic rear-engine balance with lift-off rotation.',
  },
  rr_classic: {
    id: 'rr_classic',
    price: 1850,
    tierClass: 'endgame',
    farePrestigeMultiplier: 1.58,
    basePerfScore: 97,
    baseComfortScore: 56,
    tagline: 'Heritage RR icon — apex predator of Redline Fare.',
  },
};

export type LicenseStage = 'learner' | 'skills' | 'issued';
export interface ProgressionState {
  readonly schema: 2;
  readonly license: LicenseStage;
  readonly wallet: number;
  readonly totalEarnings: number;
  readonly completedCalls: number;
  /** Earlier saves recorded trips but did not store the passenger ratings. */
  readonly ratedCalls: number;
  readonly totalStars: number;
  readonly ownedVehicleIds: readonly VehicleId[];
  readonly activeVehicleId: VehicleId;
  readonly upgradesByVehicle: Readonly<Record<VehicleId, UpgradeLoadout>>;
}

export function createInitialProgression(
  startingVehicleId: VehicleId = 'ff_compact',
  startingWallet = 0,
): ProgressionState {
  const upgrades = {} as Record<VehicleId, UpgradeLoadout>;
  for (const id of VEHICLE_PRESET_ORDER) {
    upgrades[id] = { ...DEFAULT_UPGRADE_LOADOUT };
  }
  return {
    schema: 2,
    license: 'learner',
    wallet: startingWallet,
    totalEarnings: 0,
    completedCalls: 0,
    ratedCalls: 0,
    totalStars: 0,
    ownedVehicleIds: [startingVehicleId],
    activeVehicleId: startingVehicleId,
    upgradesByVehicle: upgrades,
  };
}

export function passExam(state: ProgressionState, exam: 'skills' | 'road'): ProgressionState {
  if (exam === 'skills' && state.license === 'learner') return { ...state, license: 'skills' };
  if (exam === 'road' && state.license === 'skills') return { ...state, license: 'issued' };
  return state;
}

export function canPurchaseVehicle(state: Readonly<ProgressionState>, id: VehicleId): boolean {
  if (state.ownedVehicleIds.includes(id)) return false;
  return state.wallet >= VEHICLE_ECONOMY_CATALOG[id].price;
}

export function purchaseVehicle(
  state: Readonly<ProgressionState>,
  id: VehicleId,
): ProgressionState | null {
  if (!canPurchaseVehicle(state, id)) return null;
  const price = VEHICLE_ECONOMY_CATALOG[id].price;
  return {
    ...state,
    wallet: state.wallet - price,
    ownedVehicleIds: [...state.ownedVehicleIds, id],
    activeVehicleId: id,
  };
}

export function selectOwnedVehicle(
  state: Readonly<ProgressionState>,
  id: VehicleId,
): ProgressionState | null {
  if (!state.ownedVehicleIds.includes(id)) return null;
  return {
    ...state,
    activeVehicleId: id,
  };
}

export function getNextUpgradeTier(
  state: Readonly<ProgressionState>,
  vehicleId: VehicleId,
  slot: UpgradeSlot,
): UpgradeTier | null {
  const current = state.upgradesByVehicle[vehicleId]?.[slot] ?? 0;
  if (current === 0) return 1;
  if (current === 1) return 2;
  return null;
}

export function canPurchaseUpgrade(
  state: Readonly<ProgressionState>,
  vehicleId: VehicleId,
  slot: UpgradeSlot,
): boolean {
  if (!state.ownedVehicleIds.includes(vehicleId)) return false;
  const nextTier = getNextUpgradeTier(state, vehicleId, slot);
  if (nextTier === null) return false;
  return state.wallet >= UPGRADE_CATALOG[slot][nextTier].cost;
}

export function purchaseUpgrade(
  state: Readonly<ProgressionState>,
  vehicleId: VehicleId,
  slot: UpgradeSlot,
): ProgressionState | null {
  if (!canPurchaseUpgrade(state, vehicleId, slot)) return null;
  const nextTier = getNextUpgradeTier(state, vehicleId, slot);
  if (nextTier === null) return null;
  const cost = UPGRADE_CATALOG[slot][nextTier].cost;
  const prevLoadout = state.upgradesByVehicle[vehicleId] ?? DEFAULT_UPGRADE_LOADOUT;
  return {
    ...state,
    wallet: state.wallet - cost,
    upgradesByVehicle: {
      ...state.upgradesByVehicle,
      [vehicleId]: {
        ...prevLoadout,
        [slot]: nextTier,
      },
    },
  };
}

export function recordTripEarnings(
  state: Readonly<ProgressionState>,
  payout: number,
  stars: number,
): ProgressionState {
  const safe = Math.max(0, Math.round(payout));
  return {
    ...state,
    wallet: state.wallet + safe,
    totalEarnings: state.totalEarnings + safe,
    completedCalls: state.completedCalls + 1,
    ratedCalls: state.ratedCalls + 1,
    totalStars: state.totalStars + stars,
  };
}

export function getNextUnlockTarget(
  state: Readonly<ProgressionState>,
): { id: VehicleId; price: number; remaining: number } | null {
  let best: { id: VehicleId; price: number } | null = null;
  for (const id of VEHICLE_PRESET_ORDER) {
    if (state.ownedVehicleIds.includes(id)) continue;
    const price = VEHICLE_ECONOMY_CATALOG[id].price;
    if (best === null || price < best.price) {
      best = { id, price };
    }
  }
  if (!best) return null;
  return {
    id: best.id,
    price: best.price,
    remaining: Math.max(0, best.price - state.wallet),
  };
}

const progressionFields = new Set([
  'schema',
  'license',
  'wallet',
  'totalEarnings',
  'completedCalls',
  'ratedCalls',
  'totalStars',
  'ownedVehicleIds',
  'activeVehicleId',
  'upgradesByVehicle',
]);
export function parseProgressionState(raw: unknown): ProgressionState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const previous = !('schema' in r) && !('license' in r);
  if (Object.keys(r).some((k) => !progressionFields.has(k)) || (!previous && r.schema !== 2))
    return null;
  const license = previous ? 'issued' : r.license;
  if (license !== 'learner' && license !== 'skills' && license !== 'issued') return null;
  if (
    typeof r.wallet !== 'number' ||
    !Number.isSafeInteger(r.wallet) ||
    r.wallet < 0 ||
    typeof r.totalEarnings !== 'number' ||
    !Number.isSafeInteger(r.totalEarnings) ||
    r.totalEarnings < 0 ||
    typeof r.completedCalls !== 'number' ||
    !Number.isSafeInteger(r.completedCalls) ||
    r.completedCalls < 0 ||
    !Array.isArray(r.ownedVehicleIds) ||
    r.ownedVehicleIds.length === 0 ||
    !r.ownedVehicleIds.every((id) => isVehicleId(id)) ||
    !isVehicleId(r.activeVehicleId) ||
    !r.ownedVehicleIds.includes(r.activeVehicleId) ||
    typeof r.upgradesByVehicle !== 'object' ||
    Array.isArray(r.upgradesByVehicle) ||
    r.upgradesByVehicle === null
  ) {
    return null;
  }

  const legacy = r.ratedCalls === undefined && r.totalStars === undefined;
  const ratedCalls = legacy ? 0 : r.ratedCalls;
  const totalStars = legacy ? 0 : r.totalStars;
  if (
    typeof ratedCalls !== 'number' ||
    !Number.isSafeInteger(ratedCalls) ||
    ratedCalls < 0 ||
    ratedCalls > r.completedCalls ||
    typeof totalStars !== 'number' ||
    !Number.isSafeInteger(totalStars * 2) ||
    totalStars < ratedCalls ||
    totalStars > ratedCalls * 5
  )
    return null;

  const rawUpgrades = r.upgradesByVehicle as Record<string, unknown>;
  if (
    previous &&
    (new Set(r.ownedVehicleIds).size !== r.ownedVehicleIds.length ||
      Object.keys(rawUpgrades).some((id) => !isVehicleId(id)))
  )
    return null;
  const upgrades = {} as Record<VehicleId, UpgradeLoadout>;
  for (const id of VEHICLE_PRESET_ORDER) {
    const candidate = rawUpgrades[id];
    if (candidate === undefined && !r.ownedVehicleIds.includes(id)) {
      upgrades[id] = { ...DEFAULT_UPGRADE_LOADOUT };
      continue;
    }
    if (!isUpgradeLoadout(candidate) || (previous && Object.keys(candidate).length !== 4))
      return null;
    upgrades[id] = {
      suspension: candidate.suspension,
      turbo: candidate.turbo,
      tires: candidate.tires,
      brakes: candidate.brakes,
    };
  }

  return {
    schema: 2,
    license,
    wallet: r.wallet,
    totalEarnings: r.totalEarnings,
    completedCalls: r.completedCalls,
    ratedCalls,
    totalStars,
    ownedVehicleIds: [...new Set(r.ownedVehicleIds)],
    activeVehicleId: r.activeVehicleId,
    upgradesByVehicle: upgrades,
  };
}
