import type { CornerGuide } from '../shared/circuit/guide';
import type { VehicleSnapshot } from '../shared/types';

export function mountainDash(
  v: Readonly<VehicleSnapshot>,
  guide: CornerGuide,
  active: boolean,
  left: number,
  en: boolean,
) {
  return (
    <>
      {active && guide.direction !== 0 && guide.distance <= left + 5 && (
        <aside class="mp-turn" data-brake={guide.brake}>
          <small>
            {guide.brake ? (en ? 'Brake' : '감속') : en ? 'Target' : '권장'} · {guide.distance} m
          </small>
          <b>
            {guide.direction > 0 ? '↱' : '↰'} {guide.targetKmh} <small>km/h</small>
          </b>
        </aside>
      )}
      <aside class="mp-speed">
        {v.penalty && <strong>{en ? 'Power limited' : '출력 제한'}</strong>}
        <b>
          {Math.round(v.speedKmh)} <small>km/h</small>
        </b>
        <progress max={v.maxRpm} value={v.engineRpm} />
        <span>
          {v.gear < 0 ? 'R' : v.gear || 'N'} · {Math.round(v.engineRpm)} rpm
        </span>
      </aside>
    </>
  );
}
