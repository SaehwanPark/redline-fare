import { MapSwitch } from './RouteMap';
import { GuidePicker } from './GuidePicker';
import { guidePaces } from '../shared/circuit/guide';
import { CompetitionMusic, type MusicLevel } from './CompetitionMusic';
import { BattlePair } from './BattlePair';
import { Showroom } from './CircuitCar';
import { RaceLineup, RaceMenu } from './RaceMenu';
import { BattleMenu } from './BattleMenu';
import { battleChoice, raceChoice, type Contest } from '../shared/circuit/contest';
import { battleRoutes } from '../shared/circuit/battle';
import { FixedSetup, RecordSummary } from './LegendChallenge';
import { legends, sports, isSport, carName } from '../shared/fleet';
import { nextGhost, targetCar } from '../shared/circuit/challenge';
import { sections, type Section } from '../shared/circuit/practice';
import index from '../data/generated/circuit-index.json';
import {
  circuitPreset,
  selectedCar,
  courses,
  times,
  type Setup,
  type CourseId,
} from '../shared/circuit/setup';
import { isVehicleId, VEHICLE_PRESET_ORDER } from '../shared/presets';
import { CircuitTuning } from './CircuitTuning';
import type { Language } from '../shared/driver-settings';
import { formatTime } from '../shared/circuit/timing';
import './circuit.css';

