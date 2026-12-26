import { CleanStatus } from './hud/CleanStatus';
import { DriveTrophy } from './drive-trophy';
import { carId, carName } from './shared/fleet';
import { alongside } from './shared/circuit/race';
import { courseMap } from './course-map-store';
import { RouteMap } from './hud/RouteMap';
import { guideProfile } from './data/guide-profile';
import type { EventSession } from './competition-session';
import { Race } from './core/competition/race';
import { raceGrid } from './core/competition/grid';
import { racePanels } from './hud/RaceHud';
import { Battle, battleGrid } from './core/competition/battle';
import { battleRoutes } from './shared/circuit/battle';
import type { Contest } from './shared/circuit/contest';
import { battlePanels } from './hud/BattleHud';
import { CircuitField, stationBefore } from './core/competition/field';
import { connectedPad, moveInMenu } from './input/gamepad-menu';
import { CornerGuide } from './shared/circuit/guide';
import { CircuitReplay } from './circuit-replay';
import { render } from 'preact';
import { runCenter } from './center-session';
import { HeadlessSimulation } from './core';
import { RendererController } from './renderer';
import { CompetitionMusic, type MusicLevel } from './hud/CompetitionMusic';
import { CircuitHud } from './hud/CircuitHud';
import { readLap, writeLap, writeSetup, writeEntry } from './circuit-store';
import { loadBoundBest } from './ghost-store';
import { STOCK_ASSISTS, type DriverSettings } from './shared/driver-settings';
import { ghostChoice, nextGhost } from './shared/circuit/challenge';
import { referenceFor } from './data/circuit-references';
import { circuitPreset, circuitStart, recordKey, type Setup } from './shared/circuit/setup';
import { PracticeTimer, sections } from './shared/circuit/practice';
import { CleanRun } from './shared/circuit/clean-run';
import { LapClock } from './shared/circuit/timing';
import { circuitLayout, type Track } from './shared/circuit/track';
import index from './data/generated/circuit-index.json';

