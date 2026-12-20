import type { TimeOfDay } from './phase2-types';

export const TIME_STAGE_ORDER: readonly TimeOfDay[] = [
  'morning_rush',
  'midday',
  'evening_rush',
  'late_night',
];

export interface TimeStageLighting {
  readonly skyHex: number;
  readonly fogHex: number;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly sunHex: number;
  readonly sunIntensity: number;
  readonly sunElevationDeg: number;
  readonly sunAzimuthDeg: number;
  readonly hemiSkyHex: number;
  readonly hemiGroundHex: number;
  readonly hemiIntensity: number;
  readonly headlightIntensity: number;
  /** 0 = daylight, 1 = full night accent glow (Boathouse Row / streetlights / beacons). */
  readonly nightGlowFactor: number;
}

export interface TimeStageMeta {
  readonly id: TimeOfDay;
  readonly label: string;
  readonly shortLabel: string;
  readonly clockStartHour: number;
  readonly clockLabel: string;
  readonly durationSec: number;
  readonly thrillCallWeight: number;
  readonly lateCallWeight: number;
  readonly lighting: TimeStageLighting;
}

export const TIME_STAGE_META: Readonly<Record<TimeOfDay, TimeStageMeta>> = {
  morning_rush: {
    id: 'morning_rush',
    label: 'Morning Rush',
    shortLabel: 'AM Rush',
    clockStartHour: 7.5,
    clockLabel: '07:30',
    durationSec: 120,
    thrillCallWeight: 0.15,
    lateCallWeight: 0.45,
    lighting: {
      skyHex: 0xfed7aa,
      fogHex: 0xfde6c4,
      fogNear: 120,
      fogFar: 520,
      sunHex: 0xffedd5,
      sunIntensity: 1.95,
      sunElevationDeg: 24,
      sunAzimuthDeg: 105,
      hemiSkyHex: 0xe0f2fe,
      hemiGroundHex: 0x78716c,
      hemiIntensity: 1.35,
      headlightIntensity: 1.2,
      nightGlowFactor: 0.2,
    },
  },
  midday: {
    id: 'midday',
    label: 'Midday',
    shortLabel: 'Midday',
    clockStartHour: 12.5,
    clockLabel: '12:30',
    durationSec: 120,
    thrillCallWeight: 0.2,
    lateCallWeight: 0.3,
    lighting: {
      skyHex: 0xdbeafe,
      fogHex: 0xdbeafe,
      fogNear: 165,
      fogFar: 680,
      sunHex: 0xfffbeb,
      sunIntensity: 2.15,
      sunElevationDeg: 66,
      sunAzimuthDeg: 205,
      hemiSkyHex: 0xf8fafc,
      hemiGroundHex: 0x94a3b8,
      hemiIntensity: 1.58,
      headlightIntensity: 0.65,
      nightGlowFactor: 0.0,
    },
  },
  evening_rush: {
    id: 'evening_rush',
    label: 'Evening Rush',
    shortLabel: 'PM Rush',
    clockStartHour: 18.0,
    clockLabel: '18:00',
    durationSec: 120,
    thrillCallWeight: 0.32,
    lateCallWeight: 0.42,
    lighting: {
      skyHex: 0xff9850,
      fogHex: 0xf69c70,
      fogNear: 63,
      fogFar: 460,
      sunHex: 0xffb561,
      sunIntensity: 2.48,
      sunElevationDeg: 9,
      sunAzimuthDeg: 216,
      hemiSkyHex: 0xc9d7ff,
      hemiGroundHex: 0x8b7f94,
      hemiIntensity: 1.19,
      headlightIntensity: 2.1,
      nightGlowFactor: 0.65,
    },
  },
  late_night: {
    id: 'late_night',
    label: 'Late Night',
    shortLabel: 'Night',
    clockStartHour: 1.0,
    clockLabel: '01:00',
    durationSec: 120,
    thrillCallWeight: 0.56,
    lateCallWeight: 0.24,
    lighting: {
      skyHex: 0x253351,
      fogHex: 0x253351,
      fogNear: 85,
      fogFar: 380,
      sunHex: 0x93c5fd,
      sunIntensity: 0.54,
      sunElevationDeg: 38,
      sunAzimuthDeg: 215,
      // Keep the unlit side of cars and the road distinct after tone mapping.
      hemiSkyHex: 0xc1d9fe,
      hemiGroundHex: 0x8ba1bd,
      hemiIntensity: 1.245,
      headlightIntensity: 3.1,
      nightGlowFactor: 1.0,
    },
  },
};

export interface TimeCycleSnapshot {
  readonly timeOfDay: TimeOfDay;
  readonly label: string;
  readonly clockLabel: string;
  readonly stageProgress01: number;
  readonly cycleElapsedSec: number;
  readonly autoCycleEnabled: boolean;
}

export function getStageDurationSec(timeOfDay: TimeOfDay): number {
  return TIME_STAGE_META[timeOfDay].durationSec;
}

export function nextTimeOfDay(current: TimeOfDay): TimeOfDay {
  const idx = TIME_STAGE_ORDER.indexOf(current);
  return TIME_STAGE_ORDER[(idx + 1) % TIME_STAGE_ORDER.length] ?? 'midday';
}

export function isTimeOfDay(value: unknown): value is TimeOfDay {
  return (
    value === 'morning_rush' ||
    value === 'midday' ||
    value === 'evening_rush' ||
    value === 'late_night'
  );
}

/**
 * Pure time-of-day progression helper returning updated stage, clock label, and transition flag.
 */
export function advanceTimeCycle(
  currentStage: TimeOfDay,
  stageElapsedSec: number,
  dt: number,
  autoCycleEnabled: boolean,
  out = {
    timeOfDay: currentStage,
    stageElapsedSec,
    stageProgress01: 0,
    changed: false,
    clockLabel: '',
  },
): {
  timeOfDay: TimeOfDay;
  stageElapsedSec: number;
  stageProgress01: number;
  changed: boolean;
  clockLabel: string;
} {
  let stage = currentStage;
  let elapsed = stageElapsedSec;
  let changed = false;

  if (autoCycleEnabled) {
    elapsed += dt;
    const dur = getStageDurationSec(stage);
    if (elapsed >= dur) {
      elapsed -= dur;
      stage = nextTimeOfDay(stage);
      changed = true;
    }
  }

  const meta = TIME_STAGE_META[stage];
  const progress = Math.max(0, Math.min(1, elapsed / meta.durationSec));
  out.timeOfDay = stage;
  out.stageElapsedSec = elapsed;
  out.stageProgress01 = progress;
  out.changed = changed;
  out.clockLabel = meta.clockLabel;
  return out;
}
