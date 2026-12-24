import { STOCK_ASSISTS, type DriverSettings } from './driver-settings';
import { PHYSICS_VERSION } from './circuit/timing';
import type { VehicleId } from './presets';
import type { Track } from './circuit/track';
import type { TimeOfDay } from './phase2-types';

export interface MountainDuel {
  rule: 'classic' | 'breakaway';
  leader: 0 | 1;
  opponent: VehicleId | null;
}
export interface MountainSetup {
  duel?: MountainDuel | null;
  drill: Drill | null;
  uphill: boolean;
  car: VehicleId;
  time: TimeOfDay;
}

export function recoveryPoint(track: Track, index: number) {
  let safe = 10;
  for (const i of track.recovery) {
    if (i > index) break;
    if (i > safe && track.points[i]!.s < track.length) safe = i;
  }
  return safe;
}

export const drills = ['entry', 'complex', 'switchbacks'] as const;
export type Drill = (typeof drills)[number];
export function drillLabel(drill: Drill, en: boolean) {
  return (
    en ? ['Fast entry', 'Linked turns', 'Switchbacks'] : ['고속 진입', '복합 코너', '연속 헤어핀']
  )[drills.indexOf(drill)]!;
}
export function mountainSection(track: Track, drill: Drill | null) {
  const up = track.direction === 'reverse';
  const L = track.length;
  switch (drill) {
    case 'entry':
      return { name: drill, from: up ? L - 2030 : 0, to: up ? L - 680 : 1850 };
    case 'complex':
      return { name: drill, from: up ? L - 5100 : 3020, to: up ? L - 3850 : 4350 };
    case 'switchbacks':
      return { name: drill, from: up ? L - 7520 : 6340, to: up ? L - 6340 : 7520 };
    default:
      return { name: 'Full', from: 0, to: L };
  }
}
export function mountainKey(track: Track, car: VehicleId, settings: DriverSettings) {
  return [
    'redline-fare',
    'mountain',
    track.id,
    track.version,
    track.direction,
    'full',
    car,
    'stock',
    1,
    'Sport',
    PHYSICS_VERSION,
    STOCK_ASSISTS.response,
    STOCK_ASSISTS.countersteer,
    STOCK_ASSISTS.stability,
    settings.scheme,
    settings.keyboard,
    settings.mouse,
  ].join(':');
}
