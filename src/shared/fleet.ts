import {
  isVehicleId,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
  type VehicleId,
  type VehiclePreset,
} from './presets';
import type { MountainModel } from './types';

// Public IDs identify an actual car. The donor chassis in VehiclePreset.id
// is only an implementation detail of the fixed-spec physics models.
const sportNames: Readonly<Record<MountainModel, string>> = {
  gc8: 'Impulse WR-6',
  evo6: 'Lance Evo VI',
  r32: 'Skycrest GT-32',
  ae86: 'Thunder Apex 86',
  nsx: 'Nexis NA-1',
};
export const legends = ['gt2', 'gt3', 'idr', 'one', 'evo'] as const;
export type Legend = (typeof legends)[number];
const legendNames: Readonly<Record<Legend, string>> = {
  gt2: 'Flat Six GT2-R',
  gt3: 'Flat Six GT3-R',
  idr: 'Volt ID-X',
  one: 'Apex One Hybrid',
  evo: 'Proto 919 Evolution',
};
export type CarId = VehicleId | MountainModel | Legend;
export const sports = Object.keys(sportNames) as readonly MountainModel[];
export const fleet: readonly CarId[] = [...VEHICLE_PRESET_ORDER, ...sports, ...legends];

export function carId(preset: Readonly<VehiclePreset>): CarId {
  return preset.mountain?.id ?? preset.track?.model ?? preset.id;
}
export function isSport(id: unknown): id is MountainModel {
  return typeof id === 'string' && Object.hasOwn(sportNames, id);
}
export function isLegend(id: unknown): id is Legend {
  return typeof id === 'string' && Object.hasOwn(legendNames, id);
}
export function isCar(id: unknown): id is CarId {
  return isVehicleId(id) || isSport(id) || isLegend(id);
}
export type CarGroup = 'road' | 'sports' | 'legends';
export type CarFilter = 'all' | CarGroup;
export function carGroup(id: CarId): CarGroup {
  return isSport(id) ? 'sports' : isLegend(id) ? 'legends' : 'road';
}
export function carName(id: CarId) {
  if (isVehicleId(id)) return VEHICLE_PRESETS[id].name;
  return isSport(id) ? sportNames[id] : legendNames[id];
}
