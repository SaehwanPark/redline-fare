import {
  calendar,
  nextHeat,
  newCrown,
  standings,
  type Crown,
} from '../shared/circuit/championship';
import { rivals, type Rivals } from '../shared/circuit/rivals';
import { models, type Model } from '../shared/circuit/grid';
import { courses } from '../shared/circuit/setup';
import { battleRoutes } from '../shared/circuit/battle';
import type { EventPage, SaveNotice } from '../shared/circuit/events';
import { VEHICLE_PRESETS, isVehicleId } from '../shared/presets';
import { legends } from '../shared/circuit/legends';
import index from '../data/generated/circuit-index.json';
import { CourseMap, MapCredit } from './CircuitMenu';
import { legendNames } from './LegendChallenge';
import { focusPrimary } from './circuit-focus';
import './events.css';

interface Props {
  en: boolean;
  page: EventPage;
  crown: Crown | null;
  progress: Rivals;
  notice: SaveNotice;
  loading: boolean;
  failed: boolean;
  change: (fields: Partial<EventPage>) => void;
  go: () => void;
  back: () => void;
  startFresh: () => void;
  retry: () => void;
  resetCrown: () => void;
}
const name = (id: Model) =>
  isVehicleId(id) ? VEHICLE_PRESETS[id].name : legendNames[legends.indexOf(id)]!;
const numbers = ['01', '02', '03', '04', '05'];
const points = (score: number) => Number(score.toFixed(2));

