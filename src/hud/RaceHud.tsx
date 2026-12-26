import { standings } from '../shared/circuit/championship';
import type { RaceBoard, RacePosition, Alongside } from '../shared/circuit/race';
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
  side: Alongside,
): ContestPanels {
  const { en, paused, pad, resume, retry, retire, leave } = actions;
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const { series, temporary } = actions;
  const pending = board.pending > 0;
  const table = series && !pending && board.pending === 0 ? standings(series) : null;
  const own = table?.find((s) => !s.slot);
  const car = board.cars[0]!,
    result = !!car.fault || car.finish >= 0;
  const watching = result && pending && !car.fault && actions.waitForFinish;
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
        {side && !paused && !result && !countdown && (
          <output class="ct-radio">
            {t('무전', 'Radio')} ·{' '}
            {side === 'both'
              ? t('양쪽에 차량', 'Both sides')
              : side === 'left'
                ? t('왼쪽에 차량', 'Car left')
                : t('오른쪽에 차량', 'Car right')}
          </output>
        )}
        <div>
          <b>
            P{rank || '–'} <small>/ {count}</small>
          </b>
          <span>
            LAP {Math.min(board.laps, car.completed + 1)}/{board.laps}
          </span>
        </div>
        {series && (
          <small>Triple Crown · {Math.min(3, series.heats.length + (table ? 0 : 1))}/3</small>
        )}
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
    banner: watching ? (
      <div>
        {title} · {t('관전', 'Watching')} AI {board.nextFinisher}
        <small>
          {t('결과 바로 계산', 'Skip to results')} · {pad ? 'A' : 'Enter'}
        </small>
      </div>
    ) : result ? null : countdown ? (
      <div class="ct-countdown">{Math.ceil(countdown / 120)}</div>
    ) : ticks < 105 ? (
      <div class="ct-countdown ct-green">GO</div>
    ) : null,
    dialog:
      !watching && (result || paused) ? (
        <div class={result ? 'ct-stop ct-result' : 'ct-stop'} key={result ? 'result' : 'pause'}>
          <section role="dialog" aria-modal="true" aria-label={title} class="ct-race-dialog">
            <small>
              {series ? 'Triple Crown' : t('레이스', 'Race')} · {count} {t('대', 'cars')} ·{' '}
              {board.laps} LAP
              {reason ? ' · ' + reason : ''}
            </small>
            <h2>{title}</h2>
            {result && actions.trophy}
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
                        <td>{c.finish < 0 ? '–' : board.rank[slot]}</td>
                        <td>
                          {slot === 0 ? t('나', 'You') : 'AI ' + slot} · {names[slot]}
                        </td>
                        <td>{c.completed}</td>
                        <td>
                          {c.finish < 0 && !c.fault ? t('계산 중', 'Calculating') : standing(c, en)}
                        </td>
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
            {own && (
              <p class="ct-cup-score">
                +{Number(own.scores.at(-1)!.toFixed(2))} {t('점', 'pts')} · {t('종합', 'Overall')} P
                {own.rank} · {Number(own.points.toFixed(2))} {t('점', 'pts')}
              </p>
            )}
            {result && !pending && temporary && (
              <p class="ct-not-saved" role="alert">
                {t('저장 실패 · 이 탭에서만 유지', 'Save failed · Kept in this tab')}
              </p>
            )}
            {result && pending && series ? (
              <>
                <small role="status">
                  {t('남은 차량', 'Cars left')} · {board.pending}
                </small>
                <button class="ct-leave" onClick={leave}>
                  {t('이번 경기 취소 · 미저장', 'Discard this race')} {pad ? 'B' : ''}
                </button>
              </>
            ) : result && series ? (
              <button class="ct-go ct-leave" ref={focusPrimary} onClick={leave}>
                {t('종합 순위', 'Standings')} <span>{pad ? 'A' : 'Enter'}</span>
              </button>
            ) : result ? (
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
                {actions.music}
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
