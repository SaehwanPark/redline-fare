import type { Model } from '../shared/circuit/grid';
import { legends } from '../shared/circuit/legends';
import { isVehicleId, VEHICLE_PRESET_ORDER } from '../shared/presets';
import { carName } from '../shared/fleet';

export function Showroom({ model }: { model: Model }) {
  const road = isVehicleId(model);
  const position = road
    ? VEHICLE_PRESET_ORDER.indexOf(model) / (VEHICLE_PRESET_ORDER.length - 1)
    : legends.indexOf(model) / (legends.length - 1);
  return (
    <div
      class={road ? 'ct-showroom' : 'ct-showroom ct-legend-car'}
      role="img"
      aria-label={carName(model)}
      style={{ backgroundPositionY: position * 100 + '%' }}
    />
  );
}
