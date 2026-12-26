import { CleanStatus } from './hud/CleanStatus';
import { DriveTrophy } from './drive-trophy';
import { courseMap } from './course-map-store';
import { RouteMap } from './hud/RouteMap';
import { render } from 'preact';
import type { RivalMatch } from './mountain-rival-store';
import { rivalResult } from './hud/MountainRival';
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
  match?: RivalMatch,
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
    setup.guidance?.guide ?? true,
    guideProfile(sim.getPreset(), 'Sport', STOCK_ASSISTS),
    'safe',
    () => !judge.racing || progress[0]!.finish >= 0,
  ));
  const v = sim.getSnapshot(),
    car = field.cars[0]!;
  const label = setup.drill ? { ...route, name: drillLabel(setup.drill, en) } : route;
  let pausedNow = false,
    idle = true,
    settled = false,
    leaving = false;
  function settle() {
    if (!match || settled || judge.racing) return;
    if (!match.series.settle(match.leg, judge)) throw Error('Invalid rival verdict');
    settled = true;
    match.store.save(match.series);
  }
  function next() {
    if (!match || leaving || !settled || match.series.result) return;
    leaving = true;
    session.dispose();
    match.next();
  }
  function leave() {
    if (leaving) return;
    leaving = true;
    game.clean?.stop('retire');
    session.dispose();
    menu();
  }
  function retire() {
    session.toggle();
    game.withdraw('retire');
    settle();
    draw(false);
  }
  function draw(paused: boolean) {
    pausedNow = paused;
    guide.update(car.loc, v.speedMs);
    const trophy = <CleanStatus challenge={challenge} en={en} report />;
    const panels = battlePanels(
      judge,
      progress,
      match
        ? {
            ...label,
            name:
              (setup.uphill ? (en ? 'Up' : '업힐') : en ? 'Down' : '다운힐') +
              ' ' +
              (match.leg.index + 1) +
              '/4 · ' +
              match.series.score.join('–'),
          }
        : label,
      {
        en,
        waitForFinish: settings.waitForFinish,
        paused,
        pad: false,
        music: null,
        trophy,
        series: null,
        temporary: false,
        unlocked: false,
        resume: session.toggle,
        retry: session.restart,
        retire,
        leave,
        menuLabel: en ? 'Mountain menu' : '산길 메뉴',
      },
      car.spec.name,
      field.cars[1]!.spec.name,
    );
    return render(
      <div class="ct-live mp-duel">
        <div class="ct-hud ct-clock">{panels.status}</div>
        {!settled && (
          <div class="ct-banner" role="status">
            {panels.banner}
          </div>
        )}
        <div class="mp-hud" data-legend={!!v.track}>
          {courseMap.enabled && !paused && (
            <RouteMap
              hood={renderer.closeView}
              loc={car.loc}
              car={v}
              section={route}
              en={en}
              field={field.cars}
            />
          )}
          {mountainDash(
            renderer.spectator ?? v,
            guide,
            !paused && judge.started && progress[0]!.finish < 0,
            route.to - car.loc.s,
            en,
            !!setup.guidance?.guideDetail,
            renderer.adviceHeight(),
            !settled && !judge.over && <CleanStatus challenge={challenge} en={en} />,
            idle && !paused && !game.over && (en ? 'W Start · Esc Pause' : 'W 출발 · Esc 일시정지'),
          )}
        </div>
        {match && settled
          ? rivalResult(
              match.series,
              match.leg,
              judge,
              match.store.temporary,
              en,
              next,
              leave,
              trophy,
            )
          : panels.dialog}
      </div>,
      hud,
    );
  }
  const challenge = new DriveTrophy(game.clean, {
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
      competitors: field.sound,
      blocked: () => game.over || settled,
      settle() {
        if (settings.waitForFinish) {
          renderer.watchFinisher(game.waiting ? 1 : 0, v);
          return false;
        }
        if (settled) return false;
        const refresh = game.settle(24);
        if (refresh) settle();
        return refresh || !judge.racing;
      },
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
        if (settled) {
          if (e.code === 'Escape' && !e.repeat) leave();
          if (e.code === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement)) next();
          return true;
        }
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
        settle();
        if (!game.ticks) renderer.resetVisuals(v);
      },
      restart() {
        if (!game.over) {
          game.withdraw('recovery');
          settle();
        } else {
          game.restart();
          challenge.restart();
          idle = true;
        }
      },
    },
  );
  session.input.resetForCircuit();
  draw(false);
}
