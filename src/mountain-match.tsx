import { render } from 'preact';
import { mountainBattle } from './mountain-battle';
import { runCenter } from './center-session';
import { guideProfile } from './data/guide-profile';
import { battlePanels } from './hud/BattleHud';
import { mountainDash } from './hud/MountainDash';
import { RendererController } from './renderer';
import { CornerGuide } from './shared/circuit/guide';
import type { Track } from './shared/circuit/track';
import { drillLabel, type MountainDuel, type MountainSetup } from './shared/mountain';
import { STOCK_ASSISTS, type DriverSettings } from './shared/driver-settings';
import './hud/circuit.css';
import './hud/contest.css';

export async function driveBattle(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  setup: MountainSetup,
  duel: MountainDuel,
  track: Track,
  menu: () => void,
) {
  const en = settings.language === 'en';
  const { game, sim } = await mountainBattle(track, setup, duel, 71);
  const { field, judge, progress, route } = game;
  let view: RendererController | undefined;
  try {
    view = await RendererController.create(canvas, sim.layout, sim.getPreset());
    view.circuitTime = setup.time;
    view.markPractice(route);
    await view.showField(field.cars);
  } catch (e) {
    view?.dispose();
    sim.dispose();
    throw e;
  }
  const renderer = view;
  const guide = (renderer.guide = new CornerGuide(
    track,
    true,
    guideProfile(sim.getPreset(), 'Sport', STOCK_ASSISTS),
    'safe',
  ));
  const v = sim.getSnapshot(),
    car = field.cars[0]!;
  const label = setup.drill ? { ...route, name: drillLabel(setup.drill, en) } : route;
  let idle = true;
  function leave() {
    session.dispose();
    menu();
  }
  function retire() {
    session.toggle();
    game.withdraw('retire');
    draw(false);
  }
  function draw(paused: boolean) {
    guide.update(car.loc, v.speedMs);
    const panels = battlePanels(
      judge,
      progress,
      label,
      {
        en,
        paused,
        pad: false,
        music: null,
        series: null,
        pending: false,
        temporary: false,
        unlocked: false,
        resume: session.toggle,
        retry: session.restart,
        retire,
        leave,
        menuLabel: en ? 'Mountain menu' : '산길 메뉴',
      },
      field.cars[1]!.spec.name,
    );
    return render(
      <div class="ct-live mp-duel">
        <div class="ct-hud ct-clock">{panels.status}</div>
        <div class="ct-banner" role="status">
          {panels.banner}
        </div>
        <div class="mp-hud">
          {mountainDash(
            v,
            guide,
            judge.started && progress[0]!.finish < 0,
            route.to - car.loc.s,
            en,
          )}
          {idle && !paused && !game.over && (
            <p class="mp-tip">{en ? 'W Start · Esc Pause' : 'W 출발 · Esc 일시정지'}</p>
          )}
        </div>
        {panels.dialog}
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
      competitors: field.sound,
      blocked: () => game.over,
      controls: {
        onToggleNav3d: () => {
          guide.enabled = !guide.enabled;
        },
      },
      menu(e) {
        if (game.over && e.code === 'Escape' && !e.repeat) {
          leave();
          return true;
        }
        return false;
      },
      step(input) {
        if (idle && !input.throttle && !input.brake) return;
        idle = false;
        game.step(input);
        if (!game.ticks) renderer.resetVisuals(v);
      },
      restart() {
        if (!game.over) game.withdraw('recovery');
        else {
          game.restart();
          idle = true;
        }
      },
    },
  );
  session.input.resetForCircuit();
  draw(false);
}