const drawings = new Map(
  courses.map(({ id }) => {
    const { dots, heights } = index[id];
    return [
      id,
      {
        plan: 'M' + dots.map((p) => p.join(',')).join('L') + 'Z',
        profile:
          'M0 52 L' +
          heights.map((h, i) => (i * 600) / (heights.length - 1) + ',' + (50 - h)).join('L') +
          ' L600 52Z',
      },
    ];
  }),
);
export function MapCredit() {
  return (
    <span class="ct-credit">
      © OpenStreetMap contributors · ODbL / © GeoBasis-DE / LVermGeoRP 2026
    </span>
  );
}
export function CourseMap({ id, section = null }: { section?: Section | null; id: CourseId }) {
  const map = index[id],
    drawing = drawings.get(id)!;
  const [sx, sy] = map.dots[0]!;
  return (
    <svg class="ct-map" viewBox="0 0 600 360" aria-hidden="true">
      <g fill="none" stroke-linejoin="round" stroke-linecap="round">
        <path d={drawing.plan} stroke="#061321" stroke-width="14" />
        <path d={drawing.plan} stroke="#f9f6ed" stroke-width="7" />
        {section ? (
          <path
            d={drawing.plan}
            stroke="#ffca35"
            stroke-width="13"
            pathLength={map.length}
            stroke-dasharray={String(section.to - section.from) + ' ' + map.length}
            stroke-dashoffset={-section.from}
          />
        ) : (
          <>
            <path
              d={drawing.plan}
              stroke="#ffca35"
              stroke-width="7"
              pathLength="300"
              stroke-dasharray="100 200"
            />
            <path
              d={drawing.plan}
              stroke="#5ee1d6"
              stroke-width="7"
              pathLength="300"
              stroke-dasharray="100 200"
              stroke-dashoffset="-100"
            />
          </>
        )}
      </g>
      <circle cx={sx} cy={sy} r="10" fill="#fff" stroke="#0b1b2e" stroke-width="6" />
    </svg>
  );
}
interface Props {
  contest: Contest | null;
  music: MusicLevel;
  setMusic: (value: number) => void;
  refresh: () => void;
  events: () => void;
  selectContest: (next: Contest | null) => void;
  language: Language;
  setup: Setup;
  best: number;
  loading: boolean;
  failed: boolean;
  change: (s: Setup) => void;
  back: () => void;
  go: () => void;
}
export function CircuitMenu({
  contest,
  music,
  setMusic,
  refresh,
  events,
  selectContest,
  language,
  setup: s,
  best,
  loading,
  failed,
  change,
  back,
  go,
}: Props) {
  const en = language === 'en',
    t = (ko: string, eng: string) => (en ? eng : ko);
  const course = courses.find((c) => c.id === s.id)!,
    map = index[s.id];
  const practice = sections(s.id, map);
  const routes = battleRoutes(s.id, map);
  const section = contest
    ? routes[contest.kind === 'battle' ? contest.route : 3]!
    : s.practice === null
      ? null
      : practice[s.practice]!;
  const spec = circuitPreset(s);
  const selected = selectedCar(s);
  const fixed = s.group !== 'road',
    challenge = contest ? null : targetCar(s);
  const light = [t('아침', 'Morning'), t('낮', 'Midday'), t('노을', 'Sunset'), t('심야', 'Night')];
  const paceNames = en ? ['Safe', 'Sport', 'Limit'] : ['안전 주행', '스포츠', '한계 주행'];
  const guide = (
    <div class="ct-guidance">
      <GuidePicker en={en} options={s} change={(v) => change({ ...s, ...v })} />
      <select
        class="ct-guide-pace"
        value={s.guidePace}
        disabled={!s.guide}
        aria-label={t('코너 안내 속도', 'Corner guide pace')}
        onChange={(e) => change({ ...s, guidePace: guidePaces[e.currentTarget.selectedIndex]! })}
      >
        {guidePaces.map((pace, i) => (
          <option value={pace}>{paceNames[i]}</option>
        ))}
      </select>
    </div>
  );
  const vehicle = (
    <div class="ct-selects">
      <label>
        {t('차량', 'Vehicle')}
        <select
          value={selected}
          title={carName(selected)}
          onChange={(e) => {
            const value = e.currentTarget.value;
            if (isSport(value)) change({ ...s, group: 'sports', sport: value });
            else if (isVehicleId(value)) change({ ...s, group: 'road', car: value });
            else {
              const legend = legends.find((id) => id === value);
              if (legend) change({ ...s, group: 'legends', legend });
            }
          }}
        >
          {(s.filter === 'road' || s.filter === 'all') &&
            VEHICLE_PRESET_ORDER.map((id) => (
              <option key={id} value={id}>
                {carName(id)}
              </option>
            ))}
          {(s.filter === 'legends' || s.filter === 'all') &&
            legends.map((id) => (
              <option key={id} value={id}>
                {carName(id)}
              </option>
            ))}
          {!contest &&
            (s.filter === 'sports' || s.filter === 'all') &&
            sports.map((id) => (
              <option key={id} value={id}>
                {carName(id)}
              </option>
            ))}
        </select>
      </label>
      <label>
        {t('시간대', 'Time')}
        <select
          value={s.time}
          onChange={(e) => change({ ...s, time: times[e.currentTarget.selectedIndex]! })}
        >
          {times.map((time, i) => (
            <option value={time}>{light[i]}</option>
          ))}
        </select>
      </label>
    </div>
  );
  return (
    <main
      class={
        contest?.kind === 'race'
          ? 'ct-menu ct-match ct-racing'
          : contest
            ? 'ct-menu ct-match ct-dueling'
            : section
              ? 'ct-menu ct-drills'
              : 'ct-menu'
      }
    >
      <header>
        <div class="ct-return">
          <button class="ct-back" onClick={back} disabled={loading}>
            ← {t('메인 메뉴', 'Main menu')}
          </button>
          <button
            class="ct-events-link"
            onClick={events}
            disabled={loading || s.group === 'sports'}
          >
            {t('챔피언십 · 라이벌', 'Cup & Rivals')}
          </button>
        </div>
        <div class="ct-disciplines" role="group" aria-label={t('서킷 주행', 'Circuit driving')}>
          <i class="ct-chequer" />
          <button disabled={loading} aria-pressed={!contest} onClick={() => selectContest(null)}>
            {t('솔로', 'Solo')}
          </button>
          <button
            disabled={loading || s.group === 'sports'}
            class="ct-battle"
            aria-pressed={contest?.kind === 'battle'}
            onClick={() => selectContest(contest?.kind === 'battle' ? contest : battleChoice)}
          >
            {t('배틀', 'Battle')}
          </button>
          <button
            disabled={loading || s.group === 'sports'}
            class="ct-race"
            aria-pressed={contest?.kind === 'race'}
            onClick={() => selectContest(contest?.kind === 'race' ? contest : raceChoice(s.id))}
          >
            {t('레이스', 'Race')}
          </button>
        </div>
        <div class="ct-roster" role="group" aria-label={t('차량 필터', 'Car filter')}>
          {(['all', 'road', 'sports', 'legends'] as const)
            .filter((f) => !contest || f !== 'sports')
            .map((filter) => (
              <button
                key={filter}
                disabled={loading}
                aria-pressed={s.filter === filter}
                onClick={() => change({ ...s, filter, group: filter === 'all' ? s.group : filter })}
              >
                {filter === 'all'
                  ? t('전체', 'All') + (contest ? ' · 13' : ' · 18')
                  : filter === 'road'
                    ? t('일반', 'Road') + ' · 8'
                    : filter === 'legends'
                      ? 'Legends · 5'
                      : t('스포츠', 'Sports') + ' · 5'}
              </button>
            ))}
        </div>
      </header>
      <div class="ct-layout">
        <section class="ct-guide">
          <div class="ct-routes">
            {courses.map((c, i) => (
              <button
                key={c.id}
                disabled={loading}
                aria-pressed={s.id === c.id}
                onClick={() => change({ ...s, id: c.id, practice: s.practice === null ? null : 0 })}
              >
                0{i + 1} {c.name}
              </button>
            ))}
          </div>
          {contest?.kind === 'battle' ? (
            <BattlePair
              setup={s}
              contest={contest}
              en={en}
              loading={loading}
              change={selectContest}
            >
              <CourseMap id={s.id} section={section} />
            </BattlePair>
          ) : contest?.kind === 'race' && contest.format !== 'oneMake' ? (
            <RaceLineup
              loading={loading}
              contest={contest}
              en={en}
              change={selectContest}
              setup={s}
            />
          ) : (
            <>
              <div class="ct-art">
                <div class="ct-stamp">EIFEL / DE</div>
                <CourseMap id={s.id} section={section} />
                <Showroom model={selected} />
                <div class="ct-track-name">
                  <small>
                    {course.year}
                    {challenge ? ' · ' + (map.length / 1000).toFixed(3) + ' km' : ''}
                  </small>
                  <h1>{course.name}</h1>
                </div>
              </div>
              <svg
                class="ct-profile"
                viewBox="0 0 600 54"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d={drawings.get(s.id)!.profile}
                  stroke="#66dbcd"
                  stroke-width="2"
                  fill="#54dbd32e"
                />
              </svg>
            </>
          )}
          {challenge ? (
            <RecordSummary car={challenge} best={best} en={en} />
          ) : (
            <div class="ct-measures" role="group" aria-label={carName(selected)}>
              <div>
                <small>{t('한 바퀴', 'Length')}</small>
                <b>
                  {(map.length / 1000).toFixed(3)} <em>km</em>
                </b>
              </div>
              <div>
                <small>{t('고저차', 'Elevation range')}</small>
                <b>
                  {map.relief} <em>m</em>
                </b>
              </div>
              <div>
                <small>
                  {contest
                    ? contest.kind === 'race'
                      ? t('주행 거리', 'Race length')
                      : t('대결 거리', 'Route')
                    : section
                      ? t('연습 거리', 'Section')
                      : t('개인 최고', 'Personal best')}
                </small>
                <b>
                  {section ? (
                    <>
                      {contest?.kind === 'race' ? (
                        <>
                          {((contest.laps * map.length) / 1000).toFixed(2)} <em>km</em>
                        </>
                      ) : (
                        <>
                          {Math.round(section.to - section.from)} <em>m</em>
                        </>
                      )}
                    </>
                  ) : (
                    formatTime(best)
                  )}
                </b>
              </div>
            </div>
          )}
          <div class="ct-map-options">
            <MapCredit />
            <MapSwitch en={en} change={refresh} disabled={loading} />
          </div>
        </section>
        <fieldset class="ct-setup" disabled={loading}>
          {contest?.kind === 'race' ? (
            <RaceMenu setup={s} contest={contest} en={en} change={selectContest}>
              {vehicle}
            </RaceMenu>
          ) : contest ? (
            <BattleMenu setup={s} contest={contest} routes={routes} en={en} change={selectContest}>
              {vehicle}
            </BattleMenu>
          ) : (
            <>
              <div class="ct-choice">
                {[true, false].map((attack) => (
                  <button
                    aria-pressed={!section && s.attack === attack}
                    onClick={() => change({ ...s, attack, practice: null })}
                  >
                    {attack ? t('타임 어택', 'Time attack') : t('자유 주행', 'Free drive')}
                  </button>
                ))}
                <button
                  aria-pressed={!!section}
                  onClick={() => change({ ...s, attack: false, practice: s.practice ?? 0 })}
                >
                  {t('구간 연습', 'Practice')}
                </button>
              </div>
              {section && (
                <div class="ct-selects ct-section">
                  <label>
                    {t('코너 또는 섹터', 'Corner or sector')}
                    <select
                      value={s.practice!}
                      onChange={(e) => change({ ...s, practice: e.currentTarget.selectedIndex })}
                    >
                      {practice.map((item, i) => (
                        <option value={i}>
                          {item.name.startsWith('S') && item.name.length === 2
                            ? t('섹터 ', 'Sector ') + item.name[1]
                            : item.name}{' '}
                          · {Math.round(item.to - item.from)} m
                        </option>
                      ))}
                    </select>
                  </label>
                  <span>
                    {t('준비 거리', 'Run-up')}
                    <b>180 m</b>
                  </span>
                </div>
              )}
              {vehicle}
              {fixed ? (
                <FixedSetup
                  setup={s}
                  version={map.version}
                  spec={spec}
                  best={best}
                  en={en}
                  change={change}
                />
              ) : (
                <CircuitTuning setup={s} spec={spec} en={en} change={change} />
              )}
              <div class="ct-driver-options">
                {!section && !s.attack && (
                  <label class="ct-ghost-toggle">
                    <input
                      type="checkbox"
                      class="ct-live-option"
                      checked={s.live}
                      onChange={() => change({ ...s, live: !s.live })}
                    />
                    {t('AI와 함께 주행', 'Drive with AI')}
                  </label>
                )}
                {fixed && (section || s.attack) && (
                  <span class="ct-access">
                    {s.group === 'sports'
                      ? t('스포츠 · 솔로 전용', 'Sports · solo only')
                      : t('면허·구매 불필요', 'No license or purchase')}
                  </span>
                )}
                {s.attack && !fixed && (
                  <button
                    class="ct-ghost-toggle ct-road-ghost"
                    title={carName(selected)}
                    onClick={() => change(nextGhost(s))}
                    aria-keyshortcuts="G"
                    aria-pressed={s.roadGhost !== 'off'}
                  >
                    {t('고스트', 'Ghost')} ·{' '}
                    {s.roadGhost === 'ai'
                      ? t('순정 AI', 'Stock AI') + ' (Comfort)'
                      : s.roadGhost === 'personal'
                        ? t('개인 최고', 'Best')
                        : t('끄기', 'Off')}{' '}
                    <kbd>G</kbd>
                  </button>
                )}
                {guide}
              </div>
              <p role="status" class={failed ? 'ct-error' : ''}>
                {failed
                  ? t(
                      '코스를 불러오지 못했습니다. 연결을 확인해 주세요.',
                      'Could not load this course. Check your connection.',
                    )
                  : section && s.id !== 'south'
                    ? t(
                        'R로 구간을 반복합니다. 연습 시간은 랩 기록에 포함되지 않습니다.',
                        'Press R to retry. Practice times stay out of your lap records.',
                      )
                    : !section && !s.attack && s.live && s.id !== 'south'
                      ? t(
                          '같은 사양의 AI와 함께 출발합니다. R로 두 차량을 다시 배치합니다.',
                          'Start with a matching AI car. Press R to restart both cars.',
                        )
                      : s.id === 'south'
                        ? t(
                            '1968년 복원판입니다. 옛 피트와 분기, Bocksberg와 Müllenbach 일부는 추정해 만들었습니다.',
                            '1968 reconstruction. The pits, junctions and parts of Bocksberg and Müllenbach are estimated.',
                          )
                        : fixed
                          ? challenge
                            ? t(
                                'T13 통과부터 한 바퀴를 잽니다. 유효 랩만 메달을 받습니다.',
                                'Cross T13 to start timing. Only valid laps earn medals.',
                              )
                            : t(
                                '고정 세팅으로 주행합니다. 차고와 잔액은 그대로 유지됩니다.',
                                'Drive the fixed setup. Your garage and balance stay unchanged.',
                              )
                          : t(
                              '면허 없이 모든 차량과 부품을 사용할 수 있습니다. 차고와 잔액은 그대로 유지됩니다.',
                              'All cars and parts are available without a license. Your garage and balance stay unchanged.',
                            )}
              </p>
            </>
          )}
          {contest && (
            <div class="ct-driver-options">
              {guide}
              <CompetitionMusic en={en} music={music} change={setMusic} />
            </div>
          )}
          {contest && failed && (
            <p class="ct-error" role="alert">
              {t('코스 로드 실패', 'Could not load track')}
            </p>
          )}
          <button class="ct-go" onClick={go} aria-keyshortcuts="Enter">
            {loading
              ? t('코스 준비 중…', 'Preparing track…')
              : failed
                ? t('다시 시도', 'Retry')
                : contest
                  ? contest.kind === 'race'
                    ? t('레이스 시작', 'Start race')
                    : t('배틀 시작', 'Start battle')
                  : t('주행 시작', 'Start driving')}
            <span>Enter / Start ❯❯</span>
          </button>
        </fieldset>
      </div>
    </main>
  );
}
