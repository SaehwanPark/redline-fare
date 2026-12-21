import type { DriverSettings } from '../driver-settings';
import { isVehicleId, isDrivingMode, type VehicleId, type DrivingMode } from '../presets';
import { isUpgradeLoadout, DEFAULT_UPGRADE_LOADOUT, type UpgradeLoadout } from '../upgrades';
import type { TimeOfDay } from '../phase2-types';
import { PHYSICS_VERSION } from './timing';

export const courses = [
  { id: 'gp', name: 'GP-Strecke', year: 'Grand Prix' },
  { id: 'north', name: 'Nordschleife', year: 'T13 · Flying lap' },
  { id: 'south', name: 'Südschleife', year: '1968 · Historic Reconstruction' },
] as const;
export type CourseId = (typeof courses)[number]['id'];
export interface Setup {
  id: CourseId;
  car: VehicleId;
  mode: DrivingMode;
  parts: UpgradeLoadout;
  time: TimeOfDay;
  attack: boolean;
}
export const times: readonly TimeOfDay[] = ['morning_rush', 'midday', 'evening_rush', 'late_night'];
export function parseSetup(value: unknown): Setup {
  const r = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    id: courses.find((c) => c.id === r.id)?.id ?? 'gp',
    car: isVehicleId(r.car) ? r.car : 'ff_compact',
    mode: isDrivingMode(r.mode) ? r.mode : 'Sport',
    parts: isUpgradeLoadout(r.parts) ? r.parts : DEFAULT_UPGRADE_LOADOUT,
    time: times.find((t) => t === r.time) ?? 'midday',
    attack: r.attack !== false,
  };
}
export function recordKey(s: Setup, version: number, settings: DriverSettings) {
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
