import { textFor } from './messages';
import type { Language } from '../shared/driver-settings';
import { radToDeg } from '../shared/math';

interface Props {
  language: Language;
  mousePosition: number;
  frontWheelRad: number;
}

export function SteeringGauge({ language, mousePosition, frontWheelRad }: Props) {
  const t = textFor(language);
  // Screen coordinates increase to the right. The rig uses positive left yaw.
  return (
    <div class="hud-steering hud-card">
      <SteeringRow label={t('Mouse')} value={mousePosition * 100} limit={100} unit="%" />
      <SteeringRow label={t('Wheels')} value={-radToDeg(frontWheelRad)} limit={40} unit="°" />
    </div>
  );
}

function SteeringRow({
  label,
  value,
  limit,
  unit,
}: {
  label: string;
  value: number;
  limit: number;
  unit: string;
}) {
  const amount = Math.abs(value).toFixed(unit === '°' ? 1 : 0);
  return (
    <div>
      <span>{label}</span>
      <span class="steering-axis" aria-hidden="true">
        <i style={{ left: `${50 + (value / limit) * 50}%` }} />
      </span>
      <span>
        {Number(amount) === 0 ? '·' : value < 0 ? '←' : '→'} {amount}
        {unit}
      </span>
    </div>
  );
}
