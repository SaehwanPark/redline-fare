import type { CurbStopStyle, PassengerTier } from '../shared/phase2-types';

export interface PassengerTierSpec {
  readonly tier: PassengerTier;
  readonly label: string;
  readonly shortBadge: string;
  readonly badgeColorCss: string;
  readonly baseFarePer100m: number;
  readonly minBaseFare: number;
  readonly avgSpeedMsForEta: number;
  readonly etaBufferSec: number;
  readonly comfortLongGThreshold: number;
  readonly comfortLatGThreshold: number;
  readonly collisionPenalty: number;
  readonly smoothStopBonus: number;
  readonly skidStopPenalty: number;
  readonly stylishStopBonus: number;
  readonly nearMissValue: number;
  readonly passengerNames: readonly string[];
  readonly pickupLines: readonly string[];
  readonly dropoffLines: Readonly<Record<CurbStopStyle, string>>;
}

export const PASSENGER_TIER_ORDER: readonly PassengerTier[] = ['standard_vip', 'late', 'thrill'];

export const PASSENGER_TIERS: Readonly<Record<PassengerTier, PassengerTierSpec>> = {
  standard_vip: {
    tier: 'standard_vip',
    label: 'VIP Comfort',
    shortBadge: 'VIP',
    badgeColorCss: '#38bdf8',
    baseFarePer100m: 9.5,
    minBaseFare: 18,
    avgSpeedMsForEta: 8.5,
    etaBufferSec: 28,
    comfortLongGThreshold: 0.52,
    comfortLatGThreshold: 0.54,
    collisionPenalty: 26,
    smoothStopBonus: 14,
    skidStopPenalty: 12,
    stylishStopBonus: -4,
    nearMissValue: 0,
    passengerNames: ['Eleanor P.', 'Marcus T.', 'Dr. Chen', 'Grace K.'],
    pickupLines: [
      'Easy on the brakes, please.',
      'Smooth ride to the meeting?',
      'Coffee in hand — keep it steady!',
    ],
    dropoffLines: {
      Smooth: 'Silky smooth stop. Five stars!',
      Skid: 'Whoa — spilled a bit of coffee there.',
      Stylish: 'Bit dramatic for a weekday morning...',
    },
  },
  late: {
    tier: 'late',
    label: 'Running Late',
    shortBadge: 'RUSH',
    badgeColorCss: '#f59e0b',
    baseFarePer100m: 11.0,
    minBaseFare: 22,
    avgSpeedMsForEta: 11.2,
    etaBufferSec: 12,
    comfortLongGThreshold: 0.85,
    comfortLatGThreshold: 0.85,
    collisionPenalty: 14,
    smoothStopBonus: 4,
    skidStopPenalty: 0,
    stylishStopBonus: 5,
    nearMissValue: 6,
    passengerNames: ['Devon R.', 'Sora L.', 'Nikhil B.', 'Tessa M.'],
    pickupLines: [
      'My train leaves in two minutes — punch it!',
      'Cut through the side streets if you can!',
      'Don’t spare the throttle!',
    ],
    dropoffLines: {
      Smooth: 'Made it clean — thanks!',
      Skid: 'Perfect hard stop! Right on the door!',
      Stylish: 'Wild entry, zero time wasted!',
    },
  },
  thrill: {
    tier: 'thrill',
    label: 'Thrill Seeker',
    shortBadge: 'THRILL',
    badgeColorCss: '#f43f5e',
    baseFarePer100m: 10.5,
    minBaseFare: 24,
    avgSpeedMsForEta: 10.5,
    etaBufferSec: 22,
    comfortLongGThreshold: 1.4,
    comfortLatGThreshold: 1.4,
    collisionPenalty: 18,
    smoothStopBonus: 0,
    skidStopPenalty: 0,
    stylishStopBonus: 26,
    nearMissValue: 9,
    passengerNames: ['Jax V.', 'Mina H.', 'Kairo D.', 'Zoe N.'],
    pickupLines: [
      'Let the rear step out around Broad!',
      'Sport or Drift mode — surprise me!',
      'Show me what this chassis can do!',
    ],
    dropoffLines: {
      Smooth: 'Clean, maybe a little tame next time.',
      Skid: 'Nice lock-up into the curb!',
      Stylish: 'WHOA — that slide entry was insane!',
    },
  },
};

export function isPassengerTier(value: unknown): value is PassengerTier {
  return value === 'standard_vip' || value === 'late' || value === 'thrill';
}
