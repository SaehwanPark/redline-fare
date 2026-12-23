import type { RaceBoard, RacePosition } from '../shared/circuit/race';
import { formatTime } from '../shared/circuit/timing';
import type { ContestActions, ContestPanels } from './BattleHud';
import { focusPrimary } from './circuit-focus';

function margin(d: number | null) {
  return d === null ? '—' : d.toFixed(1) + ' m';
}
function standing(c: RacePosition, en: boolean) {
  if (c.finish >= 0) return formatTime(c.finish / 120);
  if (c.fault === 'retire') return en ? 'DNF' : '미완주';
  if (c.fault) return en ? 'DSQ' : '실격';
  return en ? 'Racing' : '주행 중';
}
export function racePanels(
  board: Readonly<RaceBoard>,
  countdown: number,
  ticks: number,
  names: readonly string[],
  actions: ContestActions,
): ContestPanels {
  const { en, paused, pad, resume, retry, retire, leave } = actions;
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const car = board.cars[0]!,
    result = !!car.fault || car.finish >= 0;
  const rank = board.rank[0]!,
    count = board.cars.length;
  const title = result
    ? car.fault
      ? standing(car, en)
      : t('결승', 'Finish') + ' · P' + rank
    : t('일시정지', 'Paused');
  const time = car.finish >= 0 ? car.finish : ticks;
  const reason =
    car.fault === 'reverse'
      ? t('역주행', 'Wrong way')
      : car.fault === 'shortcut'
        ? t('지름길 또는 게이트 누락', 'Shortcut or missed gate')
        : car.fault === 'recovery'
          ? t('차량 복구', 'Recovery')
          : car.fault === 'retire'
            ? t('기권', 'Retired')
            : null;
  return {
    section: null,
    over: result,
    status: (
      <div class="ct-race-clock">
        <div>
          <b>
            P{rank || '–'} <small>/ {count}</small>
          </b>
          <span>
            LAP {Math.min(board.laps, car.completed + 1)}/{board.laps}
          </span>
        </div>
        <small>{formatTime(time / 120)}</small>
        <div>
          <small>{t('앞', 'Ahead')}</small>
          <span>{margin(board.gap(-1))}</span>
        </div>
        <div>
          <small>{t('뒤', 'Behind')}</small>
          <span>{margin(board.gap(1))}</span>
        </div>
      </div>
    ),
    banner: countdown ? (
      <div class="ct-countdown">{Math.ceil(countdown / 120)}</div>
    ) : ticks < 105 ? (
      <div class="ct-countdown ct-green">GO</div>
    ) : null,
    dialog:
      result || paused ? (
        <div class={result ? 'ct-stop ct-result' : 'ct-stop'} key={result ? 'result' : 'pause'}>
          <section role="dialog" aria-modal="true" aria-label={title} class="ct-race-dialog">
            <small>
              {t('레이스', 'Race')} · {count} {t('대', 'cars')} · {board.laps} LAP
              {reason ? ' · ' + reason : ''}
            </small>
            <h2>{title}</h2>
            {result ? (
              <table class="ct-report ct-finish">
                <thead>
                  <tr>
                    <th>{t('순위', 'Pos')}</th>
                    <th>{t('참가자', 'Driver')}</th>
                    <th>{t('랩', 'Laps')}</th>
                    <th>{t('기록', 'Time')}</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(board.order, (slot) => {
                    const c = board.cars[slot]!;
                    return (
                      <tr key={slot} class={slot === 0 ? 'ct-own' : ''}>
                        <td>{board.rank[slot] || '–'}</td>
                        <td>
                          {slot === 0 ? t('나', 'You') : 'AI ' + slot} · {names[slot]}
                        </td>
                        <td>{c.completed}</td>
                        <td>{standing(c, en)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p>
                {t(
                  'R 또는 패드 Y로 복구하면 실격됩니다.',
                  'Using R or controller Y to recover disqualifies you.',
                )}
              </p>
            )}
            {result ? (
              <>
                <button class="ct-go" ref={focusPrimary} onClick={retry}>
                  {t('다시 대결', 'Rematch')} <span>{pad ? 'Y' : 'R'}</span>
                </button>
                <button class="ct-leave" onClick={leave}>
                  {t('서킷 선택으로', 'Circuit menu')} {pad ? 'B' : 'Esc'}
                </button>
              </>
            ) : (
              <>
                <button class="ct-go" ref={focusPrimary} onClick={resume}>
                  {t('계속 주행', 'Resume')} <span>{pad ? 'B' : 'Esc'}</span>
                </button>
                <button class="ct-race-retry" onClick={retry}>
                  {t('레이스 재시작', 'Restart race')}
                </button>
                <button class="ct-retire" onClick={retire}>
                  {t('기권', 'Retire')}
                </button>
              </>
            )}
          </section>
        </div>
      ) : null,
  };
}
