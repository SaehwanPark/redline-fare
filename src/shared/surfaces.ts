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
