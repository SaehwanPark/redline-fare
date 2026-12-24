import { render } from 'preact';
import { HeadlessSimulation } from './core';
import { RendererController } from './renderer';
import { runCenter } from './center-session';
import { circuitLayout, type Track } from './shared/circuit/track';
import { LapClock, formatTime } from './shared/circuit/timing';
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
    start = 10;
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
  renderer.markPractice({ name: 'Haruna', from: 0, to: track.length });
  let clock = new LapClock(track, start),
    idle = true,
    reset = false;
  const v = sim.getSnapshot();
  function leave() {
    session.dispose();
    menu();
  }
  function retry() {
    reset = true;
    session.restart();
  }
  function draw(paused: boolean) {
    const s = clock.loc.s;
    const done = clock.finished;
    render(
      <div class="mp-hud">
        <aside class="mp-route">
          <small>
            HARUNA / {setup.uphill ? (en ? 'UPHILL' : '업힐') : en ? 'DOWNHILL' : '다운힐'}
          </small>
          <b>{formatTime(done ? clock.last : clock.elapsed)}</b>
          <span>
            {s < 0 ? (en ? 'Start' : '출발선') : en ? 'Finish' : '결승선'}
            {Math.ceil(s < 0 ? -s : Math.max(0, track.length - s))} m
          </span>
          <progress max={track.length} value={Math.max(0, s)} />
          {clock.fault && <strong>{en ? 'Invalid run' : '기록 무효'}</strong>}
        </aside>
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
              ? 'W Accelerate S Brake A D Steer R Recover Esc Pause'
              : 'W 가속 S 제동 A D 조향 R 복귀 Esc 일시정지'}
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
                  : clock.lastFault
                    ? en
                      ? 'Invalid run'
                      : '기록 무효'
                    : en
                      ? 'Finish'
                      : '완주'}
              </h1>
              <p>{formatTime(done ? clock.last : clock.elapsed)}</p>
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
      blocked: () => clock.finished,
      menu(e) {
        if (clock.finished && !e.repeat) {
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
        clock.tick(v);
        if (!clock.finished && (clock.loc.index < 2 || clock.loc.index >= track.points.length - 3))
          recover();
      },
      restart() {
        idle = true;
        if (reset || clock.finished) {
          reset = false;
          sim.reset();
          clock = new LapClock(track, start);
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
  session.input.resetForCircuit();
  draw(false);
}
