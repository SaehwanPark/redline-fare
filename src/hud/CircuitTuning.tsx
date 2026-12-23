import { DRIVING_MODE_ORDER, type VehiclePreset } from '../shared/presets';
import { UPGRADE_SLOTS, isUpgradeTier } from '../shared/upgrades';
import type { Setup } from '../shared/circuit/setup';

export function CircuitTuning({
  setup: s,
  spec,
  en,
  change,
}: {
  setup: Setup;
  spec: VehiclePreset;
  en: boolean;
  change: (s: Setup) => void;
}) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const values = {
    suspension: [
      (spec.suspension.springRateNm / 1000).toFixed(1) + ' N/mm',
      t('스프링 강성', 'Spring rate'),
    ],
    turbo: [Math.round(spec.drivetrain.peakTorqueNm) + ' N·m', t('최대 토크', 'Peak torque')],
    tires: [
      'μ ' + spec.tire.peakMu.toFixed(2),
      t('타이어 최대 마찰 계수', 'Peak tire friction coefficient'),
    ],
    brakes: [
      (spec.brakeForceMaxN / 1000).toFixed(1) + ' kN',
      t('최대 제동력', 'Maximum braking force'),
    ],
  } as const;
  const labels = [
    t('서스펜션', 'Suspension'),
    t('터보', 'Turbo'),
    t('타이어', 'Tires'),
    t('브레이크', 'Brakes'),
  ];
  return (
    <>
      <div class="ct-choice ct-mode">
        {DRIVING_MODE_ORDER.map((mode) => (
          <button aria-pressed={s.mode === mode} onClick={() => change({ ...s, mode })}>
            {mode}
          </button>
        ))}
      </div>
      <div class="ct-parts">
        {UPGRADE_SLOTS.map((slot, i) => (
          <div class="ct-part">
            <span>{labels[i]}</span>
            <output
              title={values[slot][1]}
              aria-label={values[slot][1]}
              class={s.parts[slot] ? 'ct-upgraded' : ''}
            >
              {values[slot][0]}
            </output>
            <div class="ct-choice">
              {[0, 1, 2].map((n) => (
                <button
                  aria-label={labels[i] + ' ' + n}
                  aria-pressed={n === s.parts[slot]}
                  onClick={() => {
                    if (isUpgradeTier(n)) change({ ...s, parts: { ...s.parts, [slot]: n } });
                  }}
                >
                  {n || t('순정', 'Stock')}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
