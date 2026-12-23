import { Race } from './core/competition/race';
import { raceGrid } from './core/competition/grid';
import { racePanels } from './hud/RaceHud';
import { Battle, battleGrid } from './core/competition/battle';
import { battleRoutes } from './shared/circuit/battle';
import { battleChoice, raceChoice, type Contest } from './shared/circuit/contest';
import { battlePanels } from './hud/BattleHud';
import { CircuitField, stationBefore } from './core/competition/field';
import { connectedPad, moveInMenu, watchPad } from './input/gamepad-menu';
import { CornerGuide } from './shared/circuit/guide';
import { CircuitReplay } from './circuit-replay';
import { render } from 'preact';
import { runCenter } from './center-session';
import { HeadlessSimulation } from './core';
import { RendererController } from './renderer';
import { CircuitMenu } from './hud/CircuitMenu';
import { CircuitHud } from './hud/CircuitHud';
import { readLap, readSetup, writeLap, writeSetup } from './circuit-store';
import { loadLegendBest } from './ghost-store';
import { STOCK_ASSISTS, type DriverSettings } from './shared/driver-settings';
import { ghostChoice, nextGhost } from './shared/circuit/challenge';
import { referenceFor } from './data/circuit-references';
import { circuitPreset, circuitStart, recordKey, type Setup } from './shared/circuit/setup';
import { PracticeTimer, sections } from './shared/circuit/practice';
import { LapClock } from './shared/circuit/timing';
import { parseTrack, circuitLayout, type Track } from './shared/circuit/track';
import index from './data/generated/circuit-index.json';

