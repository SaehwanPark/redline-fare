import './showroom.css';
import { carName, legends, sports, isSport, isLegend, type CarId } from '../shared/fleet';
import { VEHICLE_PRESET_ORDER } from '../shared/presets';

export function Showroom({ model }: { model: CarId }) {
  const cars: readonly CarId[] = isSport(model)
    ? sports
    : isLegend(model)
      ? legends
      : VEHICLE_PRESET_ORDER;
  const position = cars.indexOf(model) / (cars.length - 1);
  return (
    <div
      class={
        isSport(model)
          ? 'ct-showroom ct-sport-car'
          : isLegend(model)
            ? 'ct-showroom ct-legend-car'
            : 'ct-showroom'
      }
      role="img"
      aria-label={carName(model)}
      style={{ backgroundPositionY: position * 100 + '%' }}
    />
  );
}
