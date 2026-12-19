import { cloneVehiclePreset, type VehiclePreset } from './presets';

export type UpgradeSlot = 'suspension' | 'turbo' | 'tires' | 'brakes';

export type UpgradeTier = 0 | 1 | 2;

export interface UpgradeLoadout {
  readonly suspension: UpgradeTier;
  readonly turbo: UpgradeTier;
  readonly tires: UpgradeTier;
  readonly brakes: UpgradeTier;
}

export const UPGRADE_SLOTS: readonly UpgradeSlot[] = ['suspension', 'turbo', 'tires', 'brakes'];

export const DEFAULT_UPGRADE_LOADOUT: UpgradeLoadout = {
  suspension: 0,
  turbo: 0,
  tires: 0,
  brakes: 0,
};

export interface UpgradeTierSpec {
  readonly tier: UpgradeTier;
  readonly label: string;
  readonly cost: number;
  readonly perfNote: string;
  readonly comfortNote: string;
}

export const UPGRADE_CATALOG: Readonly<
  Record<UpgradeSlot, readonly [UpgradeTierSpec, UpgradeTierSpec, UpgradeTierSpec]>
> = {
  suspension: [
    {
      tier: 0,
      label: 'Stock Comfort',
      cost: 0,
      perfNote: 'Baseline body roll & travel',
      comfortNote: 'Absorbs cobbles & potholes gently',
    },
    {
      tier: 1,
      label: 'Sport Springs',
      cost: 110,
      perfNote: '+24% spring/ARB stiffness, sharper turn-in',
      comfortNote: '1.45× harsher cobble & pothole jolt',
    },
    {
      tier: 2,
      label: 'Track Coilovers',
      cost: 240,
      perfNote: '+52% spring/ARB stiffness, flat cornering',
      comfortNote: '2.05× harsher ride on rough streets',
    },
  ],
  turbo: [
    {
      tier: 0,
      label: 'Naturally Aspirated',
      cost: 0,
      perfNote: 'Linear torque delivery',
      comfortNote: 'Easy smooth VIP launches',
    },
    {
      tier: 1,
      label: 'Street Turbo',
      cost: 140,
      perfNote: '+22% peak torque, stronger highway pull',
      comfortNote: '1.25× sharper low-speed surge',
    },
    {
      tier: 2,
      label: 'Big Turbo Kit',
      cost: 290,
      perfNote: '+42% peak torque, blistering exits',
      comfortNote: '1.55× surge — spikes G-force if rushed',
    },
  ],
  tires: [
    {
      tier: 0,
      label: 'All-Season Touring',
      cost: 0,
      perfNote: 'Wide forgiving slip plateau',
      comfortNote: 'Best wet trolley rail grip (1.00×)',
    },
    {
      tier: 1,
      label: 'Summer Performance',
      cost: 120,
      perfNote: '+10% dry asphalt peak grip',
      comfortNote: '0.94× wet rail grip, narrower plateau',
    },
    {
      tier: 2,
      label: 'Semi-Slick Compound',
      cost: 260,
      perfNote: '+20% dry asphalt peak grip',
      comfortNote: '0.86× wet rail grip — snappy on steel',
    },
  ],
  brakes: [
    {
      tier: 0,
      label: 'Street Touring Pads',
      cost: 0,
      perfNote: 'Progressive pedal modulation',
      comfortNote: 'Gentle smooth-stop control',
    },
    {
      tier: 1,
      label: 'Sport Ceramic',
      cost: 95,
      perfNote: '+18% stopping force',
      comfortNote: '1.15× firmer bite during abrupt stops',
    },
    {
      tier: 2,
      label: 'Track 6-Piston',
      cost: 210,
      perfNote: '+32% stopping force',
      comfortNote: '1.35× grabby bite — risks Skid Stop',
    },
  ],
};

/**
 * Quantified performance-vs-comfort tradeoff multipliers consumed by Physics, Dispatch, and HUD.
 * Every upgrade improves objective speed/grip/stopping while charging a clear comfort/control price.
 */
export interface ComfortTradeoffMetrics {
  /** Multiplier applied to pothole & cobblestone ride satisfaction penalties (>= 1.0). */
  readonly rideHarshnessMult: number;
  /** Multiplier on longitudinal acceleration harshness sensitivity for VIP passengers. */
  readonly launchSharpnessMult: number;
  /** Wet/trolley-rail grip multiplier (<= 1.0 for grippy summer/semi-slick compounds). */
  readonly wetRailGripMult: number;
  /** Multiplier applied to abrupt braking comfort penalties. */
  readonly brakingHarshnessMult: number;
  /** 0..100 summarized scores for Garage UI bars. */
  readonly perfScoreDelta: number;
  readonly comfortScoreDelta: number;
}

