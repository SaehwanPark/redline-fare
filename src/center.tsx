import type { SchoolActions } from './driving-school';
import type { SaveIssue } from './shared/phase2-types';
import { render } from 'preact';
import { HeadlessSimulation } from './core/simulation';
import { SkillsTest, type CenterSubject } from './core/skills-test';
import { CENTER_SEED, sections, skillsLayout, type PracticeSurface } from './data/skills-course';
import { RendererController } from './renderer';
import { runCenter } from './center-session';
import { CenterHud } from './hud/CenterHud';
import type { DriverSettings } from './shared/driver-settings';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_ORDER,
  isDrivingMode,
  isVehicleId,
} from './shared/presets';
import type { ProgressionState } from './shared/progression';
import { applyUpgradeLoadout } from './shared/upgrades';
import type { TuningPanel } from './debug/tuning-panel';

export async function openCenter(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  save: ProgressionState,
  practice: boolean,
  actions: SchoolActions,
) {
  const params = new URLSearchParams(location.search);
  const vehicles = import.meta.env.DEV ? VEHICLE_PRESET_ORDER : save.ownedVehicleIds;
  const vehicle = params.get('vehicle');
  const id = !practice
    ? 'ff_compact'
    : isVehicleId(vehicle) && vehicles.includes(vehicle)
      ? vehicle
      : save.activeVehicleId;
  const mode = params.get('mode');
  const subject: CenterSubject = practice
    ? (([...sections, 'all', 'free'] as const).find((x) => x === params.get('subject')) ?? 'free')
    : 'all';
  const surface: PracticeSurface = practice
    ? ((['course', 'asphalt', 'cobblestone', 'trolley_rail'] as const).find(
        (x) => x === params.get('surface'),
      ) ?? 'course')
    : 'course';
  const layout = skillsLayout(surface);
  const sim = await HeadlessSimulation.create({
    layout,
    seed: CENTER_SEED,
    presetId: id,
    drivingMode: practice && isDrivingMode(mode) ? mode : 'Comfort',
  });
  if (practice) {
    const spec = applyUpgradeLoadout(VEHICLE_PRESETS[id], save.upgradesByVehicle[id]);
    sim.loadPreset(spec.preset, true);
    sim.setWetRailGripMult(spec.comfort.wetRailGripMult);
  }
  const test = new SkillsTest(sim, subject);
  const renderer = await RendererController.create(canvas, layout, sim.getPreset());
  let intro = !params.has('skip');
  let tuning: TuningPanel | undefined;
  let pending = false;
  function change(name: string, value: string) {
    pending = true;
    params.set(name, value);
  }
  function apply(action: () => void) {
    if (!pending) {
      action();
      return;
    }
    params.set('skip', '1');
    actions.go('practice', params);
  }
  function start() {
    if (intro) renderer.beginLaunch(sim.getSnapshot());
    intro = false;
    session.input.clearKeys();
    session.input.requestPointerLockIfNeeded();
  }
  const begin = () => apply(start);
  let issue: SaveIssue = null;
  let recorded = false;
  function draw(paused: boolean) {
    if (!practice && test.passed && !recorded) {
      recorded = true;
      issue = actions.complete('skills');
    }
    render(
      <CenterHud
        actions={actions}
        issue={issue}
        {...{ practice, vehicles, surface, settings, intro, paused, test, change, begin }}
        v={sim.getSnapshot()}
        mousePosition={session.input.mousePosition}
        retry={() => apply(session.restart)}
        toggle={() => apply(session.toggle)}
      />,
      hud,
    );
  }
  const session = runCenter(settings, {
    sim,
    renderer,
    draw,
    step: (raw) => test.step(raw),
    blocked: () => intro || !!test.fault || test.done,
    restart: () => {
      intro = false;
      test.restart();
    },
    menu: (e) => {
      if (pending && ['KeyP', 'KeyR', 'Enter', 'Escape'].includes(e.code)) {
        apply(start);
        return true;
      }
      if (intro && e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        begin();
        return true;
      }
      return false;
    },
    controls: {
      onToggleTuningPanel: () => tuning?.toggle(),
      onDrivingModeKey: (i) => {
        if (practice) sim.setDrivingMode(DRIVING_MODE_ORDER[i]!);
      },
    },
  });
  draw(false);
  if (import.meta.env.DEV && practice) {
    const { TuningPanel } = await import('./debug/tuning-panel');
    tuning = new TuningPanel({
      getPreset: () => sim.getPreset(),
      getDrivingMode: () => sim.getDrivingMode(),
      onSelectMode: (m) => sim.setDrivingMode(m),
      onApplyPreset: (p) => {
        sim.loadPreset(p, false);
        session.input.setSteeringAssist(sim.getPreset().assist);
        renderer.applyPresetVisuals(p);
      },
      onSelectPresetId: (next) => {
        change('vehicle', next);
        apply(start);
      },
      onExportReplay: () => JSON.stringify(sim.captureReplay()),
    });
  }
  return {
    toggle: session.toggle,
    dispose() {
      tuning?.dispose();
      session.dispose();
    },
  };
}
