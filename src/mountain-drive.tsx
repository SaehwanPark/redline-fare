import { CleanStatus } from './hud/CleanStatus';
import { DriveTrophy } from './drive-trophy';
import { courseMap } from './course-map-store';
import { RouteMap } from './hud/RouteMap';
import type { TimedTrip } from './mountain-trip';
import { FIXED_DT, type RawInputFrame } from './shared/types';
import { mountainDash } from './hud/MountainDash';
import { render } from 'preact';
import { mountainSimulation } from './mountain-simulation';
import { RendererController } from './renderer';
import { runCenter } from './center-session';
import type { Track } from './shared/circuit/track';
import { mountainRun } from './mountain-run';
import { CornerGuide } from './shared/circuit/guide';
import { guideProfile } from './data/guide-profile';
import { formatTime } from './shared/circuit/timing';
import { recoveryPoint, type MountainSetup } from './shared/mountain';
import { STOCK_ASSISTS, type DriverSettings } from './shared/driver-settings';

export async function driveMountain(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  setup: MountainSetup,
  track: Track,
  menu: () => void,
  journey?: { trip: TimedTrip; change(restart: boolean): void },
) {
  const trip = journey?.trip;
  const stop: RawInputFrame = {
    throttle: 0,
    brake: 1,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookPitch: 0,
    freelookYaw: 0,
    isDigitalSteer: false,
    gearShiftRequest: 0,
    assists: STOCK_ASSISTS,
  };
  const en = settings.language === 'en',
    run = await mountainRun(track, setup, settings, trip),
    start = run.start;
  const sim = await mountainSimulation(track, start, setup.car, 71);
  let renderer: RendererController;
  try {
    renderer = await RendererController.create(canvas, sim.layout, sim.getPreset());
  } catch (e) {
    sim.dispose();
    throw e;
  }
  renderer.circuitTime = setup.time;
  renderer.markPractice(run.section);
  if (run.replay) renderer.followGhost(run.replay);
  const guide = (renderer.guide = new CornerGuide(
    track,
    setup.guidance?.guide ?? true,
    guideProfile(sim.getPreset(), 'Sport', STOCK_ASSISTS),
    'safe',
    () => run.done || clock.finished,
  ));
  if (run.timer) sim.reset();
  let clock = run.clock,
    idle = true,
    reset = false;
  const v = sim.getSnapshot();
  let leaving = false,
    pausedNow = false;
  function leave() {
    if (leaving) return;
    leaving = true;
    clock.clean?.stop('retire');
    trip?.close();
    if (run.replay) delete run.replay.onStored;
    run.replay?.cancel();
    session.dispose();
    menu();
  }
  function changeLeg(restart: boolean) {
    if (!journey || leaving) return;
    if (!restart && !journey.trip.confirm(pausedNow)) return;
    if (restart) {
      clock.clean?.stop('reset');
      journey.trip.close();
    }
    leaving = true;
    session.dispose();
    journey.change(restart);
  }
  function retry() {
    if (journey) return changeLeg(true);
    reset = true;
    session.restart();
  }
  function draw(paused: boolean) {
    const s = clock.loc.s - run.section.from,
      length = run.section.to - run.section.from;
    guide.update(clock.loc, v.speedMs);
    pausedNow = paused;
    const done = run.done,
      turn = trip?.stage === 'turn',
      invalid = clock.fault || trip?.invalid;
    const heading = paused
      ? en
        ? 'Paused'
        : '일시정지'
      : turn
        ? en
          ? 'Downhill complete'
          : '다운힐 완주'
        : invalid
          ? en
            ? 'Invalid run'
            : '기록 무효'
          : trip
            ? en
              ? 'Round trip complete'
              : '왕복 완주'
            : en
              ? 'Finish'
              : '완주';
    render(
      <div class="mp-hud" data-legend={!!v.track}>
        <aside class="mp-route" aria-label={sim.getPreset().name}>
          <small>
            {trip ? (setup.uphill ? '2 / 2' : '1 / 2') : 'HARUNA'} /{' '}
            {setup.uphill ? (en ? 'UPHILL' : '업힐') : en ? 'DOWNHILL' : '다운힐'}
          </small>
          <b>{formatTime(run.time)}</b>
          <span>
            {s < 0 ? (en ? 'Start' : '출발선') : en ? 'Finish' : '결승선'}{' '}
            {Math.ceil(s < 0 ? -s : Math.max(0, length - s))} m
          </span>
          <progress max={length} value={Math.max(0, s)} />
          {!trip && clock.best && (
            <span>
              {en ? 'Best' : '최고'} {formatTime(clock.best.time)}
            </span>
          )}
          {run.replay?.available && (
            <small
              class="mp-ghost"
              role="status"
              title={sim.getPreset().name}
              aria-label={sim.getPreset().name}
            >
              {en ? 'Ghost' : '개인 고스트'} · {run.replay.enabled ? 'ON' : 'OFF'} [G]
            </small>
          )}
          {trip && trip.best !== null && (
            <span>
              {en ? 'Round trip best' : '왕복 최고'} {formatTime(trip.best * FIXED_DT)}
            </span>
          )}
          {invalid && <strong>{en ? 'Invalid run' : '기록 무효'}</strong>}
        </aside>
        {courseMap.enabled && !paused && (
          <RouteMap
            hood={renderer.closeView}
            loc={clock.loc}
            car={v}
            section={run.section}
            en={en}
          />
        )}
        {mountainDash(
          v,
          guide,
          !idle && !paused && !done && !clock.finished,
          length - s,
          en,
          !!setup.guidance?.guideDetail,
          renderer.adviceHeight(),
          !done && <CleanStatus challenge={challenge} en={en} />,
          !paused &&
            (trip?.stage === 'braking'
              ? en
                ? 'Braking for turnaround…'
                : '자동 제동 중…'
              : idle &&
                (en
                  ? 'W Accelerate S Brake A D Steer R ' +
                    (trip ? 'Restart trip' : run.timer ? 'Restart' : 'Recover') +
                    ' Esc Pause'
                  : 'W 가속 S 제동 A D 조향 R ' +
                    (trip ? '왕복 재시작' : run.timer ? '재시작' : '복귀') +
                    ' Esc 일시정지')),
        )}
        {(done || paused) && (
          <div class="mp-screen mp-stop hud-interactive">
            <section class="mp-menu">
              <small>GUNMA 33 / {sim.getPreset().name}</small>
              <h1>{heading}</h1>
              {done && <CleanStatus challenge={challenge} en={en} report />}
              {trip && done && !paused ? (
                <div class="mp-times">
                  <p>
                    {en ? 'Downhill' : '다운힐'} <b>{formatTime(trip.down * FIXED_DT)}</b>
                  </p>
                  {!turn && (
                    <>
                      <p>
                        {en ? 'Uphill' : '업힐'} <b>{formatTime(trip.up * FIXED_DT)}</b>
                      </p>
                      <p>
                        {en ? 'Total' : '합계'}{' '}
                        <b class="mp-total">{formatTime(trip.total * FIXED_DT)}</b>
                      </p>
                    </>
                  )}
                  {v.track?.electric && (
                    <p>
                      {en ? 'Charge' : '남은 전력'}{' '}
                      <b>{v.track.electric.energyKWh.toFixed(2)} kWh</b>
                    </p>
                  )}
                  {turn && v.track?.electric && (
                    <span>
                      {en
                        ? 'Uphill starts with the standard charge.'
                        : '업힐은 해당 차량의 기본 충전량으로 시작합니다.'}
                    </span>
                  )}
                  {invalid && (
                    <strong>
                      {en
                        ? 'Invalid leg · Total will not be saved'
                        : '무효 구간 포함 · 합계 저장 불가'}
                    </strong>
                  )}
                </div>
              ) : (
                <p>{formatTime(run.time)}</p>
              )}
              {run.timer && (
                <p>
                  {en ? 'Entry / min / exit' : '진입 / 최저 / 탈출'} ·{' '}
                  {[run.timer.entry, run.timer.minimum, run.timer.exit]
                    .map((x) => (isFinite(x) ? Math.round(x) : '–'))
                    .join(' / ')}{' '}
                  km/h
                </p>
              )}
              {clock.personal && run.replay?.backedUp === null && !run.unsaved && (
                <p>{en ? 'Saving ghost…' : '고스트 저장 중…'}</p>
              )}
              {run.unsaved && (
                <p role="alert">{en ? 'Save incomplete' : '저장하지 못한 항목이 있습니다'}</p>
              )}
              <div class="mp-tabs">
                {paused && (
                  <button class="mp-go" onClick={session.toggle}>
                    {en ? 'Resume' : '계속'}
                  </button>
                )}
                {turn && !paused && (
                  <button class="mp-go mp-next" onClick={() => changeLeg(false)}>
                    {en ? 'Start uphill ↵' : '업힐 출발 ↵'}
                  </button>
                )}
                <button class={done && !turn && !paused ? 'mp-go' : ''} onClick={retry}>
                  {trip ? (en ? 'Restart trip' : '왕복 재시작') : en ? 'Restart' : '재시작'}
                </button>
                <button onClick={leave}>{en ? 'Menu' : '산길 메뉴'}</button>
              </div>
            </section>
          </div>
        )}
      </div>,
      hud,
    );
  }
  const challenge = new DriveTrophy(run.clock.clean, {
    route: setup.uphill ? 'up' : 'down',
    car: setup.car,
  });
  const session = runCenter(
    { ...settings, assists: STOCK_ASSISTS },
    {
      sim,
      renderer,
      challenge,
      draw,
      blocked: () => (trip ? trip.stage === 'complete' : run.done),
      controls: {
        onToggleNav3d: () => {
          guide.enabled = !guide.enabled;
          if (setup.guidance) setup.guidance.guide = guide.enabled;
        },
      },
      menu(e) {
        if (courseMap.shortcut(e)) {
          if (!e.repeat) draw(pausedNow);
          return true;
        }
        if (trip && e.code === 'KeyR') {
          if (!e.repeat) retry();
          return true;
        }
        if (trip?.stage === 'turn') {
          if (!pausedNow && e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
            if (!e.repeat) changeLeg(false);
            return true;
          }
          return false;
        }
        if (run.replay && e.code === 'KeyG' && !e.repeat) {
          run.replay.enabled = !run.replay.enabled;
          return true;
        }
        if (run.done && !e.repeat) {
          if (e.code === 'Escape') leave();
          else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) retry();
          else return false;
          return true;
        }
        return false;
      },
      step(input) {
        if (trip?.stage === 'turn') return;
        if (idle && !input.throttle && !input.brake) return;
        idle = false;
        if (trip?.stage === 'braking') {
          // Ease off before the gearbox interprets a held pedal as reverse.
          stop.brake = v.forwardSpeedMs < 2 ? 0.3 : 1;
          sim.step(stop);
        } else sim.step(input);
        run.tick(v);
        if (
          !clock.finished &&
          !run.done &&
          (clock.loc.index < 2 || clock.loc.index >= track.points.length - 3)
        )
          recover();
      },
      restart() {
        idle = true;
        if (reset || run.done || run.timer) {
          reset = false;
          sim.reset();
          run.restart();
          challenge.restart();
          clock = run.clock;
        } else recover();
      },
    },
  );
  function recover() {
    const index = recoveryPoint(track, clock.loc.index);
    sim.recoverCircuit(index);
    clock.recover(index);
    renderer.resetVisuals(v);
  }
  if (run.replay)
    run.replay.onStored = () => {
      if (run.done) draw(false);
    };
  session.input.resetForCircuit();
  draw(false);
}
