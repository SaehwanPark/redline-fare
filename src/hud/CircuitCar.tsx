import type { Model } from '../shared/circuit/grid';
import { legends } from '../shared/circuit/legends';
import { isVehicleId, VEHICLE_PRESET_ORDER, VEHICLE_PRESETS } from '../shared/presets';
import { legendNames } from './LegendChallenge';

export function modelName(id: Model) {
  return (isVehicleId(id) ? VEHICLE_PRESETS[id].name : legendNames[legends.indexOf(id)]!).split(
    ' · ',
  )[0]!;
}

export function Showroom({ model }: { model: Model }) {
  const road = isVehicleId(model);
  const position = road
    ? VEHICLE_PRESET_ORDER.indexOf(model) / (VEHICLE_PRESET_ORDER.length - 1)
    : legends.indexOf(model) / (legends.length - 1);
  return (
    <div
      class={road ? 'ct-showroom' : 'ct-showroom ct-legend-car'}
      aria-hidden="true"
      style={{ backgroundPositionY: position * 100 + '%' }}
    />
  );
}
