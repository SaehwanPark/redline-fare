import { render } from 'preact';
import { HeadlessSimulation } from './core';
import { RendererController } from './renderer';
import { runCenter } from './center-session';
import { circuitLayout, type Track } from './shared/circuit/track';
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
) {
  const en = settings.language === 'en',
    run = await mountainRun(track, setup, settings),
    start = run.start;
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, start),
    presetId: setup.car,
    drivingMode: 'Sport',
    seed: 71,
  });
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
    true,
    guideProfile(sim.getPreset(), 'Sport', STOCK_ASSISTS),
    'safe',
  ));
  if (run.timer) sim.reset();
  let clock = run.clock,
    idle = true,
    reset = false;
  const v = sim.getSnapshot();
  function leave() {
    if (run.replay) delete run.replay.onStored;
    run.replay?.cancel();
    session.dispose();
    menu();
  }
  function retry() {
    reset = true;
    session.restart();
  }
  function draw(paused: boolean) {
    const s = clock.loc.s - run.section.from,
      length = run.section.to - run.section.from;
    guide.update(clock.loc, v.speedMs);
    const done = run.done;
    render(
      <div class="mp-hud">
        <aside class="mp-route">
          <small>
            HARUNA / {setup.uphill ? (en ? 'UPHILL' : '업힐') : en ? 'DOWNHILL' : '다운힐'}
          </small>
          <b>{formatTime(run.time)}</b>
          <span>
            {s < 0 ? (en ? 'Start' : '출발선') : en ? 'Finish' : '결승선'}
            {Math.ceil(s < 0 ? -s : Math.max(0, length - s))} m
          </span>
          <progress max={length} value={Math.max(0, s)} />
          {clock.best && (
            <span>
              {en ? 'Best' : '최고'} {formatTime(clock.best.time)}
            </span>
          )}
          {run.replay?.available && (
            <small class="mp-ghost">
              {en ? 'Ghost' : '개인 고스트'} · {run.replay.enabled ? 'ON' : 'OFF'} [G]
            </small>
          )}
          {clock.fault && <strong>{en ? 'Invalid run' : '기록 무효'}</strong>}
        </aside>
        {!idle && !done && guide.direction !== 0 && guide.distance <= length - s + 5 && (
          <aside class="mp-turn" data-brake={guide.brake}>
            <small>
              {guide.brake ? (en ? 'Brake' : '감속') : en ? 'Target' : '권장'} · {guide.distance} m
            </small>
            <b>
              {guide.direction > 0 ? '↱' : '↰'} {guide.targetKmh} <small>km/h</small>
            </b>
          </aside>
        )}
        <aside class="mp-speed">
          {v.penalty && <strong>{en ? 'Power limited' : '출력 제한'}</strong>}
          <b>
            {Math.round(v.speedKmh)} <small>km/h</small>
          </b>
          <progress max={v.maxRpm} value={v.engineRpm} />
          <span>
            {v.gear < 0 ? 'R' : v.gear || 'N'} · {Math.round(v.engineRpm)} rpm
          </span>
        </aside>
        {idle && !paused && (
          <p class="mp-tip">
            {en
              ? 'W Accelerate S Brake A D Steer R ' +
                (run.timer ? 'Restart' : 'Recover') +
                ' Esc Pause'
              : 'W 가속 S 제동 A D 조향 R ' + (run.timer ? '재시작' : '복귀') + ' Esc 일시정지'}
          </p>
        )}
        {(done || paused) && (
          <div class="mp-screen mp-stop hud-interactive">
            <section class="mp-menu">
              <small>GUNMA 33 / {sim.getPreset().name}</small>
              <h1>
                {paused
                  ? en
                    ? 'Paused'
                    : '일시정지'
                  : clock.fault
                    ? en
                      ? 'Invalid run'
                      : '기록 무효'
                    : en
                      ? 'Finish'
                      : '완주'}
              </h1>
              <p>{formatTime(run.time)}</p>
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
                <button class={done ? 'mp-go' : ''} onClick={retry}>
                  {en ? 'Restart' : '재시작'}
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
  const session = runCenter(
    { ...settings, assists: STOCK_ASSISTS },
    {
      sim,
      renderer,
      draw,
      blocked: () => run.done,
      controls: {
        onToggleNav3d: () => {
          guide.enabled = !guide.enabled;
        },
      },
      menu(e) {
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
        if (idle && !input.throttle && !input.brake) return;
        idle = false;
        sim.step(input);
        run.tick(v);
        if (!run.done && (clock.loc.index < 2 || clock.loc.index >= track.points.length - 3))
          recover();
      },
      restart() {
        idle = true;
        if (reset || run.done || run.timer) {
          reset = false;
          sim.reset();
          run.restart();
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