export interface EffectiveVehicleSpec {
  readonly preset: VehiclePreset;
  readonly comfort: ComfortTradeoffMetrics;
}

const SUSP_SPRING_MULT = [1.0, 1.24, 1.52] as const;
const SUSP_ARB_MULT = [1.0, 1.28, 1.58] as const;
const SUSP_ROLL_PITCH_MULT = [1.0, 0.84, 0.7] as const;
const SUSP_HARSHNESS = [1.0, 1.45, 2.05] as const;

const TURBO_TORQUE_MULT = [1.0, 1.22, 1.42] as const;
const TURBO_SHARPNESS = [1.0, 1.25, 1.55] as const;

const TIRE_DRY_MU_MULT = [1.0, 1.1, 1.2] as const;
const TIRE_PLATEAU_MULT = [1.0, 0.88, 0.74] as const;
const TIRE_WET_RAIL_MULT = [1.0, 0.94, 0.86] as const;

const BRAKE_FORCE_MULT = [1.0, 1.18, 1.32] as const;
const BRAKE_HARSHNESS = [1.0, 1.15, 1.35] as const;

/**
 * Pure function applying a vehicle's upgrade loadout to its base physics preset and
 * computing explicit Performance-vs-Comfort tradeoff metrics.
 */
export function applyUpgradeLoadout(
  basePreset: Readonly<VehiclePreset>,
  loadout: Readonly<UpgradeLoadout>,
): EffectiveVehicleSpec {
  const preset = cloneVehiclePreset(basePreset);
  const sT = loadout.suspension;
  const tT = loadout.turbo;
  const trT = loadout.tires;
  const bT = loadout.brakes;

  preset.suspension.springRateNm *= SUSP_SPRING_MULT[sT];
  preset.suspension.bumpDampingNsM *= 1 + sT * 0.14;
  preset.suspension.reboundDampingNsM *= 1 + sT * 0.16;
  preset.suspension.antiRollFrontNm *= SUSP_ARB_MULT[sT];
  preset.suspension.antiRollRearNm *= SUSP_ARB_MULT[sT];
  preset.suspension.pitchRadPerG *= SUSP_ROLL_PITCH_MULT[sT];
  preset.suspension.rollRadPerG *= SUSP_ROLL_PITCH_MULT[sT];

  preset.drivetrain.peakTorqueNm *= TURBO_TORQUE_MULT[tT];
  preset.drivetrain.upshiftRpm = Math.min(
    preset.drivetrain.maxRpm - 300,
    preset.drivetrain.upshiftRpm + tT * 180,
  );

  preset.tire.peakMu *= TIRE_DRY_MU_MULT[trT];
  preset.tire.lateralStiffness *= 1 + trT * 0.08 + sT * 0.05;
  preset.tire.slipAnglePlateauEndRad = Math.max(
    preset.tire.slipAnglePlateauStartRad + 0.05,
    preset.tire.slipAnglePlateauEndRad * TIRE_PLATEAU_MULT[trT],
  );
  preset.tire.slipAngleFloorFactor = Math.max(0.62, preset.tire.slipAngleFloorFactor - trT * 0.04);

  preset.brakeForceMaxN *= BRAKE_FORCE_MULT[bT];

  const comfort: ComfortTradeoffMetrics = {
    rideHarshnessMult: SUSP_HARSHNESS[sT],
    launchSharpnessMult: TURBO_SHARPNESS[tT],
    wetRailGripMult: TIRE_WET_RAIL_MULT[trT],
    brakingHarshnessMult: BRAKE_HARSHNESS[bT],
    perfScoreDelta: sT * 6 + tT * 9 + trT * 7 + bT * 5,
    comfortScoreDelta: -(sT * 12 + tT * 6 + trT * 5 + bT * 4),
  };

  return { preset, comfort };
}

export function isUpgradeTier(value: unknown): value is UpgradeTier {
  return value === 0 || value === 1 || value === 2;
}

export function isUpgradeLoadout(value: unknown): value is UpgradeLoadout {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return (
    isUpgradeTier(r.suspension) &&
    isUpgradeTier(r.turbo) &&
    isUpgradeTier(r.tires) &&
    isUpgradeTier(r.brakes)
  );
}

export function cloneUpgradeLoadout(loadout: Readonly<UpgradeLoadout>): UpgradeLoadout {
  return {
    suspension: loadout.suspension,
    turbo: loadout.turbo,
    tires: loadout.tires,
    brakes: loadout.brakes,
  };
}
