import { render } from 'preact';
import { parseTrack, reverseRoute, type Track } from './shared/circuit/track';
import { VEHICLE_PRESET_ORDER, VEHICLE_PRESETS } from './shared/presets';
import type { DriverSettings } from './shared/driver-settings';
import { drillLabel, drills, type MountainSetup } from './shared/mountain';
import { driveBattle } from './mountain-match';
import { driveMountain } from './mountain-drive';
import { times } from './shared/circuit/setup';
import './hud/mountain.css';

export function visitMountain(canvas: HTMLElement, hud: HTMLElement, settings: DriverSettings) {
  const en = settings.language === 'en';
  const setup: MountainSetup = { drill: null, uphill: false, car: 'ff_compact', time: 'midday' };
  return new Promise<void>((resolve) => {
    let track: Track | undefined,
      loading = false,
      failed = false;
    function close() {
      if (loading) return;
      window.removeEventListener('keydown', key);
      render(null, hud);
      resolve();
    }
    function key(e: KeyboardEvent) {
      if (e.repeat) return;
      if (e.code === 'Escape') close();
      if (
        e.code === 'Enter' &&
        !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        void start();
      }
    }
    function menu() {
      loading = false;
      window.addEventListener('keydown', key);
      draw();
    }
    async function start() {
      if (loading) return;
      loading = true;
      failed = false;
      draw();
      try {
        if (!track) {
          const response = await fetch('./circuits/haruna.json');
          if (!response.ok) throw Error('Missing route');
          track = parseTrack(await response.json(), 'haruna');
        }
        window.removeEventListener('keydown', key);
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
      render(
        <main class="mp-screen hud-interactive">
          <section class={duel ? 'mp-menu mp-pair' : 'mp-menu'}>
            <small>33 / GUNMA · JAPAN</small>
            <h1>{en ? 'Mount Haruna' : '하루나산'}</h1>
            <p>
              9.31 km · {setup.uphill ? '+' : '−'}385 m · {en ? 'Closed road' : '통제 도로'}
            </p>
            <fieldset disabled={loading}>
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
              <label>
                {en ? 'Mode' : '주행 모드'}
                <select
                  class="mp-rule"
                  value={duel?.rule ?? 'solo'}
                  onChange={(e) => {
                    const rule = e.currentTarget.value;
                    setup.duel =
                      rule === 'solo'
                        ? null
                        : {
                            leader: duel?.leader ?? 1,
                            opponent: duel?.opponent ?? null,
                            rule: rule === 'classic' ? 'classic' : 'breakaway',
                          };
                    draw();
                  }}
                >
                  <option value="solo">{en ? 'Solo' : '솔로'}</option>
                  <option value="classic">Classic · {en ? 'Pass to win' : '추월 승부'}</option>
                  <option value="breakaway">
                    Breakaway · {en ? 'Pass or lead by 3 s' : '추월 또는 3초 격차'}
                  </option>
                </select>
              </label>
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
              <label>
                {en ? 'Car' : '차량'}
                <select
                  class="mp-car"
                  value={setup.car}
                  onChange={(e) => {
                    setup.car = VEHICLE_PRESET_ORDER[e.currentTarget.selectedIndex]!;
                    draw();
                  }}
                >
                  {VEHICLE_PRESET_ORDER.map((id) => (
                    <option value={id}>{VEHICLE_PRESETS[id].name}</option>
                  ))}
                </select>
              </label>
              {duel && (
                <>
                  <label>
                    {en ? 'Opponent' : '상대 차량'}
                    <select
                      class="mp-opponent"
                      value={duel.opponent ?? 'same'}
                      onChange={(e) => {
                        duel.opponent =
                          VEHICLE_PRESET_ORDER[e.currentTarget.selectedIndex - 1] ?? null;
                        draw();
                      }}
                    >
                      <option value="same">{en ? 'Same car' : '동일 차량'}</option>
                      {VEHICLE_PRESET_ORDER.map((id) => (
                        <option value={id}>{VEHICLE_PRESETS[id].name}</option>
                      ))}
                    </select>
                  </label>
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
                </>
              )}
              <label>
                {en ? 'Time' : '시간대'}
                <select
                  value={setup.time}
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
                  {loading ? '…' : en ? 'Drive ↵' : '주행 시작 ↵'}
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
