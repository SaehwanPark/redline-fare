import type { TrophyPlace } from './shared/trophies';
import { trophyMountain } from './shared/trophy-setup';
import { moveInMenu, watchPad } from './input/gamepad-menu';
import { courseMap } from './course-map-store';
import { MapSwitch } from './hud/RouteMap';
import { GuidePicker } from './hud/GuidePicker';
import { render } from 'preact';
import { parseTrack, reverseRoute, type Track } from './shared/circuit/track';
import { MountainSelection } from './mountain-selection';
import { carName, fleet, carGroup } from './shared/fleet';
import { CarFilters } from './hud/CarFilters';
import type { DriverSettings } from './shared/driver-settings';
import { drillLabel, drills, type MountainSetup } from './shared/mountain';
import { RivalStore } from './mountain-rival-store';
import { RivalSeries } from './shared/mountain-rivals';
import { TimedTrip } from './mountain-trip';
import { driveBattle } from './mountain-match';
import { driveMountain } from './mountain-drive';
import { times } from './shared/circuit/setup';
import './hud/mountain.css';

export function visitMountain(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  pick?: TrophyPlace,
) {
  const en = settings.language === 'en';
  const guidance = { guide: true, guideDetail: false };
  const selection = new MountainSelection(() => localStorage);
  const initial: MountainSetup = {
    guidance,
    drill: null,
    uphill: false,
    car: selection.car,
    time: 'midday',
  };
  if (pick) selection.filter = 'all';
  const setup = pick ? trophyMountain(initial, pick) : initial;
  return new Promise<void>((resolve) => {
    let track: Track | undefined,
      loading = false,
      roundTrip = false,
      rival = false,
      archive: RivalStore | undefined,
      failed = false;
    const unwatch = watchPad((pressed) => {
      if (loading) return;
      const root = hud.querySelector('.mp-menu');
      if (!root) return;
      if (pressed & (1 << 9)) start();
      else moveInMenu(root, pressed, close, start);
    });
    function close() {
      if (loading) return;
      unwatch();
      window.removeEventListener('keydown', key);
      render(null, hud);
      resolve();
    }
    function key(e: KeyboardEvent) {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        // Cancel only the setup menu, even if the trophy dialog remounts in this task.
        e.preventDefault();
        close();
        return;
      }
      if (!loading && courseMap.shortcut(e)) {
        e.preventDefault();
        draw();
        return;
      }
      if (e.code === 'KeyN' && !loading && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        guidance.guide = !guidance.guide;
        draw();
      }
      if (
        e.code === 'Enter' &&
        !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        start();
      }
    }
    function menu() {
      loading = false;
      window.addEventListener('keydown', key);
      draw();
    }
    function start() {
      if (loading) return;
      loading = true;
      void open();
    }
    async function road() {
      if (!track) {
        const response = await fetch('./circuits/haruna.json');
        if (!response.ok) throw Error('Missing route');
        track = parseTrack(await response.json(), 'haruna');
      }
      return track;
    }
    async function prepareRival() {
      if (archive) return;
      loading = true;
      failed = false;
      draw();
      try {
        archive = new RivalStore(await road(), settings);
      } catch {
        failed = true;
      }
      loading = false;
      draw();
    }
    async function open(prior?: TimedTrip) {
      failed = false;
      draw();
      try {
        const track = await road();
        window.removeEventListener('keydown', key);
        if (rival) {
          const store = (archive ??= new RivalStore(track, settings));
          const series =
            store.last?.result === null
              ? store.last
              : new RivalSeries(setup.car, setup.duel?.opponent ?? setup.car, setup.time);
          const leg = series.begin();
          leg.guidance = guidance;
          await driveBattle(
            canvas,
            hud,
            settings,
            leg,
            leg.duel,
            leg.uphill ? reverseRoute(track) : track,
            menu,
            {
              series,
              leg,
              store,
              next: () => void open(),
            },
          );
          return;
        }
        if (roundTrip) {
          const trip = prior ?? new TimedTrip(track, setup.car, settings);
          const uphill = trip.stage === 'up';
          await driveMountain(
            canvas,
            hud,
            settings,
            { ...setup, uphill },
            uphill ? reverseRoute(track) : track,
            menu,
            {
              trip,
              change: (restart) => void open(restart ? undefined : trip),
            },
          );
          return;
        }
        const way = setup.uphill ? reverseRoute(track) : track;
        if (setup.duel) await driveBattle(canvas, hud, settings, setup, setup.duel, way, menu);
        else await driveMountain(canvas, hud, settings, setup, way, menu);
      } catch (e) {
        console.error(e);
        failed = true;
        menu();
      }
    }
    function draw() {
      const duel = setup.duel;
      const last = rival ? archive?.last : null;
      const resume = last?.result === null ? last : null;
      const fixed = roundTrip || rival;
      const filter = resume ? 'all' : selection.filter;
      const cars = filter === 'all' ? fleet : fleet.filter((id) => carGroup(id) === filter);
      render(
        <main class="mp-screen hud-interactive">
          <section class={duel ? 'mp-menu mp-pair' : 'mp-menu'}>
            <div class="mp-options">
              <MapSwitch en={en} change={draw} disabled={loading} />
              <GuidePicker
                options={guidance}
                en={en}
                disabled={loading}
                change={(v) => {
                  Object.assign(guidance, v);
                  draw();
                }}
              />
            </div>
            <small>33 / GUNMA · JAPAN</small>
            <h1>{en ? 'Mount Haruna' : '하루나산'}</h1>
            <p>
              {rival ? (
                en ? (
                  'Breakaway · Down & up · 4 legs'
                ) : (
                  'Breakaway · 다운힐과 업힐 · 4구간'
                )
              ) : roundTrip ? (
                en ? (
                  '18.61 km · Downhill → Uphill'
                ) : (
                  '18.61 km · 다운힐 → 업힐'
                )
              ) : (
                <>
                  9.31 km · {setup.uphill ? '+' : '−'}385 m · {en ? 'Closed road' : '통제 도로'}
                </>
              )}
            </p>
            <fieldset disabled={loading}>
              {!fixed && (
                <div class="mp-tabs">
                  {[false, true].map((up) => (
                    <button
                      aria-pressed={up === setup.uphill}
                      onClick={() => {
                        setup.uphill = up;
                        draw();
                      }}
                    >
                      {up ? (en ? 'Uphill' : '업힐') : en ? 'Downhill' : '다운힐'}
                    </button>
                  ))}
                </div>
              )}
              <label>
                {en ? 'Mode' : '주행 모드'}
                <select
                  class="mp-rule"
                  value={rival ? 'rival' : roundTrip ? 'trip' : (duel?.rule ?? 'solo')}
                  onChange={(e) => {
                    const rule = e.currentTarget.value;
                    roundTrip = rule === 'trip';
                    rival = rule === 'rival';
                    if (roundTrip || rival) {
                      setup.uphill = false;
                      setup.drill = null;
                    }
                    setup.duel =
                      rule === 'solo' || roundTrip
                        ? null
                        : {
                            leader: duel?.leader ?? 1,
                            opponent: selection.opponent,
                            rule: rule === 'classic' ? 'classic' : 'breakaway',
                          };
                    if (rival && !archive) void prepareRival();
                    else draw();
                  }}
                >
                  <option value="solo">{en ? 'Solo' : '솔로'}</option>
                  <option value="trip">{en ? 'Solo · Round trip' : '솔로 · 왕복'}</option>
                  <option value="classic">Classic · {en ? 'Pass to win' : '추월 승부'}</option>
                  <option value="breakaway">
                    Breakaway · {en ? 'Pass or lead by 3 s' : '추월 또는 3초 격차'}
                  </option>
                  <option value="rival">{en ? 'Rival series' : '라이벌 종합전'}</option>
                </select>
              </label>
              {!fixed && (
                <label>
                  {en ? 'Section' : '구간'}
                  <select
                    class="mp-mode"
                    value={setup.drill ?? 'full'}
                    onChange={(e) => {
                      setup.drill = drills[e.currentTarget.selectedIndex - 1] ?? null;
                      draw();
                    }}
                  >
                    <option value="full">
                      {duel
                        ? en
                          ? 'Full'
                          : '전 구간'
                        : en
                          ? 'Time attack · Full'
                          : '타임 어택 · 전 구간'}
                    </option>
                    {drills.map((id) => (
                      <option value={id}>
                        {!duel && (en ? 'Practice · ' : '연습 · ')}
                        {drillLabel(id, en)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <CarFilters
                kind="mp"
                en={en}
                filter={filter}
                disabled={!!resume || loading}
                change={(next) => {
                  setup.car = selection.select(next);
                  draw();
                }}
              />
              <label>
                {en ? 'Car' : '차량'}
                <select
                  class="mp-car"
                  disabled={!!resume}
                  value={resume?.car ?? setup.car}
                  onChange={(e) => {
                    setup.car = cars[e.currentTarget.selectedIndex]!;
                    selection.save(setup.car);
                    draw();
                  }}
                >
                  {cars.map((id) => (
                    <option value={id}>{carName(id)}</option>
                  ))}
                </select>
              </label>
              {duel && (
                <>
                  <label>
                    {en ? 'Opponent' : '상대 차량'}
                    <select
                      class="mp-opponent"
                      disabled={!!resume}
                      value={resume?.opponent ?? duel.opponent ?? 'same'}
                      onChange={(e) => {
                        duel.opponent = fleet[e.currentTarget.selectedIndex - 1] ?? null;
                        selection.save(setup.car, duel.opponent);
                        draw();
                      }}
                    >
                      <option value="same">{en ? 'Same car' : '동일 차량'}</option>
                      {fleet.map((id) => (
                        <option value={id}>{carName(id)}</option>
                      ))}
                    </select>
                  </label>
                  {!rival && (
                    <label>
                      {en ? 'Start' : '출발 순서'}
                      <select
                        class="mp-role"
                        value={String(duel.leader)}
                        onChange={(e) => {
                          duel.leader = e.currentTarget.selectedIndex === 0 ? 1 : 0;
                          draw();
                        }}
                      >
                        <option value="1">{en ? 'Chaser' : '후행'}</option>
                        <option value="0">{en ? 'Leader' : '선행'}</option>
                      </select>
                    </label>
                  )}
                </>
              )}
              <label>
                {en ? 'Time' : '시간대'}
                <select
                  disabled={!!resume}
                  value={resume?.time ?? setup.time}
                  onChange={(e) => {
                    setup.time = times[e.currentTarget.selectedIndex]!;
                    draw();
                  }}
                >
                  {times.map((t, i) => (
                    <option value={t}>
                      {
                        (en
                          ? ['Morning', 'Day', 'Evening', 'Midnight']
                          : ['아침', '주간', '저녁', '심야'])[i]
                      }
                    </option>
                  ))}
                </select>
              </label>
              {rival && (
                <div class="mp-series">
                  {last ? (
                    <>
                      <b>
                        {resume
                          ? en
                            ? 'In progress'
                            : '진행 중'
                          : en
                            ? 'Last series'
                            : '지난 대회'}{' '}
                        · {last.score.join(' – ')}{' '}
                        {last.result === 'win'
                          ? en
                            ? 'Won'
                            : '승리'
                          : last.result === 'loss'
                            ? en
                              ? 'Lost'
                              : '패배'
                            : last.result === 'draw'
                              ? en
                                ? 'Draw'
                                : '무승부'
                              : ''}
                      </b>
                      <span>
                        {carName(last.car)} / {carName(last.opponent)}
                      </span>
                    </>
                  ) : (
                    <span>
                      {en
                        ? 'Chase, then lead on each route. A win is worth 1 point.'
                        : '방향마다 후행 후 선행으로 달립니다. 승리하면 1점입니다.'}
                    </span>
                  )}
                  {archive?.temporary && (
                    <strong role="alert">
                      {en
                        ? 'Save failed · Kept until leaving this menu'
                        : '저장 실패 · 산길 메뉴를 나가면 사라집니다'}
                    </strong>
                  )}
                </div>
              )}
              {selection.temporary && (
                <span role="status">
                  {en ? 'Vehicle selection not saved' : '차량 선택을 저장하지 못했습니다'}
                </span>
              )}
              {failed && (
                <p role="alert">
                  {en
                    ? 'Could not open road. Please retry.'
                    : '코스를 불러오지 못했습니다. 다시 시도하세요.'}
                </p>
              )}
              <div class="mp-tabs">
                <button onClick={close}>{en ? 'Back' : '돌아가기'}</button>
                <button class="mp-go" onClick={start}>
                  {loading
                    ? '…'
                    : resume
                      ? (en ? 'Continue' : '이어 달리기') +
                        ' · ' +
                        (resume.results.length + 1) +
                        '/4'
                      : en
                        ? 'Drive ↵'
                        : '주행 시작 ↵'}
                </button>
              </div>
            </fieldset>
            <footer>© OpenStreetMap contributors · ODbL 1.0 · 国土地理院 標高タイル加工</footer>
          </section>
        </main>,
        hud,
      );
    }
    menu();
  });
}