function Scores({ series, en }: { series: Crown; en: boolean }) {
  return (
    <table class="ct-report ct-standings">
      <thead>
        <tr>
          <th>{en ? 'Pos' : '순위'}</th>
          <th>{en ? 'Driver' : '선수'}</th>
          <th>GP</th>
          <th>Süd</th>
          <th>Nord</th>
          <th>{en ? 'Pts' : '총점'}</th>
        </tr>
      </thead>
      <tbody>
        {standings(series).map(({ slot, points: score, rank, scores }) => (
          <tr class={slot === 0 ? 'ct-own' : ''}>
            <td>{series.heats.length ? rank : '–'}</td>
            <th>{slot ? 'AI ' + slot : en ? 'You' : '나'}</th>
            {calendar.map((_, i) => {
              const heat = series.heats[i];
              const time = heat?.times[slot];
              const label = typeof time === 'string' ? (time === 'retire' ? 'DNF' : 'DSQ') : null;
              return (
                <td>
                  {heat ? (
                    <>
                      {label ?? 'P' + heat.ranks[slot]}
                      <small>+{points(scores[i]!)}</small>
                    </>
                  ) : (
                    '–'
                  )}
                </td>
              );
            })}
            <td>
              <b>{points(score)}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Series({ crown, page, en, change, go, resetCrown, loading }: Props) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const series = crown ?? newCrown(page.model);
  const next = nextHeat(series);
  const i = series.heats.length;
  const rank = standings(series).find((r) => r.slot === 0)!.rank;
  const course = courses.find((c) => c.id === (next?.id ?? 'north'))!;
  return (
    <>
      <section class="ct-tour">
        <div class="ct-tour-title">
          <h1>Triple Crown</h1>
          <span>
            {next ? t('진행', 'Progress') + ' ' + i + ' / 3' : t('종합', 'Overall') + ' P' + rank}
          </span>
        </div>
        <div class="ct-stages">
          {calendar.map((id, j) => (
            <div class={i === j ? 'ct-current' : ''}>
              <small>
                {j < i ? '✓ ' : numbers[j] + ' · '}
                {[3, 2, 1][j]} LAP
              </small>
              <b>{courses.find((c) => c.id === id)!.name}</b>
            </div>
          ))}
        </div>
        <Scores series={series} en={en} />
        <p>
          {t(
            '1~4위는 10·6·4·2점, 미완주·실격은 0점입니다. 공동 순위는 점수를 나눕니다. 총점이 같으면 우승 횟수와 최종전 순위로 가립니다.',
            'Places 1–4 earn 10, 6, 4 and 2 points. Ties share points. DNF and DSQ earn zero. Wins, then final race position, break a tie.',
          )}
        </p>
        <MapCredit />
      </section>
      <fieldset class="ct-setup ct-event-card" disabled={loading}>
        <div class="ct-tour-title">
          <h2>{next ? course.name : t('시리즈 종료', 'Series complete')}</h2>
          <b>{next ? next.contest.laps + ' LAP' : 'P' + rank}</b>
        </div>
        <div class="ct-event-plan">
          <CourseMap id={course.id} />
        </div>
        {crown ? (
          <b class="ct-fixed-model">{name(crown.model)}</b>
        ) : (
          <div class="ct-selects">
            <label>
              {t('세 경기에서 탈 차량', 'Car for all three races')}
              <select
                class="ct-crown-car"
                value={page.model}
                onChange={(e) => change({ model: models[e.currentTarget.selectedIndex]! })}
              >
                {models.map((model) => (
                  <option value={model}>{name(model)}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <p class="ct-race-info">
          {t('4대 원메이크 · 순정 Sport · Pro', '4 identical cars · Stock Sport · Pro')}
          <br />
          {t(
            '기권과 실격을 포함해 매 경기 결과가 저장됩니다.',
            'Each result is saved, including retirements and disqualifications.',
          )}
        </p>
        {next && (
          <button class="ct-go" onClick={go}>
            {loading ? t('준비 중…', 'Loading…') : t('경기 시작', 'Start race')}{' '}
            <span>Start ›</span>
          </button>
        )}
        {crown && (
          <button class={next ? 'ct-reset-cup' : 'ct-reset-cup ct-go'} onClick={resetCrown}>
            {t('새 시리즈', 'New series')}
          </button>
        )}
      </fieldset>
    </>
  );
}
function Challenges({ en, progress, page, change, go, loading }: Props) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const skills = en
    ? ['Late braking', 'Corner speed', 'Defence', 'Top speed', 'Consistency']
    : ['제동', '코너링', '방어', '고속', '일관성'];
  const { selected, leader } = page;
  const opponent = rivals[selected]!;
  const { id, route, model } = opponent;
  const section = battleRoutes(id, index[id])[route]!;
  const latest = progress.last[selected];
  return (
    <>
      <section class="ct-tour">
        <div class="ct-tour-title">
          <h1>{t('라이벌', 'Rivals')}</h1>
          <span>
            {t('승리', 'Beaten')} {progress.cleared} / {rivals.length}
          </span>
        </div>
        <div class="ct-rival-list">
          {rivals.map((r, i) => (
            <button
              aria-pressed={selected === i}
              disabled={i > progress.cleared || loading}
              onClick={() => change({ selected: i })}
            >
              <small>{numbers[i]}</small>
              <strong>{r.name}</strong>
              <span>{skills[i]}</span>
              <b>
                {i < progress.cleared
                  ? t('승리', 'Beaten')
                  : i === progress.cleared
                    ? t('도전', 'Open')
                    : t('잠김', 'Locked')}
              </b>
            </button>
          ))}
        </div>
        <p>
          {t(
            '첫 승리로 다음 라이벌이 열립니다. 다시 도전해도 앞선 승리는 유지됩니다.',
            'Win to unlock the next rival. Rematches keep your previous victories.',
          )}
        </p>
        <MapCredit />
      </section>
      <fieldset class="ct-setup ct-event-card" disabled={loading}>
        <div class="ct-tour-title">
          <h2>{opponent.name}</h2>
          <b>
            {latest
              ? t('최근 ', 'Last ') + (latest.winner === 0 ? t('승리', 'win') : t('패배', 'loss'))
              : skills[selected]}
          </b>
        </div>
        <div class="ct-event-plan">
          <CourseMap id={id} section={section} />
          <div>
            {courses.find((c) => c.id === id)!.name} · {section.name} ·{' '}
            {Math.round(section.to - section.from)} m
          </div>
        </div>
        <b class="ct-fixed-model">{name(model)}</b>
        <div class="ct-choice ct-leader" role="group" aria-label={t('시작 역할', 'Starting role')}>
          {([0, 1] as const).map((role) => (
            <button aria-pressed={leader === role} onClick={() => change({ leader: role })}>
              {role ? t('후행', 'Chaser') : t('선행', 'Leader')}
            </button>
          ))}
        </div>
        <p class="ct-race-info">
          {t(
            '후행은 추월 후 접촉·이탈 없이 1초간 차체 전체가 앞서면 승리합니다. 선행은 결승에서 3초 이상 앞서야 합니다. 그 외에는 교대합니다.',
            'Pass cleanly and keep the whole car ahead for 1 s, or lead by 3 s at the finish. Otherwise swap roles.',
          )}
        </p>
        <button class="ct-go" onClick={go}>
          {loading ? t('준비 중…', 'Loading…') : t('대결 시작', 'Start duel')} <span>Start ›</span>
        </button>
      </fieldset>
    </>
  );
}

export function EventsMenu(props: Props) {
  const { en, notice, page, change, back, loading, failed } = props;
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const invalid = notice === 'invalid';
  const temporary = notice === 'tab' || notice === 'conflict';
  const confirm = invalid || page.reset;
  return (
    <main class="ct-menu ct-events">
      <header>
        <button class="ct-event-back" disabled={loading} onClick={back}>
          ← {t('서킷', 'Circuit')}
        </button>
        {!confirm && (
          <div class="ct-disciplines">
            {(['crown', 'rivals'] as const).map((tab) => (
              <button
                class={'ct-tab-' + tab}
                aria-pressed={page.tab === tab}
                disabled={loading}
                ref={page.tab === tab ? focusPrimary : null}
                onClick={() => change({ tab })}
              >
                {tab === 'crown' ? 'Triple Crown' : t('라이벌', 'Rivals')}
              </button>
            ))}
          </div>
        )}
        {!confirm && (
          <div class="ct-saving" role={notice === 'saved' ? 'status' : 'alert'}>
            {notice === 'saved'
              ? t('경기마다 자동 저장', 'Autosave after each event')
              : notice === 'recovered'
                ? t('직전 정상 기록 복원', 'Last good save restored')
                : notice === 'conflict'
                  ? t('다른 탭 변경 · 이 탭만 유지', 'Other tab changed · Tab only')
                  : t('저장 실패 · 이 탭만 유지', 'Save failed · Tab only')}
            {temporary && notice !== 'conflict' && (
              <button disabled={loading} class="ct-save-again" onClick={props.retry}>
                {t('다시 저장', 'Retry')}
              </button>
            )}
          </div>
        )}
      </header>
      {confirm ? (
        <div class="ct-fresh">
          <h2>
            {invalid
              ? t('대회 기록을 열 수 없습니다', 'Competition save unavailable')
              : t('새 시리즈를 시작할까요?', 'Start a new series?')}
          </h2>
          <p>
            {invalid
              ? t(
                  '손상되었거나 판본이 다른 대회 기록입니다. 새로 시작하면 대회 기록만 초기화합니다.',
                  'The save is damaged or uses another version. A fresh start resets only competition results.',
                )
              : t(
                  '기존 세 경기의 결과가 지워집니다. 라이벌 진행은 유지됩니다.',
                  'This clears the previous series. Rival progress stays intact.',
                )}
          </p>
          <button class="ct-cancel" onClick={back} ref={focusPrimary}>
            {t('취소', 'Cancel')}
          </button>
          <button class="ct-confirm" onClick={invalid ? props.startFresh : props.resetCrown}>
            {t('새로 시작', 'Start fresh')}
          </button>
        </div>
      ) : (
        <div class="ct-layout">
          {page.tab === 'crown' ? <Series {...props} /> : <Challenges {...props} />}
        </div>
      )}
      {failed && (
        <p role="alert" class="ct-event-error">
          {t('코스를 열지 못했습니다. 다시 시도하세요.', 'Track unavailable. Try again.')}
        </p>
      )}
    </main>
  );
}
