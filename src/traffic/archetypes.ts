import type { NpcArchetype, TimeOfDay } from '../shared/phase2-types';
import type { DistrictTag } from '../shared/road-graph';

export interface ArchetypeSpec {
  readonly archetype: NpcArchetype;
  readonly spawnWeight: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly speedScale: number; // multiplier on edge speed limit
  readonly maxAccelMs2: number;
  readonly comfortDecelMs2: number;
  readonly minHeadwayM: number;
  readonly desiredTimeHeadwaySec: number;
  readonly paletteHex: readonly number[];
}

/**
 * 5 NPC archetypes matching SSOT spawn ratios:
 * commuter ~62%, heavy (SEPTA bus / delivery) ~15%, double_parked ~10%, lane_changer ~8%, hesitant ~5%.
 */
export const NPC_ARCHETYPES: Readonly<Record<NpcArchetype, ArchetypeSpec>> = {
  commuter: {
    archetype: 'commuter',
    spawnWeight: 0.62,
    lengthM: 4.3,
    widthM: 1.85,
    heightM: 1.48,
    speedScale: 0.88,
    maxAccelMs2: 2.3,
    comfortDecelMs2: 3.1,
    minHeadwayM: 2.8,
    desiredTimeHeadwaySec: 1.35,
    paletteHex: [0xcbd5e1, 0x94a3b8, 0x64748b, 0x475569, 0x3b82f6, 0xe2e8f0],
  },
  heavy: {
    archetype: 'heavy',
    spawnWeight: 0.15,
    lengthM: 8.6,
    widthM: 2.45,
    heightM: 2.85,
    speedScale: 0.68,
    maxAccelMs2: 1.35,
    comfortDecelMs2: 2.3,
    minHeadwayM: 4.2,
    desiredTimeHeadwaySec: 1.8,
    paletteHex: [0xdbeafe, 0xfef3c7, 0xe2e8f0], // SEPTA blue-silver / delivery box cream
  },
  double_parked: {
    archetype: 'double_parked',
    spawnWeight: 0.1,
    lengthM: 4.4,
    widthM: 1.88,
    heightM: 1.52,
    speedScale: 0,
    maxAccelMs2: 0,
    comfortDecelMs2: 0,
    minHeadwayM: 2.0,
    desiredTimeHeadwaySec: 1.0,
    paletteHex: [0x1e293b, 0x7f1d1d, 0x334155, 0xf8fafc],
  },
  lane_changer: {
    archetype: 'lane_changer',
    spawnWeight: 0.08,
    lengthM: 4.4,
    widthM: 1.88,
    heightM: 1.42,
    speedScale: 1.06,
    maxAccelMs2: 3.1,
    comfortDecelMs2: 3.5,
    minHeadwayM: 2.2,
    desiredTimeHeadwaySec: 1.05,
    paletteHex: [0xdc2626, 0xea580c, 0x0f172a, 0x2563eb],
  },
  hesitant: {
    archetype: 'hesitant',
    spawnWeight: 0.05,
    lengthM: 4.0,
    widthM: 1.8,
    heightM: 1.54,
    speedScale: 0.72,
    maxAccelMs2: 1.8,
    comfortDecelMs2: 2.8,
    minHeadwayM: 3.6,
    desiredTimeHeadwaySec: 1.9,
    paletteHex: [0x16a34a, 0xfacc15, 0x0d9488],
  },
};

export const NPC_ARCHETYPE_ORDER: readonly NpcArchetype[] = [
  'commuter',
  'heavy',
  'double_parked',
  'lane_changer',
  'hesitant',
];

export interface TimeOfDayTrafficProfile {
  readonly timeOfDay: TimeOfDay;
  readonly targetNpcCount: number;
  readonly doubleParkedScale: number;
  readonly speedScale: number;
  readonly districtDensity: Readonly<Record<DistrictTag, number>>;
}

export const TIME_OF_DAY_PROFILES: Readonly<Record<TimeOfDay, TimeOfDayTrafficProfile>> = {
  morning_rush: {
    timeOfDay: 'morning_rush',
    targetNpcCount: 38,
    doubleParkedScale: 1.25,
    speedScale: 0.88,
    districtDensity: { center_city: 1.35, highway: 1.4, parkway: 0.95, old_city: 0.9 },
  },
  midday: {
    timeOfDay: 'midday',
    targetNpcCount: 28,
    doubleParkedScale: 1.0,
    speedScale: 1.0,
    districtDensity: { center_city: 1.15, highway: 0.95, parkway: 1.05, old_city: 1.05 },
  },
  evening_rush: {
    timeOfDay: 'evening_rush',
    targetNpcCount: 44,
    doubleParkedScale: 1.35,
    speedScale: 0.82,
    districtDensity: { center_city: 1.4, highway: 1.45, parkway: 1.1, old_city: 1.0 },
  },
  late_night: {
    timeOfDay: 'late_night',
    targetNpcCount: 14,
    doubleParkedScale: 0.4,
    speedScale: 1.18,
    districtDensity: { center_city: 0.85, highway: 0.65, parkway: 0.8, old_city: 0.9 },
  },
};

/** Selects an NPC archetype deterministically from a uniform sample in [0, 1). */
export function pickNpcArchetype(sample01: number, doubleParkedScale = 1.0): NpcArchetype {
  const adjustedWeights: number[] = NPC_ARCHETYPE_ORDER.map((key) => {
    const base = NPC_ARCHETYPES[key].spawnWeight;
    return key === 'double_parked' ? base * doubleParkedScale : base;
  });
  const total = adjustedWeights.reduce((acc, w) => acc + w, 0);
  let target = Math.max(0, Math.min(0.999999, sample01)) * total;
  for (let i = 0; i < NPC_ARCHETYPE_ORDER.length; i += 1) {
    target -= adjustedWeights[i] ?? 0;
    if (target <= 0) {
      return NPC_ARCHETYPE_ORDER[i] ?? 'commuter';
    }
  }
  return 'commuter';
}
