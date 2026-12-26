import { fleet, sports, legends, type CarFilter } from '../shared/fleet';
import { VEHICLE_PRESET_ORDER } from '../shared/presets';

export function CarFilters({
  en,
  filter,
  change,
  disabled,
  kind,
}: {
  en: boolean;
  filter: CarFilter;
  change: (value: CarFilter) => void;
  disabled: boolean;
  kind: 'mp' | 'ct';
}) {
  const labels = {
    all: en ? 'All' : '전체',
    road: en ? 'Road' : '일반',
    sports: en ? 'Sports' : '스포츠',
    legends: 'Legends',
  };
  const counts = {
    all: fleet.length,
    road: VEHICLE_PRESET_ORDER.length,
    sports: sports.length,
    legends: legends.length,
  };
  return (
    <div class={kind + '-roster'} role="group" aria-label={en ? 'Car filter' : '차량 필터'}>
      {(['all', 'road', 'sports', 'legends'] as const).map((id) => (
        <button
          key={id}
          disabled={disabled}
          aria-pressed={filter === id}
          onClick={() => change(id)}
        >
          {labels[id]} · {counts[id]}
        </button>
      ))}
    </div>
  );
}