export async function drive(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  setup: Setup,
  music: MusicLevel,
  track: Track,
  contest: Contest | null,
  event: EventSession | null,
  menu: () => void,
  attack: () => void,
) {
  const solo = setup;
  if (event) setup = event.setup;
  else if (contest) setup = { ...solo, practice: null, attack: false, live: false };
  function remember() {
    if (event) return true;
    solo.hood = setup.hood;
    solo.guide = setup.guide;
    if (contest) return writeEntry(solo, contest);
    return writeSetup(solo);
  }
  const route =
    contest?.kind === 'battle' ? battleRoutes(setup.id, index[setup.id])[contest.route]! : null;
  const section =
    setup.practice === null ? null : sections(setup.id, index[setup.id])[setup.practice]!;
  let practice = section ? new PracticeTimer(track, section) : null;
  let previous: PracticeTimer | null = null;
  const live = setup.live && !setup.attack && !practice;
  const grid = contest?.kind === 'race' ? raceGrid(track, setup, contest) : null;
  const spec = grid?.[0]?.preset ?? circuitPreset(setup);
  const fixed = setup.group !== 'road';
  const seed =
    contest?.kind === 'race'
      ? contest.seed
      : contest?.opponent?.kind === 'random'
        ? contest.opponent.seed
        : 71;
  const start = grid
    ? grid[0]!.start
    : route
      ? battleGrid(track, route)
      : live
        ? stationBefore(track, 125)
        : (practice?.start ?? circuitStart(setup, track));
  const key = recordKey(setup, track.version, settings);
  const prior = fixed && setup.attack ? await loadBoundBest(key, track.length) : null;
  const layout = circuitLayout(track, start);
  const sim = await HeadlessSimulation.create({
    layout,
    presetId: spec.id,
    drivingMode: grid?.[0]?.mode ?? (fixed ? 'Sport' : setup.mode),
    seed,
  });
  sim.loadPreset(spec, true);
  if (practice) sim.reset();
  const game =
    contest?.kind === 'race' && grid
      ? new Race(sim, track, grid, contest.laps, seed)
      : contest?.kind === 'battle' && route
        ? new Battle(sim, track, route, spec, sim.getDrivingMode(), contest, seed)
        : null;
  const field =
    game?.field ??
    (live
      ? new CircuitField(
          sim,
          track,
          [start, stationBefore(track, 110)].map((index) => ({
            preset: spec,
            mode: sim.getDrivingMode(),
            start: index,
          })),
          71,
        )
      : null);
  const names = game?.field.entries.map((e) => carName(carId(e.preset))) ?? [];
  let renderer: RendererController;
  try {
    renderer = await RendererController.create(canvas, layout, sim.getPreset());
  } catch (error) {
    sim.dispose();
    throw error;
  }
  if (field) {
    try {
      await renderer.showField(field.cars);
    } catch (error) {
      renderer.dispose();
      sim.dispose();
      throw error;
    }
  }
  if (section) renderer.markPractice(section);
  if (route && route.name !== 'Full') renderer.markPractice(route);
  renderer.circuitTime = setup.time;
  renderer.hoodView = setup.hood;
  function toggleView() {
    renderer.hoodView = setup.hood = !setup.hood;
    if (!remember()) unsaved = true;
  }
  const controls = fixed || event ? { ...settings, assists: STOCK_ASSISTS } : settings;
  const profile = guideProfile(sim.getPreset(), sim.getDrivingMode(), controls.assists);
  const guide = new CornerGuide(
    track,
    setup.guide,
    profile,
    setup.guidePace,
    () =>
      !!practice?.done ||
      !!game?.results ||
      (game instanceof Battle && (!game.judge.racing || game.progress[0]!.finish >= 0)),
  );
  renderer.guide = guide;
  function toggleGuide() {
    guide.enabled = setup.guide = !setup.guide;
    if (!remember()) unsaved = true;
  }
  let idle = true,
    unsaved = !remember(),
    lapFailed = false,
    reset = false;
  const soloRun = game || practice ? undefined : new CleanRun();
  function fresh() {
    const c = new LapClock(
      track,
      start,
      (lap) => {
        if (setup.attack) lapFailed = !writeLap(key, track.length, lap);
      },
      soloRun,
    );
    if (setup.attack) c.best = readLap(key, track.length);
    return c;
  }
  let clock = fresh();
  if (prior?.lap && (!clock.best || prior.lap.time < clock.best.time)) clock.best = prior.lap;
  const reference = referenceFor(setup, track.version);
  const replay = setup.attack
    ? new CircuitReplay(key, ghostChoice(setup), clock.best?.time, reference, prior?.ghost)
    : null;
  if (replay) renderer.followGhost(replay);
  function toggleGhost() {
    if (!replay) return;
    Object.assign(setup, nextGhost(setup));
    replay.select(ghostChoice(setup));
    if (!remember()) unsaved = true;
  }
  const v = sim.getSnapshot();
  let watch = settings.waitForFinish;
  let displayedFinish = false,
    pausedNow = false;
  function leave() {
    (game?.clean ?? soloRun)?.stop('retire');
    replay?.cancel();
    session.dispose();
    menu();
  }
  function restart() {
    if (event?.series && game?.results) return leave();
    reset = true;
    session.restart();
  }
  function retire() {
    if (!game) return;
    session.resume();
    game.withdraw('retire');
    draw(false);
  }
  function draw(paused: boolean) {
    pausedNow = paused;
    if (event && game?.results) event.resolve(game);
    guide.update(clock.loc, v.speedMs);
    const gamepad = !!connectedPad();
    const blocked =
      gamepad && !paused && !practice?.done && !game?.results && !session.startForController();
    const actions = {
      waitForFinish: watch,
      en: settings.language === 'en',
      paused,
      trophy: <CleanStatus challenge={challenge} en={settings.language === 'en'} report />,
      music:
        game && paused ? (
          <CompetitionMusic
            en={settings.language === 'en'}
            music={music}
            failed={session.musicFailed()}
            resume={session.toggle}
            change={(value) => {
              music.level = value;
              session.setMusicVolume(value / 100);
              draw(true);
            }}
          />
        ) : null,
      series: event?.series ? (event.book.results.crown ?? event.series) : null,
      temporary: event?.book.temporary ?? false,
      unlocked: event?.unlocked ?? false,
      pad: gamepad,
      resume: session.toggle,
      retry: restart,
      retire,
      leave,
    };
    const panels =
      game instanceof Battle
        ? battlePanels(game.judge, game.progress, game.route, actions, names[0]!, names[1]!)
        : game
          ? racePanels(
              game.board,
              game.countdown,
              game.ticks,
              names,
              actions,
              alongside(game.field.cars),
            )
          : undefined;
    render(
      <CircuitHud
        contest={panels}
        trophy={<CleanStatus challenge={challenge} en={settings.language === 'en'} />}
        setup={setup}
        practice={practice}
        previous={previous}
        guide={guide}
        guideTop={renderer.adviceHeight()}
        routeMap={
          courseMap.enabled &&
          !paused && (
            <RouteMap
              en={settings.language === 'en'}
              hood={renderer.hoodView && !renderer.spectator}
              loc={field?.cars[0]?.loc ?? clock.loc}
              car={v}
              section={route ?? section}
              field={field?.cars}
              ghost={replay}
            />
          )
        }
        referenceTime={reference?.time}
        ghostReady={replay?.available ?? false}
        ghostUnsaved={replay?.unsaved ?? false}
        ghostFailed={replay?.failed ?? false}
        retryGhost={() => replay?.select('ai')}
        toggleGhost={toggleGhost}
        toggleView={toggleView}
        toggleGuide={toggleGuide}
        toggleMute={session.toggleMute}
        enableAudio={blocked ? session.enableAudio : undefined}
        muted={session.isMuted()}
        attackNow={() => {
          session.dispose();
          attack();
        }}
        settings={settings}
        paused={paused}
        idle={idle}
        gamepad={gamepad}
        unsaved={unsaved || !!event?.book.temporary || (lapFailed && !fixed)}
        backup={fixed && lapFailed ? replay?.backedUp : undefined}
        clock={clock}
        v={renderer.spectator ?? v}
        mouse={session.input.mousePosition}
        toggle={session.toggle}
        recover={session.restart}
        restart={restart}
        leave={leave}
      />,
      hud,
    );
  }
  const challenge = new DriveTrophy(game?.clean ?? soloRun, { route: setup.id, car: carId(spec) });
  const session = runCenter(controls, {
    challenge,
    renderer,
    sim,
    competitors: field?.sound,
    competitionVolume: game ? music.level / 100 : undefined,
    draw,
    blocked: () =>
      game instanceof Race ? !game.board.pending : (game?.over ?? practice?.done ?? false),
    canPause: () => !(game instanceof Race && game.settling),
    settle() {
      if (game instanceof Race) {
        if (!game.settling) {
          renderer.watchFinisher(0, v);
          return false;
        }
        const watching = watch && !game.progress[0]!.fault;
        const slot = watching ? game.board.nextFinisher : 0;
        renderer.watchFinisher(slot, v);
        // Present the player's place before simulating even a very short gap.
        const first = !displayedFinish;
        displayedFinish = true;
        const before = game.board.pending;
        if (!first && !watching) {
          const deadline = performance.now() + 6;
          for (let i = 0; i < 16; i++) {
            if (!game.settle(4) || performance.now() >= deadline) break;
          }
        }
        const car = game.field.cars[slot]!;
        clock.loc.update(car.state.position, car.loc.index);
        return first || before !== game.board.pending;
      }
      if (!(game instanceof Battle)) return false;
      if (settings.waitForFinish) {
        renderer.watchFinisher(game.waiting ? 1 : 0, v);
        if (game.waiting) {
          const rival = game.field.cars[1]!;
          clock.loc.update(rival.state.position, rival.loc.index);
        }
        return false;
      }
      const advanced = game.settle(24);
      if (advanced) clock.loc.update(v.position, game.field.cars[0]!.loc.index);
      return advanced || !game.judge.racing;
    },
    controls: { onToggleNav3d: toggleGuide },
    menu(e) {
      if (courseMap.shortcut(e)) {
        if (!e.repeat) draw(pausedNow);
        return true;
      }
      if (game instanceof Race && game.settling) {
        if (
          watch &&
          !game.progress[0]!.fault &&
          !e.repeat &&
          (e.code === 'Enter' || e.code === 'Escape')
        ) {
          watch = false;
          displayedFinish = false;
        } else if (e.code === 'Escape' && !event && !e.repeat) leave();
        else if (e.code === 'KeyR' && !event && !e.repeat) restart();
        else if (
          e.target instanceof HTMLButtonElement &&
          (e.code === 'Enter' || e.code === 'Space')
        )
          return false;
        return true;
      }
      if (game?.results && !e.repeat) {
        if (e.code === 'Escape') leave();
        else if (
          e.code === 'KeyR' ||
          (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement))
        )
          restart();
        else return false;
        return true;
      }
      if (e.code === 'KeyV' && !e.repeat && !practice?.done) {
        toggleView();
        return true;
      }
      if (replay && e.code === 'KeyG' && !e.repeat) {
        toggleGhost();
        return true;
      }
      if (!practice?.done || e.repeat) return false;
      if (e.code === 'Escape') leave();
      else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) session.restart();
      else return false;
      return true;
    },
    step(raw) {
      if (game instanceof Race && game.settling) {
        if (watch && !game.progress[0]!.fault) game.settle(1);
        return;
      }
      if (idle && !raw.throttle && !raw.brake) return;
      idle = false;
      if (game) {
        game.step(raw);
        if (game instanceof Battle && game.ticks === 0) renderer.resetVisuals(v);
        clock.loc.update(v.position, game.field.cars[0]!.loc.index);
        return;
      }
      if (field) field.step(raw);
      else sim.step(raw);
      clock.tick(v);
      if (practice) practice.advance(v.tick, clock.loc.s, v.speedKmh, clock.fault);
      else if (setup.attack) replay!.tick(v, clock);
    },
    restart() {
      if (game) {
        if (game.results || reset) {
          if (event?.series && game.results) return;
          event?.rematch();
          game.restart();
          challenge.restart();
          watch = settings.waitForFinish;
          displayedFinish = false;
          renderer.watchFinisher(0, v);
          reset = false;
          idle = true;
          clock.loc.update(v.position, game.field.cars[0]!.loc.index);
        } else game.withdraw('recovery');
        return;
      }
      idle = true;
      replay?.reset();
      if (reset || practice || field) {
        if (reset) challenge.restart();
        soloRun?.stop(reset ? 'reset' : 'recovery');
        if (practice) {
          if (practice.done && !practice.fault) previous = practice;
          practice = new PracticeTimer(track, practice.section);
        }
        reset = false;
        if (field) field.reset();
        else sim.reset();
        const best = clock.best;
        clock = fresh();
        if (best && (!clock.best || best.time < clock.best.time)) clock.best = best;
      } else {
        let index = 0;
        for (const i of track.recovery) {
          if (i > clock.loc.index) break;
          index = i;
        }
        sim.recoverCircuit(index);
        clock.recover(index);
      }
    },
  });
  session.input.resetForCircuit();
  draw(false);
  return (pressed: number) => {
    if (game instanceof Race && game.settling) {
      if (watch && !game.progress[0]!.fault && pressed & 3) {
        watch = false;
        displayedFinish = false;
      } else if (pressed & 2) leave();
      else if (pressed & 8 && !event) restart();
      return;
    }
    if (pressed & (1 << 8)) return game && !game.results ? retire() : leave();
    if (game?.results) {
      if (pressed & 8) return restart();
      const result = hud.querySelector('.ct-stop');
      if (result) moveInMenu(result, pressed, leave, restart);
      return;
    }
    if (pressed & 8) return session.restart();
    if (pressed & (1 << 9)) return session.toggle();
    const dialog = hud.querySelector('.ct-stop');
    if (dialog) {
      const primary = () => dialog.querySelector<HTMLButtonElement>('.ct-go')?.click();
      moveInMenu(dialog, pressed, practice?.done ? leave : primary, primary);
    } else if (pressed & 4) toggleGhost();
    else if (pressed & (1 << 5)) toggleGuide();
    else if (pressed & (1 << 4)) toggleView();
    else if (pressed & (1 << 11)) session.toggleMute();
  };
}
