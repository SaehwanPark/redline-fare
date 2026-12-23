import type { ComponentChildren } from 'preact';
import type { RaceSetup } from '../shared/circuit/contest';
import type { Setup } from '../shared/circuit/setup';
import { lapLimit, standardLaps } from '../shared/circuit/race';

interface Props {
  contest: RaceSetup;
  change: (next: RaceSetup) => void;
  setup: Setup;
  en: boolean;
  children: ComponentChildren;
}
export function RaceMenu({ contest, change, setup, en, children }: Props) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const standard = standardLaps[setup.id];
  const electric = setup.group === 'legends' && ['one', 'idr', 'evo'].includes(setup.legend);
  return (
    <>
      <div class="ct-grid-title">
        <b>{t('원메이크', 'One-make')}</b>
        <span>{t('4대 · 정지 출발', '4 cars · Standing start')}</span>
      </div>
      {children}
      <div class="ct-laps">
        <label>
          {t('랩 수', 'Laps')} · {t('기본', 'Default')} {standard}
        </label>
        <div class="ct-choice ct-grid-laps" role="group" aria-label={t('랩 수', 'Laps')}>
          {Array.from({ length: lapLimit }, (_, i) => (
            <button
              aria-pressed={contest.laps === i + 1}
              onClick={() => change({ ...contest, laps: i + 1 })}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>
      <div class="ct-rules">
        <b>
          {t('동일 사양', 'Equal cars')} · {setup.group === 'legends' ? 'Sport' : setup.mode} ·{' '}
          {contest.laps} {t('랩', 'LAP')}
        </b>
        <p>
          {t(
            '3초 뒤 출발합니다. 출발선을 처음 넘으면 1랩이 시작됩니다.',
            'Go after 3 seconds. Lap 1 starts at the first line crossing.',
          )}
        </p>
        <p>
          {electric
            ? t(
                '주행 중 재충전 없이 검증한 최대 거리는 5랩입니다.',
                'Up to 5 laps tested without a battery refill.',
              )
            : t(
                '최대 5랩입니다. 지름길, 역주행, 수동 복구는 실격입니다.',
                '5-lap limit. Shortcuts, reversing and recovery mean disqualification.',
              )}
        </p>
      </div>
    </>
  );
}
