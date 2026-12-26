import { CornerAdvice } from './CornerAdvice';
import { DriveMeter } from './DriveMeter';
import type { CornerGuide } from '../shared/circuit/guide';
import type { VehicleSnapshot } from '../shared/types';

export function mountainDash(
  v: Readonly<VehicleSnapshot>,
  guide: CornerGuide,
  active: boolean,
  left: number,
  en: boolean,
  detail: boolean,
  top: number,
) {
  return (
    <>
      {active && <CornerAdvice en={en} guide={guide} detail={detail} top={top} left={left} />}
      <DriveMeter kind="mp-speed" language={en ? 'en' : 'ko'} source={v}>
        {v.penalty && <div class="is-red">{en ? 'Power limited' : '출력 제한'}</div>}
        <small>
          {v.drivetrain} · {v.drivingMode}
        </small>
      </DriveMeter>
    </>
  );
}
