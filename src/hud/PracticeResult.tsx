import type { PracticeTimer } from '../shared/circuit/practice';
import { formatTime } from '../shared/circuit/timing';

interface Props {
  vehicle: string;
  pad: boolean;
  en: boolean;
  run: PracticeTimer;
  previous: PracticeTimer | null;
  fault: string | null;
  leave: () => void;
  restart: () => void;
  attack: () => void;
}

export function PracticeResult({
  vehicle,
  pad,
  en,
  run,
  previous,
  fault,
  leave,
  restart,
  attack,
}: Props) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const delta = previous && !fault ? run.elapsed - previous.elapsed : null;
  function change(speed: number) {
    const rounded = Number(speed.toFixed(1));
    return (rounded > 0 ? '+' : '') + rounded.toFixed(1);
  }
  return (
    <div class="ct-stop ct-result">
      <section role="dialog" aria-modal="true" aria-label={t('연습 결과', 'Practice result')}>
        <small>
          {t('구간 연습', 'Practice')} / {run.section.name} · {Math.round(run.length)} m · {vehicle}
        </small>
        <h2>
          {formatTime(run.elapsed)}{' '}
          {delta !== null && (
            <span class={delta > 0 ? 'ct-loss' : 'ct-gain'}>
              {delta > 0 ? '+' : ''}
              {delta.toFixed(3)} s
            </span>
          )}
        </h2>
        {fault ? (
          <p class="ct-loss">
            {fault} · {t('무효 기록', 'Invalid run')}
          </p>
        ) : (
          <p>
            {previous
              ? t('직전 유효 기록', 'Previous valid run') + ' ' + formatTime(previous.elapsed)
              : t('한 번 더 달려서 시간을 비교하세요.', 'Try again to compare your times.')}
          </p>
        )}
        <div class="ct-metrics">
          {(
            [
              ['entry', t('진입', 'Entry')],
              ['minimum', t('최저', 'Minimum')],
              ['exit', t('탈출', 'Exit')],
            ] as const
          ).map(([key, label]) => (
            <div>
              <small>{label}</small>
              <b>{run[key].toFixed(1)}</b> km/h
              {previous && !fault && (
                <small class="ct-speed-change">{change(run[key] - previous[key])} km/h</small>
              )}
            </div>
          ))}
        </div>
        <button class="ct-go" onClick={restart} autoFocus>
          {t('한 번 더', 'Try again')}
          <span>{pad ? 'Y' : 'R'}</span>
        </button>
        <button class="ct-to-attack" onClick={attack}>
          {t('이 차로 타임 어택', 'Time attack with this car')}
        </button>
        <button onClick={leave}>
          {t('구간 선택으로', 'Choose a section')} <span>{pad ? 'B' : 'Esc'}</span>
        </button>
      </section>
    </div>
  );
}