export function visitCircuit(canvas: HTMLElement, hud: HTMLElement, settings: DriverSettings) {
  return new Promise<void>((resolve) => {
    let setup = readSetup(),
      loading = false,
      failed = false;
    let contest: Contest | null = null;
    let menuId = 0;
    function selectContest(next: Contest | null) {
      contest = next;
      failed = false;
      menu();
    }
    let onPad: (pressed: number) => void = setupPad;
    const unwatch = watchPad((pressed) => {
      if (!loading) onPad(pressed);
    });
    function setupPad(pressed: number) {
      const root = hud.querySelector('.ct-menu');
      if (!root) return;
      if (pressed & (1 << 9)) void go();
      else if (!contest && setup.attack && pressed & 4) change(nextGhost(setup));
      else moveInMenu(root, pressed, back, go);
    }
    function change(s: Setup) {
      if (s.id !== setup.id && contest?.kind === 'race')
        contest = { ...contest, laps: raceChoice(s.id).laps };
      setup = s;
      failed = false;
      menu();
    }
    function back() {
      if (loading) return;
      window.removeEventListener('keydown', key);
      menuId++;
      unwatch();
      render(null, hud);
      resolve();
    }
    function key(e: KeyboardEvent) {
      if (
        loading ||
        e.repeat ||
        e.defaultPrevented ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.code === 'Escape') back();
      else if (e.target instanceof HTMLSelectElement) return;
      else if (e.code === 'KeyB') selectContest(battleChoice);
      else if (e.code === 'KeyN') change({ ...setup, guide: !setup.guide });
      else if (!contest && setup.attack && e.code === 'KeyG') change(nextGhost(setup));
      else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) void go();
    }
    function menu() {
      onPad = setupPad;
      window.addEventListener('keydown', key);
      const map = index[setup.id];
      const token = ++menuId;
      const k = recordKey(setup, map.version, settings);
      const best = contest ? null : readLap(k, map.length);
      const show = (seconds: number) =>
        render(
          <CircuitMenu
            contest={contest}
            selectContest={selectContest}
            language={settings.language}
            setup={setup}
            best={seconds}
            loading={loading}
            failed={failed}
            change={change}
            back={back}
            go={go}
          />,
          hud,
        );
      show(best?.time ?? Infinity);
      if (!loading && !contest && setup.group === 'legends' && setup.attack)
        void loadLegendBest(k, map.length).then(({ lap }) => {
          if (menuId === token && lap && lap.time !== (best?.time ?? Infinity)) show(lap.time);
        });
    }
    async function go() {
      if (loading) return;
      loading = true;
      failed = false;
      menu();
      try {
        const response = await fetch('./circuits/' + setup.id + '.json', {
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error('Track unavailable');
        const track = parseTrack(await response.json(), setup.id);
        if (track.version !== index[setup.id].version || track.length !== index[setup.id].length)
          throw new Error('Unexpected layout');
        onPad = await drive(canvas, hud, settings, setup, track, contest, menu, () => {
          setup = { ...setup, practice: null, attack: true };
          void go();
        });
        window.removeEventListener('keydown', key);
      } catch {
        failed = true;
        loading = false;
        menu();
      }
      loading = false;
    }
    menu();
  });
}

async function drive(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  setup: Setup,
  track: Track,
  contest: Contest | null,
  menu: () => void,
  attack: () => void,
) {
  const solo = setup;
  if (contest) setup = { ...solo, practice: null, attack: false, live: false };
  function remember() {
    solo.hood = setup.hood;
    solo.guide = setup.guide;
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
  const fixed = setup.group === 'legends';
  const seed = contest?.kind === 'race' ? contest.seed : 71;
  const start = grid
    ? grid[0]!.start
    : route
      ? battleGrid(track, route)
      : live
        ? stationBefore(track, 125)
        : (practice?.start ?? circuitStart(setup, track));
  const key = recordKey(setup, track.version, settings);
  const prior = fixed && setup.attack ? await loadLegendBest(key, track.length) : null;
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
        ? new Battle(sim, track, route, spec, sim.getDrivingMode(), contest, 71)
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
  const names = grid?.map((e) => e.preset.name.split(' · ')[0]!) ?? [];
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
  const guide = new CornerGuide(track, setup.guide);
  renderer.guide = guide;
  function toggleGuide() {
    guide.enabled = setup.guide = !setup.guide;
    if (!remember()) unsaved = true;
  }
  let idle = true,
    unsaved = !remember(),
    lapFailed = false,
    reset = false;
  function fresh() {
    const c = new LapClock(track, start, (lap) => {
      if (setup.attack) lapFailed = !writeLap(key, track.length, lap);
    });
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
  function leave() {
    replay?.cancel();
    session.dispose();
    menu();
  }
  function restart() {
    reset = true;
    session.restart();
  }
  function retire() {
    if (!game) return;
    game.withdraw('retire');
    draw(false);
  }
  function draw(paused: boolean) {
    guide.update(clock.loc, v.speedMs);
    const gamepad = !!connectedPad();
    const blocked =
      gamepad && !paused && !practice?.done && !game?.results && !session.startForController();
    const actions = {
      en: settings.language === 'en',
      paused,
      pad: gamepad,
      resume: session.toggle,
      retry: restart,
      retire,
      leave,
    };
    const panels =
      game instanceof Battle
        ? battlePanels(game.judge, game.progress, game.route, actions)
        : game
          ? racePanels(game.board, game.countdown, game.ticks, names, actions)
          : undefined;
    render(
      <CircuitHud
        contest={panels}
        setup={setup}
        practice={practice}
        previous={previous}
        guide={guide}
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
        unsaved={unsaved || (lapFailed && !fixed)}
        backup={fixed && lapFailed ? replay?.backedUp : undefined}
        clock={clock}
        v={v}
        mouse={session.input.mousePosition}
        toggle={session.toggle}
        recover={session.restart}
        restart={restart}
        leave={leave}
      />,
      hud,
    );
  }
  const session = runCenter(fixed ? { ...settings, assists: STOCK_ASSISTS } : settings, {
    renderer,
    sim,
    competitors: field?.sound,
    draw,
    blocked: () => game?.over ?? practice?.done ?? false,
    controls: { onToggleNav3d: toggleGuide },
    menu(e) {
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
      if (practice) {
        clock.tick(v);
        practice.advance(v.tick, clock.loc.s, v.speedKmh, clock.fault);
      } else if (setup.attack) {
        clock.tick(v);
        replay!.tick(v, clock);
      } else clock.loc.update(v.position);
    },
    restart() {
      if (game) {
        if (game.results || reset) {
          game.restart();
          reset = false;
          idle = true;
          clock.loc.update(v.position, game.field.cars[0]!.loc.index);
        } else game.withdraw('recovery');
        return;
      }
      idle = true;
      replay?.reset();
      if (reset || practice || field) {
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
