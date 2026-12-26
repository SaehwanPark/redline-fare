import { isSport, sports } from '../fleet';
import { mountainPreset } from '../mountain-cars';
import type { MountainModel } from '../types';
import { guidePaces, type GuidePace, type GuideOptions } from './guide';
import { ghostChoices, referenceId, type GhostChoice } from './challenge';
import type { Track } from './track';
import { legendPreset, legends, type Legend } from './legends';
import { validSection } from './practice';
import type { DriverSettings } from '../driver-settings';
import {
  VEHICLE_PRESETS,
  isVehicleId,
  isDrivingMode,
  type VehicleId,
  type DrivingMode,
} from '../presets';
import {
  applyUpgradeLoadout,
  isUpgradeLoadout,
  DEFAULT_UPGRADE_LOADOUT,
  type UpgradeLoadout,
} from '../upgrades';
import type { TimeOfDay } from '../phase2-types';
import { PHYSICS_VERSION } from './timing';

export const courses = [
  { id: 'gp', name: 'GP-Strecke', year: 'Grand Prix' },
  { id: 'north', name: 'Nordschleife', year: 'T13 · Flying lap' },
  { id: 'south', name: 'Südschleife', year: '1968 · Historic Reconstruction' },
] as const;
export type CourseId = (typeof courses)[number]['id'];
export interface Setup extends GuideOptions {
  id: CourseId;
  group: 'road' | 'legends' | 'sports';
  filter: 'all' | Setup['group'];
  sport: MountainModel;
  sportGhost: Exclude<GhostChoice, 'ai'>;
  legend: Legend;
  legendGhost: GhostChoice;
  car: VehicleId;
  mode: DrivingMode;
  parts: UpgradeLoadout;
  time: TimeOfDay;
  attack: boolean;
  live: boolean;
  roadGhost: GhostChoice;
  guidePace: GuidePace;
  hood: boolean;
  practice: number | null;
}
export function selectedCar(s: Setup) {
  return s.group === 'sports' ? s.sport : competitionCar(s);
}
export function competitionCar(s: Setup) {
  if (s.group === 'sports') throw RangeError('Solo entry');
  return s.group === 'legends' ? s.legend : s.car;
}
export const times: readonly TimeOfDay[] = ['morning_rush', 'midday', 'evening_rush', 'late_night'];
export function parseSetup(value: unknown): Setup {
  const r = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const id = courses.find((c) => c.id === r.id)?.id ?? 'gp';
  const practice = validSection(id, r.practice) ? r.practice : null;
  const legend = legends.find((c) => c === r.legend);
  const group =
    r.group === 'sports' && isSport(r.sport)
      ? 'sports'
      : r.group === 'legends' && legend
        ? 'legends'
        : 'road';
  return {
    id,
    group,
    filter: r.filter === group ? group : 'all',
    sport: isSport(r.sport) ? r.sport : sports[0]!,
    sportGhost:
      r.sportGhost === 'off' || (r.sportGhost === undefined && r.ghost === false)
        ? 'off'
        : 'personal',
    legend: legend ?? legends[0],
    legendGhost:
      ghostChoices.find((c) => c === r.legendGhost) ?? (r.ghost === false ? 'off' : 'ai'),
    practice,
    roadGhost:
      ghostChoices.find((c) => c === r.roadGhost) ?? (r.ghost === false ? 'off' : 'personal'),
    guide: r.guide !== false,
    guideDetail: r.guideDetail === true,
    guidePace: guidePaces.find((pace) => pace === r.guidePace) ?? 'sport',
    hood: r.hood === true,
    car: isVehicleId(r.car) ? r.car : 'ff_compact',
    mode: isDrivingMode(r.mode) ? r.mode : 'Sport',
    parts: isUpgradeLoadout(r.parts) ? r.parts : DEFAULT_UPGRADE_LOADOUT,
    time: times.find((t) => t === r.time) ?? 'midday',
    live: r.live === true,
    attack: practice === null && r.attack !== false,
  };
}
export function recordKey(s: Setup, version: number, settings: DriverSettings) {
  if (s.group === 'sports') {
    const spec = mountainPreset(s.sport).mountain!;
    return [
      'redline-fare',
      'lap',
      s.id,
      version,
      spec.physics,
      'sports',
      spec.id,
      spec.version,
      'Sport',
      settings.scheme,
      settings.keyboard,
      settings.mouse,
    ].join(':');
  }
  if (s.group === 'legends')
    return [
      'redline-fare',
      'lap',
      referenceId(s.id, version, s.legend),
      'Sport',
      settings.scheme,
      settings.keyboard,
      settings.mouse,
    ].join(':');
  const { suspension, turbo, tires, brakes } = s.parts;
  const { response, countersteer, stability } = settings.assists;
  return [
    'redline-fare',
    'lap',
    s.id,
    version,
    PHYSICS_VERSION,
    s.car,
    s.mode,
    suspension,
    turbo,
    tires,
    brakes,
    response,
    countersteer,
    stability,
    settings.scheme,
    settings.keyboard,
    settings.mouse,
  ].join(':');
}

export function circuitPreset(s: Setup) {
  if (s.group === 'sports') return mountainPreset(s.sport);
  return s.group === 'legends'
    ? legendPreset(s.legend)
    : applyUpgradeLoadout(VEHICLE_PRESETS[s.car], s.parts).preset;
}
export function circuitStart(s: Setup, track: Track) {
  return s.group === 'legends'
    ? track.points.findIndex((p) => p.s >= track.length - 600)
    : track.points.length - 36;
}
