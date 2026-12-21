import type { SurfaceTag } from './types';

export interface SurfaceDefinition {
  readonly tag: SurfaceTag;
  readonly label: string;
  /** Peak lateral/longitudinal grip multiplier relative to dry asphalt (1.0). */
  readonly gripMultiplier: number;
  /** Rolling resistance coefficient multiplier. */
  readonly rollingResistance: number;
  /** High-frequency bump amplitude in meters for cobblestone/rail feel. */
  readonly bumpAmplitudeM: number;
  /** Spatial frequency of surface bumps (cycles per meter). */
  readonly bumpSpatialFreq: number;
  /** Audio rumble gain (0..1). */
  readonly rumbleGain: number;
  /** Tire screech pitch multiplier. */
  readonly skidPitchScale: number;
  /** Hex color used by whitebox track renderer and HUD badge. */
  readonly colorHex: number;
  readonly badgeColorCss: string;
}

export const SURFACES: Readonly<Record<SurfaceTag, SurfaceDefinition>> = {
  kerb: {
    tag: 'kerb',
    label: 'Kerb',
    gripMultiplier: 0.84,
    rollingResistance: 1.25,
    bumpAmplitudeM: 0.014,
    bumpSpatialFreq: 1.4,
    rumbleGain: 0.96,
    skidPitchScale: 1.12,
    colorHex: 0xbf3340,
    badgeColorCss: '#ff8366',
  },
  grass: {
    tag: 'grass',
    label: 'Grass',
    gripMultiplier: 0.48,
    rollingResistance: 4,
    bumpAmplitudeM: 0.018,
    bumpSpatialFreq: 0.8,
    rumbleGain: 0.72,
    skidPitchScale: 0.65,
    colorHex: 0x567331,
    badgeColorCss: '#a9cf72',
  },
  concrete: {
    tag: 'concrete',
    label: 'Concrete',
    gripMultiplier: 0.94,
    rollingResistance: 1.1,
    bumpAmplitudeM: 0.005,
    bumpSpatialFreq: 0.3,
    rumbleGain: 0.38,
    skidPitchScale: 1.04,
    colorHex: 0xb9b5a8,
    badgeColorCss: '#ddd9ce',
  },
  asphalt: {
    tag: 'asphalt',
    label: 'Asphalt',
    gripMultiplier: 1.0,
    rollingResistance: 1.0,
    bumpAmplitudeM: 0.002,
    bumpSpatialFreq: 0.45,
    rumbleGain: 0.08,
    skidPitchScale: 1.0,
    colorHex: 0x3b3f46,
    badgeColorCss: '#60a5fa',
  },
  cobblestone: {
    tag: 'cobblestone',
    label: 'Cobblestone',
    gripMultiplier: 0.78,
    rollingResistance: 1.35,
    bumpAmplitudeM: 0.022,
    bumpSpatialFreq: 2.8,
    rumbleGain: 0.85,
    skidPitchScale: 0.84,
    colorHex: 0x7c6f64,
    badgeColorCss: '#f59e0b',
  },
  trolley_rail: {
    tag: 'trolley_rail',
    label: 'Trolley Rail',
    gripMultiplier: 0.55,
    rollingResistance: 0.9,
    bumpAmplitudeM: 0.012,
    bumpSpatialFreq: 1.6,
    rumbleGain: 0.65,
    skidPitchScale: 1.25,
    colorHex: 0x4b5563,
    badgeColorCss: '#f43f5e',
  },
};

export const SURFACE_TAGS: readonly SurfaceTag[] = ['asphalt', 'cobblestone', 'trolley_rail'];

export function isSurfaceTag(value: unknown): value is SurfaceTag {
  return value === 'asphalt' || value === 'cobblestone' || value === 'trolley_rail';
}
