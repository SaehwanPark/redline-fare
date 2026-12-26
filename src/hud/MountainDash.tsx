import type { ComponentChildren } from 'preact';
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
  trophy: ComponentChildren,
  tip: string | false,
) {
  return (
    <>
      {active && <CornerAdvice en={en} guide={guide} detail={detail} top={top} left={left} />}
      <DriveMeter kind="mp-speed" language={en ? 'en' : 'ko'} source={v}>
        {trophy}
        {v.penalty && <div class="is-red">{en ? 'Power limited' : '출력 제한'}</div>}
        {tip ? (
          <p class="mp-tip">{tip}</p>
        ) : (
          <small>
            {v.track?.electric ? (
              <span class="mp-energy">{v.track.electric.energyKWh.toFixed(2)} kWh</span>
            ) : (
              <>
                {v.drivetrain} · {v.drivingMode}
              </>
            )}
          </small>
        )}
      </DriveMeter>
    </>
  );
}
