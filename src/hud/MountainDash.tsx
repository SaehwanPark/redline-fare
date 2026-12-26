import { DriveMeter } from './DriveMeter';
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
      <DriveMeter kind="mp-speed" language={en ? 'en' : 'ko'} source={v}>
        {v.penalty && <div class="is-red">{en ? 'Power limited' : '출력 제한'}</div>}
        <small>
          {v.drivetrain} · {v.drivingMode}
        </small>
      </DriveMeter>
    </>
  );
}
