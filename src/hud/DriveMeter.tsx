import type { ComponentChildren } from 'preact';
import type { HudSnapshot, VehicleSnapshot } from '../shared/types';
import {
  displayedSpeed,
  displayedGear,
  displayedRpm,
  gearSymbols,
} from '../shared/instrument-values';
import { textFor } from './messages';
import type { Language } from '../shared/driver-settings';
import './instruments.css';

type Readout = Pick<HudSnapshot, 'gear' | 'speedKmh' | 'engineRpm' | 'maxRpm'> &
  Pick<VehicleSnapshot, 'track'>;
interface Props {
  source: Readonly<Readout>;
  language: Language;
  kind: 'hud-tacho' | 'ct-speed' | 'dc-speed' | 'mp-speed';
  warning?: boolean;
  model?: string;
  children?: ComponentChildren;
}

export function DriveMeter({ source: v, language, kind, warning, model, children }: Props) {
  const t = textFor(language);
  const motor = v.track?.cylinders === 0 ? v.track.electric : undefined;
  const rpm = displayedRpm(v);
  const percent = Math.max(0, Math.min(100, (rpm / Math.max(1, v.maxRpm)) * 100));
  const gear = gearSymbols[displayedGear(v.gear, !!motor)];
  const speed = displayedSpeed(v.speedKmh);
  const Value = kind === 'ct-speed' ? 'strong' : kind === 'hud-tacho' ? 'span' : 'b';
  return (
    <section
      class={'drive-meter ' + kind}
      aria-label={(model ? model + ' ' : '') + t('instruments')}
    >
      <div class="meter-transmission">
        <div class="hud-gear" aria-label={t('Gear') + ' ' + gear}>
          {gear}
        </div>
        <div class="hud-unit">km/h</div>
      </div>
      <Value
        role="img"
        aria-label={speed + ' km/h · ' + t('Gear') + ' ' + gear}
        class={
          'meter-digits' + (kind === 'hud-tacho' ? ' hud-speed' : '') + (warning ? ' dc-warn' : '')
        }
      >
        {speed}
      </Value>
      <div class="meter-power">
        <div class="meter-rpm">
          {rpm} <em>{motor ? 'EV RPM' : 'RPM'}</em>
        </div>
        <div
          class="hud-rpm-track"
          role="progressbar"
          aria-valuenow={Math.round(percent)}
          aria-label={
            motor ? (language === 'en' ? 'Motor speed' : '모터 회전수') : t('Engine speed')
          }
        >
          <div
            class={'hud-rpm-fill' + (percent > 84 ? ' is-redline' : '')}
            style={{ transform: 'scaleX(' + percent / 100 + ')' }}
          />
        </div>
      </div>
      <div class="meter-status">{children}</div>
    </section>
  );
}
