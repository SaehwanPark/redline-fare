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
import { VEHICLE_PRESETS } from './shared/presets';
import { applyUpgradeLoadout } from './shared/upgrades';
import type { DriverSettings } from './shared/driver-settings';
import { recordKey, type Setup } from './shared/circuit/setup';
import { PracticeTimer, sections } from './shared/circuit/practice';
import { LapClock } from './shared/circuit/timing';
import { parseTrack, circuitLayout, type Track } from './shared/circuit/track';
import index from './data/generated/circuit-index.json';

export function visitCircuit(canvas: HTMLElement, hud: HTMLElement, settings: DriverSettings) {
  return new Promise<void>((resolve) => {
    let setup = readSetup(),
      loading = false,
      failed = false;
    let onPad: (pressed: number) => void = setupPad;
    const unwatch = watchPad((pressed) => {
      if (!loading) onPad(pressed);
    });
    function setupPad(pressed: number) {
      const root = hud.querySelector('.ct-menu');
      if (!root) return;
      if (pressed & (1 << 9)) void go();
      else moveInMenu(root, pressed, back, go);
    }
    function change(s: Setup) {
      setup = s;
      failed = false;
      menu();
    }
    function back() {
      if (loading) return;
      window.removeEventListener('keydown', key);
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
      else if (e.code === 'KeyN') change({ ...setup, guide: !setup.guide });
      else if (setup.attack && e.code === 'KeyG') change({ ...setup, ghost: !setup.ghost });
      else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) void go();
    }
    function menu() {
      onPad = setupPad;
      window.addEventListener('keydown', key);
      const map = index[setup.id];
      const best = readLap(recordKey(setup, map.version, settings), map.length);
      render(
        <CircuitMenu
          language={settings.language}
          setup={setup}
          best={best?.time ?? Infinity}
          loading={loading}
          failed={failed}
          change={change}
          back={back}
          go={go}
        />,
        hud,
      );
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
        if (track.length !== index[setup.id].length) throw new Error('Unexpected layout');
        onPad = await drive(canvas, hud, settings, setup, track, menu, () => {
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
  menu: () => void,
  attack: () => void,
) {
  const section =
    setup.practice === null ? null : sections(setup.id, index[setup.id])[setup.practice]!;
  let practice = section ? new PracticeTimer(track, section) : null;
  let previous: PracticeTimer | null = null;
  const start = practice?.start ?? track.points.length - 36;
  const layout = circuitLayout(track, start);
  const sim = await HeadlessSimulation.create({
    layout,
    presetId: setup.car,
    drivingMode: setup.mode,
    seed: 71,
  });
  sim.loadPreset(applyUpgradeLoadout(VEHICLE_PRESETS[setup.car], setup.parts).preset, true);
  if (practice) sim.reset();
  let renderer: RendererController;
  try {
    renderer = await RendererController.create(canvas, layout, sim.getPreset());
  } catch (error) {
    sim.dispose();
    throw error;
  }
  if (section) renderer.markPractice(section);
  renderer.circuitTime = setup.time;
  renderer.hoodView = setup.hood;
  function toggleView() {
    renderer.hoodView = setup.hood = !setup.hood;
    if (!writeSetup(setup)) unsaved = true;
  }
  const guide = new CornerGuide(track, setup.guide);
  renderer.guide = guide;
  function toggleGuide() {
    guide.enabled = setup.guide = !setup.guide;
    if (!writeSetup(setup)) unsaved = true;
  }
  const key = recordKey(setup, track.version, settings);
  let idle = true,
    unsaved = !writeSetup(setup),
    reset = false;
  function fresh() {
    const c = new LapClock(track, start, (lap) => {
      if (setup.attack && !writeLap(key, track.length, lap)) unsaved = true;
    });
    if (setup.attack) c.best = readLap(key, track.length);
    return c;
  }
  let clock = fresh();
  const replay = setup.attack ? new CircuitReplay(key, setup.ghost, clock.best?.time) : null;
  if (replay) renderer.followGhost(replay);
  function toggleGhost() {
    if (!replay) return;
    setup.ghost = replay.enabled = !replay.enabled;
    if (!writeSetup(setup)) unsaved = true;
  }
  const v = sim.getSnapshot();
  function leave() {
    session.dispose();
    menu();
  }
  function restart() {
    reset = true;
    session.restart();
  }
  function draw(paused: boolean) {
    guide.update(clock.loc, v.speedMs);
    const gamepad = !!connectedPad();
    const blocked = gamepad && !paused && !practice?.done && !session.startForController();
    render(
      <CircuitHud
        setup={setup}
        practice={practice}
        previous={previous}
        guide={guide}
        ghostReady={replay?.available ?? false}
        ghostUnsaved={replay?.unsaved ?? false}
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
        unsaved={unsaved}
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
  const session = runCenter(settings, {
    renderer,
    sim,
    draw,
    blocked: () => practice?.done ?? false,
    controls: { onToggleNav3d: toggleGuide },
    menu(e) {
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
      sim.step(raw);
      if (practice) {
        clock.tick(v);
        practice.advance(v.tick, clock.loc.s, v.speedKmh, clock.fault);
      } else if (setup.attack) {
        clock.tick(v);
        replay!.tick(v, clock);
      } else clock.loc.update(v.position);
    },
    restart() {
      idle = true;
      replay?.reset();
      if (reset || practice) {
        if (practice) {
          if (practice.done && !practice.fault) previous = practice;
          practice = new PracticeTimer(track, practice.section);
        }
        reset = false;
        sim.reset();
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
    if (pressed & (1 << 8)) return leave();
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
