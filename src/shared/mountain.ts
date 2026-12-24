import type { VehicleId } from './presets';
import type { Track } from './circuit/track';
import type { TimeOfDay } from './phase2-types';

export interface MountainSetup {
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
