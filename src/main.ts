import { changeView, restoreView, lookBack } from './drive-camera';
import { dismissView } from './hud/view-notice';
import { viewStore } from './view-store';
import { runSchool, schoolPage, type SchoolPage } from './driving-school';
import { sessionSeed } from './session-seed';
import { trophies, trophyPrefix } from './trophy-store';
import { trophyNotice } from './hud/trophy-notice';
import { trophyMode, type Trophy, type TrophySelection } from './shared/trophies';
import { SettingsStore } from './settings-store';
import { CONTROL_SCHEMES, type DriverSettings } from './shared/driver-settings';
import { TitleTraffic } from './title-traffic';
import { ProceduralAudioEngine } from './audio';
import { CitySimulation, HeadlessSimulation } from './core';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from './data/mini-city';
import { PHILLY_CITY_PACK, PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from './data/philly-city';
import { WHITEBOX_TEST_TRACK } from './data/whitebox-track';
import type { TuningPanel } from './debug/tuning-panel';
import { HudController, setDocumentLanguage } from './hud';
import type { MinimapData } from './hud/Minimap';
import { InputAdapter } from './input/input-adapter';
import { ProgressionStore, SAVE_KEY } from './progression-store';
import { RendererController, type CityRenderInput } from './renderer';
import type { SceneId } from './shared/phase2-types';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESET_ORDER,
  VEHICLE_PRESETS,
  type DrivingMode,
  type DrivetrainType,
  type VehicleId,
} from './shared/presets';
import { getNextUnlockTarget, type ProgressionState } from './shared/progression';
import { yawFromQuat } from './shared/math';
import { SURFACES } from './shared/surfaces';
import { nextTimeOfDay, TIME_STAGE_META } from './shared/time-cycle';
import type { HudSnapshot, RawInputFrame } from './shared/types';
import type { UpgradeSlot } from './shared/upgrades';

async function bootstrap(): Promise<void> {
  const canvasRoot = document.getElementById('canvas-root');
  const hudRoot = document.getElementById('hud-root');
  if (!canvasRoot || !hudRoot) {
    throw new Error('Missing #canvas-root or #hud-root elements');
  }

  const params = new URLSearchParams(window.location.search);
  const seed = sessionSeed(params.get('seed'));
  const trackParam = params.get('track');
  let activeScene: SceneId =
    trackParam === 'whitebox' ? 'whitebox' : trackParam === 'mini_city' ? 'mini_city' : 'philly';
  const settings = new SettingsStore(() => window.localStorage);
  setDocumentLanguage(settings.current.language);
  const showTrophyFailure = trophyNotice(
    () => settings.current.language,
    () => trophies.retry(),
  );
  trophies.subscribe(() => showTrophyFailure(trophies.unsaved));
  let lastRerouteFlashTick = -99999;
  const store = new ProgressionStore(() => window.localStorage);
  let savedProgression = store.load();
  const licensed = () => savedProgression.license === 'issued';
  const school = (page: SchoolPage, pausedShift = false, skip = false) =>
    runSchool(
      canvasRoot,
      hudRoot,
      settings.current,
      () => savedProgression,
      (exam) => {
        savedProgression = store.completeExam(savedProgression, exam);
        return store.saveIssue;
      },
      page,
      pausedShift,
      skip,
    );
  const direct = schoolPage(params.get('center'));
  // Keep the development comparison track independent of Philadelphia saves.
  if (direct || (!import.meta.env.DEV && !licensed())) activeScene = 'philly';
  const issuedHere = direct && (await school(direct)) === 'shift';

  const audio = new ProceduralAudioEngine();
  audio.setMuted(settings.current.muted);
  audio.setMix(settings.current.mix);
  let citySim: CitySimulation | null = null;
  let whiteboxSim: HeadlessSimulation | null = null;
  let renderer: RendererController | null = null;
  let tuningPanel: TuningPanel | null = null;
  let conePositions = new Float32Array(0);
  let coneRotations = new Float32Array(0);
  let coneCount = 0;

  const getSim = (): HeadlessSimulation => {
    const s = citySim ? citySim.sim : whiteboxSim;
    if (!s) throw new Error('Simulation not initialized');
    return s;
  };

  let input: InputAdapter | null = null;

  const syncMouseParams = () => {
    const assist = getSim().getPreset().assist;
    input?.setSteeringAssist(assist);
  };
  let switching = false;
  const attachScene = async (sceneId: SceneId): Promise<RendererController> => {
    renderer?.dispose();
    renderer = null;
    citySim?.dispose();
    whiteboxSim?.dispose();
    citySim = null;
    whiteboxSim = null;
    activeScene = sceneId;
    lastRerouteFlashTick = -99999;

    if (sceneId === 'philly') {
      citySim = await CitySimulation.create({
        layout: PHILLY_WORLD_LAYOUT,
        roadGraph: PHILLY_GRAPH,
        cityPack: PHILLY_CITY_PACK,
        seed,
        presetId: savedProgression.activeVehicleId,
        drivingMode: 'Comfort',
        timeOfDay: 'midday',
        autoCycleTime: true,
        autoTroubles: true,
        startingProgression: savedProgression,
      });
      citySim.sim.eventBus.subscribe((event) => {
        audio.handleSimEvent(event);
        if (event.type === 'nav_reroute' && event.reason !== 'target_changed') {
          lastRerouteFlashTick = event.tick;
        } else if (event.type === 'settlement' && citySim) {
          savedProgression = citySim.getProgression();
          store.save(savedProgression);
        }
      });
      if (licensed()) citySim.spawnCall({ tier: 'standard_vip', autoAccept: false });
      renderer = await RendererController.create(
        canvasRoot,
        PHILLY_WORLD_LAYOUT,
        citySim.sim.getPreset(),
        PHILLY_GRAPH,
      );
      coneCount = citySim.getConeCount();
    } else if (sceneId === 'mini_city') {
      citySim = await CitySimulation.create({
        layout: MINI_CITY_WORLD_LAYOUT,
        roadGraph: MINI_CITY_GRAPH,
        seed: 20261219,
        presetId: 'fr_coupe',
        drivingMode: 'Comfort',
        timeOfDay: 'midday',
        autoCycleTime: false,
        autoTroubles: false,
        freeVehicleMode: true,
      });
      citySim.sim.eventBus.subscribe((event) => {
        audio.handleSimEvent(event);
        if (event.type === 'nav_reroute' && event.reason !== 'target_changed') {
          lastRerouteFlashTick = event.tick;
        }
      });
      if (licensed()) citySim.spawnCall({ tier: 'standard_vip', autoAccept: false });
      renderer = await RendererController.create(
        canvasRoot,
        MINI_CITY_WORLD_LAYOUT,
        citySim.sim.getPreset(),
        MINI_CITY_GRAPH,
      );
      coneCount = citySim.getConeCount();
    } else {
      whiteboxSim = await HeadlessSimulation.create({
        layout: WHITEBOX_TEST_TRACK,
        seed: 20261219,
        presetId: 'fr_coupe',
        drivingMode: 'Comfort',
      });
      whiteboxSim.eventBus.subscribe((event) => {
        audio.handleSimEvent(event);
      });
      renderer = await RendererController.create(
        canvasRoot,
        WHITEBOX_TEST_TRACK,
        whiteboxSim.getPreset(),
      );
      coneCount = whiteboxSim.getConeCount();
    }

    conePositions = new Float32Array(coneCount * 3);
    coneRotations = new Float32Array(coneCount * 4);
    getSim().syncConePoses(conePositions, coneRotations);
    renderer.resetVisuals(getSim().getSnapshot());
    renderer.setGraphics(settings.current.graphics);
    input?.setElement(renderer.getDomElement());
    syncMouseParams();
    tuningPanel?.syncFromSource();
    return renderer;
  };

  const firstRenderer = await attachScene(activeScene);

  let title = activeScene === 'philly' && !issuedHere ? new TitleTraffic(PHILLY_GRAPH) : null;
  if (!title) {
    restoreView(firstRenderer, settings.current.language);
    firstRenderer.beginLaunch(getSim().getSnapshot());
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const calmTitle = () => reducedMotion.matches || !!viewStore.current.reduceMotion;
  const startShift = () => {
    if (!title || switching || panel) return;
    if (!licensed()) {
      void visitSchool(savedProgression.license === 'learner' ? 'skills' : 'road', true);
      return;
    }
    title = null;
    if (renderer) restoreView(renderer, settings.current.language);
    cityInput = undefined;
    input?.clearKeys();
    audio.unlock();
    input?.requestPointerLockIfNeeded();
    renderer?.resetVisuals(getSim().getSnapshot());
    renderer?.beginLaunch(getSim().getSnapshot());
    dirty = true;
    resumeFrames();
    refreshHud(true);
  };

  const rawInput: RawInputFrame = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: true,
    gearShiftRequest: 0,
  };

  let panel: HudSnapshot['panel'] = null;
  let returnToPause = false;
  let pointerLockLost = false;
  let lastTimestamp = performance.now();
  let lastPhysicsMs = 0;
  let alpha = 1;
  let framePending = false;
  let dirty = true;
  let firstFrame = true;

  function scheduleFrame() {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(frame);
  }

  // A static view only needs a new GPU submission when the scene or canvas changes.
  function redraw() {
    dirty = true;
    scheduleFrame();
  }

  function resumeFrames() {
    lastTimestamp = performance.now();
    scheduleFrame();
  }

  const hudSnapshot: HudSnapshot = {
    license: savedProgression.license,
    onTitle: !!title,
    titleEntry: 'city',
    trophySelection: null,
    collection: trophies.read(),
    mousePosition: 0,
    frontWheelRad: 0,
    speedKmh: 0,
    gear: 1,
    engineRpm: getSim().getPreset().drivetrain.idleRpm,
    maxRpm: getSim().getPreset().drivetrain.maxRpm,
    drivetrain: getSim().getPreset().drivetrain.type,
    drivingMode: getSim().getDrivingMode(),
    presetId: getSim().getPreset().id,
    presetName: getSim().getPreset().name,
    surface: 'asphalt',
    surfaceLabel: SURFACES.asphalt.label,
    surfaceGrip: SURFACES.asphalt.gripMultiplier,
    longG: 0,
    latG: 0,
    slipAngleDeg: 0,
    tireCue: 'quiet',
    maxGripUtilization: 0,
    absActive: false,
    tcsActive: false,
    handbrakeActive: false,
    backup: null,
    unreadableSave: store.unreadable,
    view: viewStore.current,
    settings: settings.current,
    settingsTemporary: settings.temporary,
    panel,
    pointerLockLost: false,
    collisions: 0,
    destructiblesHit: 0,
    perf: {
      fps: 60,
      frameMs: 16.6,
      physicsMs: 0,
      drawCalls: 0,
      triangles: 0,
      drsScale: 1,
      backendName: 'init',
      jsHeapMb: null,
    },
  };

  const selectOrBuyPreset = (id: VehicleId): void => {
    if (switching) return;
    if (citySim) {
      const ok = citySim.buyOrSelectVehicle(id, false);
      if (!ok) return;
      if (activeScene === 'philly') {
        savedProgression = citySim.getProgression();
        store.save(savedProgression);
      }
      renderer?.applyPresetVisuals(citySim.sim.getPreset());
    } else {
      const sim = getSim();
      sim.setPresetById(id, true);
      renderer?.applyPresetVisuals(sim.getPreset());
      renderer?.resetVisuals(sim.getSnapshot());
    }
    syncMouseParams();
    tuningPanel?.syncFromSource();
    redraw();
    refreshHud(true);
  };

  const selectDrivetrainQuick = (dt: DrivetrainType): void => {
    const ownedPool =
      activeScene === 'philly' && citySim
        ? citySim.getProgression().ownedVehicleIds
        : VEHICLE_PRESET_ORDER;
    const match = [...ownedPool].reverse().find((id) => VEHICLE_PRESETS[id].drivetrain.type === dt);
    if (match) {
      selectOrBuyPreset(match);
    } else if (citySim) {
      openPanel('garage');
    }
  };

  const buyUpgrade = (slot: UpgradeSlot): void => {
    if (!citySim) return;
    if (citySim.buyUpgrade(slot)) {
      if (activeScene === 'philly') {
        savedProgression = citySim.getProgression();
        store.save(savedProgression);
      }
      tuningPanel?.syncFromSource();
      refreshHud(true);
    }
  };

  const openPanel = (next: NonNullable<HudSnapshot['panel']>): void => {
    if (switching) return;
    dismissView();
    renderer?.launch.skip();
    returnToPause = panel === 'pause' && next !== 'pause';
    panel = next;
    if (!title) audio.setPaused(true);
    input?.suspend();
    refreshHud(true);
  };

  const closePanel = (): void => {
    if (switching) return;
    if (panel === 'trophies') hudSnapshot.trophySelection = null;
    panel = returnToPause ? 'pause' : null;
    returnToPause = false;
    input?.clearKeys();
    if (!panel) resumeFrames();
    if (!title && !panel) {
      pointerLockLost = false;
      audio.unlock();
      audio.setPaused(false);
      input?.requestPointerLockIfNeeded();
    }
    refreshHud(true);
  };

  const selectTitle = (entry: HudSnapshot['titleEntry']) => {
    hudSnapshot.titleEntry = entry;
    refreshHud(true);
  };

  const toggleGarage = (): void => {
    if (!citySim) return;
    if (panel === 'garage') closePanel();
    else if (!panel || panel === 'pause') {
      if (title) hudSnapshot.titleEntry = 'garage';
      openPanel('garage');
    }
  };

  function applyControls(value: DriverSettings) {
    rawInput.assists = value.assists;
    if (input?.getScheme() !== value.scheme) input?.setScheme(value.scheme);
    input?.setControlResponse(value.keyboard, value.mouse, value.freelook);
  }

  const changeSettings = (changes: Partial<DriverSettings>): void => {
    const prior = settings.current;
    const next = { ...prior, ...changes };
    settings.save(next);
    if (next.language !== prior.language) setDocumentLanguage(next.language);
    if (prior.graphics !== next.graphics) renderer?.setGraphics(next.graphics);
    if (prior.graphics !== next.graphics || (!title && prior.guide !== next.guide)) redraw();
    if (prior.mix !== next.mix) audio.setMix(next.mix);
    if (prior.muted !== next.muted) audio.setMuted(next.muted);
    applyControls(next);
    refreshHud(true);
  };
  const toggleMute = () => changeSettings({ muted: !settings.current.muted });
  const toggleGuide = () => changeSettings({ guide: !settings.current.guide });
  const cycleControls = () =>
    changeSettings({
      scheme:
        CONTROL_SCHEMES[
          (CONTROL_SCHEMES.indexOf(settings.current.scheme) + 1) % CONTROL_SCHEMES.length
        ] ?? 'keyboard',
    });

  const cycleTimeOfDay = (): void => {
    if (!citySim) return;
    const next = nextTimeOfDay(citySim.traffic.getTimeOfDay());
    citySim.setTimeOfDay(next);
    refreshHud(true);
  };

  const setDrivingMode = (mode: DrivingMode): void => {
    if (switching) return;
    getSim().setDrivingMode(mode);
    tuningPanel?.syncFromSource();
    refreshHud(true);
  };

  function returnToStart() {
    input?.clearKeys();
    lastRerouteFlashTick = -99999;
    if (citySim) {
      citySim.reset();
      if (licensed()) citySim.spawnCall({ tier: 'standard_vip', autoAccept: false });
    } else {
      whiteboxSim?.reset();
    }
    renderer?.resetVisuals(getSim().getSnapshot());
    audio.retryVehicle();
    alpha = 1;
    redraw();
  }

  const resetVehicle = (): void => {
    if (switching) return;
    returnToStart();
    returnToPause = false;
    closePanel();
  };

  const restoreProgress = async (next: ProgressionState, items: readonly Trophy[] = []) => {
    if (switching || panel !== 'backup' || !citySim || activeScene !== 'philly')
      return 'unavailable';
    if (items.length) {
      if (!(await trophies.merge(items))) return 'trophies';
      if (switching || panel !== 'backup' || !citySim || activeScene !== 'philly')
        return 'unavailable';
    }
    const issue = store.restore(next);
    if (!issue) {
      savedProgression = next;
      citySim.setProgression(next);
      if (!licensed()) {
        title ??= new TitleTraffic(PHILLY_GRAPH);
        returnToPause = false;
        cityInput = undefined;
      }
      returnToStart();
      renderer?.applyPresetVisuals(citySim.sim.getPreset());
      syncMouseParams();
      tuningPanel?.syncFromSource();
    }
    refreshHud(true);
    return issue;
  };

  const acceptOrRequestCall = (): void => {
    if (!citySim || panel || switching || !licensed()) return;
    const phase = citySim.dispatch.getPhase();
    if (phase === 'offered') {
      citySim.acceptOffer();
    } else if (phase === 'idle' || phase === 'settled') {
      citySim.spawnCall({ autoAccept: true });
    }
    refreshHud(true);
  };

  const togglePause = (): void => {
    if (panel) closePanel();
    else openPanel('pause');
  };

  const inputAdapter = new InputAdapter(renderer!.getDomElement(), {
    onRear: (held) => {
      if (renderer)
        lookBack(renderer, settings.current.language, held && !title && !panel && !switching);
    },
    onView: (command) => {
      if (renderer && !title && !panel && !switching)
        changeView(renderer, settings.current.language, command);
    },
    onReset: resetVehicle,
    onPauseToggle: togglePause,
    onPointerLockLost: () => {
      if (title || panel) return;
      pointerLockLost = true;
      openPanel('pause');
    },
    onDrivingModeKey: (modeIdx) => {
      const mode = DRIVING_MODE_ORDER[modeIdx];
      if (mode) setDrivingMode(mode);
    },
    onCycleInputScheme: cycleControls,
    onToggleTuningPanel: () => {
      tuningPanel?.toggle();
    },
    onToggleAudioMute: toggleMute,
    onAcceptOrRequestCall: acceptOrRequestCall,
    onToggleNav3d: toggleGuide,
    onToggleGarage: toggleGarage,
    onCycleTimeOfDay: cycleTimeOfDay,
    onMenuKey: (event) => {
      if (switching) return true;
      if (!title && !panel) return false;
      if (event.repeat) {
        if (event.code === 'Enter') event.preventDefault();
        return true;
      }
      if (event.code === 'KeyG') toggleGarage();
      else if (panel) {
        if (event.code === 'KeyP') closePanel();
        else if (panel === 'pause' && event.code === 'KeyR') resetVehicle();
        else if (panel === 'pause' && event.code === 'KeyM') toggleMute();
      } else if (event.code === 'Escape') selectTitle('city');
      else if (event.code === 'KeyB') openPanel('trophies');
      else if (event.code === 'KeyH') void visitSchool('mountain');
      else if (event.code === 'KeyC') void visitSchool('circuit');
      else if (event.code === 'KeyF' && licensed()) {
        startShift();
        acceptOrRequestCall();
      } else if (event.code === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
        if (hudSnapshot.titleEntry === 'drive' || hudSnapshot.titleEntry === 'garage') startShift();
        else selectTitle('drive');
      }
      return true;
    },
    onUserGesture: () => {
      if (!title && !panel) audio.unlock();
    },
  });
  input = inputAdapter;
  applyControls(settings.current);
  syncMouseParams();

  // Keep the shift simulation frozen, including the original offer and its RNG.
  const visitSchool = async (
    page: SchoolPage | 'circuit' | 'mountain',
    skip = false,
    pick?: TrophySelection,
  ) => {
    if (switching || !citySim || activeScene !== 'philly' || !renderer) return;
    if (title && !pick) {
      hudSnapshot.titleEntry =
        page === 'circuit'
          ? 'track'
          : page === 'mountain'
            ? 'pass'
            : page === 'practice'
              ? 'center'
              : 'drive';
    }
    const before = savedProgression;
    switching = true;
    audio.setPaused(true);
    inputAdapter.suspend();
    inputAdapter.dispose();
    dismissView();
    hud.dispose();
    renderer.dispose();
    renderer = null;
    const destination =
      page === 'mountain'
        ? await import('./mountain-session')
            .then((m) => m.visitMountain(canvasRoot, hudRoot, settings.current, pick))
            .catch(() =>
              window.alert(
                settings.current.language === 'ko'
                  ? '산길을 불러오지 못했습니다.'
                  : 'Could not load Mountain Pass.',
              ),
            )
        : page === 'circuit'
          ? await import('./circuit-session')
              .then((m) => m.visitCircuit(canvasRoot, hudRoot, settings.current, pick))
              .catch(() =>
                window.alert(
                  settings.current.language === 'ko'
                    ? '서킷을 불러오지 못했습니다.'
                    : 'Could not load circuit menu.',
                ),
              )
          : await school(page, !title, skip);
    if (before !== savedProgression) {
      citySim.setProgression(savedProgression);
      if (licensed() && citySim.dispatch.getPhase() === 'idle')
        citySim.spawnCall({ tier: 'standard_vip', autoAccept: false });
    }
    renderer = await RendererController.create(
      canvasRoot,
      PHILLY_WORLD_LAYOUT,
      citySim.sim.getPreset(),
      PHILLY_GRAPH,
    );
    renderer.resetVisuals(citySim.getVehicleSnapshot());
    renderer.setGraphics(settings.current.graphics);
    if (!title) restoreView(renderer, settings.current.language);
    inputAdapter.setElement(renderer.getDomElement());
    inputAdapter.attach();
    switching = false;
    dirty = firstFrame = true;
    alpha = 1;
    hudSnapshot.collection = trophies.read();
    if (destination === 'shift' && title) startShift();
    else {
      resumeFrames();
      refreshHud(true);
    }
  };

  const hud = new HudController(hudRoot, {
    onCityMenu: () => selectTitle('drive'),
    onTitleBack: () => selectTitle('city'),
    onStart: startShift,
    onMountain: () => void visitSchool('mountain'),
    onCircuit: () => void visitSchool('circuit'),
    onPractice: () => void visitSchool('practice'),
    onOpenTrophies: () => openPanel('trophies'),
    onPrepareTrophy: (pick) => {
      if (panel !== 'trophies' || !title || switching) return;
      hudSnapshot.trophySelection = pick;
      void visitSchool(trophyMode(pick), false, pick);
    },
    onOpenSettings: () => openPanel('settings'),
    onOpenCredits: () => openPanel('credits'),
    onOpenBackup: () => {
      if (activeScene === 'philly') openPanel('backup');
    },
    onRestoreProgress: restoreProgress,
    onBackupTrophies: () => trophies.backup(),
    onChangeView: (patch) => {
      viewStore.change(patch);
      if (renderer && !title) {
        restoreView(renderer, settings.current.language);
        redraw();
      }
      refreshHud(true);
    },
    onChangeSettings: changeSettings,
    onClosePanel: closePanel,
    onSelectPreset: selectOrBuyPreset,
    onSelectDrivetrainQuick: selectDrivetrainQuick,
    onBuyUpgrade: buyUpgrade,
    onToggleGarage: toggleGarage,
    onSelectMode: setDrivingMode,
    onCycleInputScheme: cycleControls,
    onSelectScene: (scene) => {
      if (switching || scene === activeScene || !licensed()) return;
      switching = true;
      input.clearKeys();
      panel = null;
      returnToPause = false;
      void attachScene(scene).then(() => {
        switching = false;
        alpha = 1;
        dirty = true;
        firstFrame = true;
        resumeFrames();
        refreshHud(true);
      });
    },
    onCycleTimeOfDay: cycleTimeOfDay,
    onToggleNav3d: toggleGuide,
    onAcceptOffer: () => {
      citySim?.acceptOffer();
      refreshHud(true);
    },
    onDeclineOffer: () => {
      citySim?.declineOffer();
      refreshHud(true);
    },
    onRequestCall: acceptOrRequestCall,
    onReset: resetVehicle,
    onTogglePause: togglePause,
    onToggleMute: toggleMute,
    onTogglePerf: () => {
      hud.togglePerf();
      refreshHud(true);
    },
    onToggleTuning: () => {
      tuningPanel?.toggle();
    },
  });

  if (import.meta.env.DEV) {
    const { TuningPanel } = await import('./debug/tuning-panel');
    tuningPanel = new TuningPanel({
      getPreset: () => getSim().getPreset(),
      getDrivingMode: () => getSim().getDrivingMode(),
      onApplyPreset: (preset) => {
        getSim().loadPreset(preset, false);
        input.setSteeringAssist(preset.assist);
        renderer?.applyPresetVisuals(preset);
      },
      onSelectPresetId: selectOrBuyPreset,
      onSelectMode: setDrivingMode,
      onExportReplay: () => JSON.stringify(getSim().captureReplay(), null, 2),
    });
  }

  function refreshHud(force = false): void {
    if (switching || !hud.shouldRender(force)) return;
    const snap = getSim().getSnapshot();
    const surf = SURFACES[snap.dominantSurface];
    const preset = VEHICLE_PRESETS[snap.presetId];
    hudSnapshot.license = savedProgression.license;
    hudSnapshot.onTitle = !!title;
    hudSnapshot.mousePosition = rawInput.mouseSteerNorm;
    hudSnapshot.frontWheelRad = snap.wheels[0].steerAngleRad;
    hudSnapshot.speedKmh = snap.speedKmh;
    hudSnapshot.gear = snap.gear;
    hudSnapshot.engineRpm = snap.engineRpm;
    hudSnapshot.maxRpm = snap.maxRpm;
    hudSnapshot.drivetrain = snap.drivetrain;
    hudSnapshot.drivingMode = snap.drivingMode;
    hudSnapshot.presetId = snap.presetId;
    hudSnapshot.presetName = preset.name;
    hudSnapshot.surface = snap.dominantSurface;
    hudSnapshot.surfaceLabel = surf.label;
    hudSnapshot.surfaceGrip = surf.gripMultiplier;
    hudSnapshot.longG = snap.weightTransfer.longG;
    hudSnapshot.latG = snap.weightTransfer.latG;
    hudSnapshot.slipAngleDeg = snap.slipAngleDeg;
    hudSnapshot.penalty = snap.penalty;
    hudSnapshot.penaltyTicks = snap.penaltyTicks ?? 0;
    hudSnapshot.tireCue = snap.tireCue;
    hudSnapshot.maxGripUtilization = snap.maxGripUtilization;
    hudSnapshot.absActive = snap.absActive;
    hudSnapshot.tcsActive = snap.tcsActive;
    hudSnapshot.handbrakeActive = snap.handbrakeActive;
    hudSnapshot.settings = settings.current;
    hudSnapshot.view = viewStore.current;
    hudSnapshot.settingsTemporary = settings.temporary || viewStore.temporary;
    hudSnapshot.panel = panel;
    hudSnapshot.unreadableSave = store.unreadable;
    hudSnapshot.backup =
      panel === 'backup' ? { current: savedProgression, previous: store.previous() } : null;
    hudSnapshot.pointerLockLost = pointerLockLost;
    hudSnapshot.collisions = snap.totalCollisions;
    hudSnapshot.destructiblesHit = snap.destructiblesHit;

    let minimapData: MinimapData | null = null;
    if (citySim) {
      const nav = citySim.navigation.getSnapshot();
      const disp = citySim.dispatch.getSnapshot();
      const traf = citySim.traffic.getSummary();
      const tc = citySim.getTimeCycleSnapshot();
      const prog = citySim.getProgression();
      const targetId =
        disp.phase === 'to_pickup' || disp.phase === 'pickup_stop'
          ? disp.activePickupAnchorId
          : disp.activeDropoffAnchorId;
      const comf = citySim.getComfortMetrics();
      const nextUnlock = getNextUnlockTarget(prog);
      const currEdge = citySim.roadGraph.edges[nav.currentEdgeIndex];
      const troubleAhead =
        traf.activeTroubles.find((t) => nav.routeEdgeIndices.includes(t.edgeIndex))?.kind ?? null;
      hudSnapshot.phase2 = {
        sceneId: activeScene,
        nav3dEnabled: settings.current.guide,
        hazardLightsOn: snap.hazardLightsOn,
        autoStopActive: snap.autoStopActive,
        autoStopPhase: disp.curbStop.phase,
        autoStopStyle: disp.curbStop.style,
        autoStopCanCancel: disp.curbStop.canCancelWithThrottle,
        dialogue: disp.dialogue,
        district: currEdge?.district ?? null,
        timeOfDay: tc.timeOfDay,
        clockLabel: tc.clockLabel,
        autoCycleTime: tc.autoCycleEnabled,
        chunkLabel: `${snap.currentChunkCx},${snap.currentChunkCz}`,
        activeChunkCount: snap.activeChunkCount,
        totalChunkCount: snap.totalChunkCount,
        potholesHit: snap.potholesHit,
        progression: {
          saveIssue: activeScene === 'philly' ? store.saveIssue : null,
          wallet: prog.wallet,
          ownedVehicleIds: prog.ownedVehicleIds,
          activeVehicleId: prog.activeVehicleId,
          upgradesByVehicle: prog.upgradesByVehicle,
          nextUnlockId: nextUnlock?.id ?? null,
          nextUnlockRemaining: nextUnlock?.remaining ?? 0,
          rideHarshnessMult: comf.rideHarshnessMult,
          wetRailGripMult: comf.wetRailGripMult,
        },
        nav: {
          hasRoute: nav.hasRoute,
          currentStreetName: nav.currentStreetName,
          nextTurn: nav.nextTurn,
          nextTurnDistanceM: nav.nextTurnDistanceM,
          nextStreetName: nav.nextStreetName,
          distanceRemainingM: nav.distanceRemainingM,
          brakingHint: nav.brakingHint,
          rerouteFlash: snap.tick - lastRerouteFlashTick < 240,
          troubleAheadKind: troubleAhead,
        },
        dispatch: {
          phase: disp.phase,
          wallet: disp.wallet,
          completedCalls: prog.completedCalls,
          avgStars: prog.ratedCalls ? prog.totalStars / prog.ratedCalls : 0,
          activeTier: disp.activeTier,
          destination: targetId ? (citySim.roadGraph.anchorById.get(targetId)?.name ?? '') : '',
          passengerName: disp.passengerName,
          etaRemainingSec: disp.etaRemainingSec,
          satisfaction: disp.satisfaction,
          riskCombo: disp.riskCombo,
          riskMultiplier: disp.riskMultiplier,
          offer: disp.offer,
          lastSettlement: disp.lastSettlement,
          smartDetourAwarded: disp.smartDetourAwarded,
        },
        trafficCount: traf.activeNpcCount,
        troubleCount: traf.activeTroubles.length,
      };
      const yaw = yawFromQuat(snap.rotation);
      minimapData = {
        graph: citySim.roadGraph,
        playerX: snap.position.x,
        playerZ: snap.position.z,
        playerYawRad: yaw,
        speedKmh: snap.speedKmh,
        routeEdgeIndices: nav.routeEdgeIndices,
        targetPos: nav.targetPos,
        targetPurpose:
          disp.phase === 'to_pickup' || disp.phase === 'pickup_stop'
            ? 'pickup'
            : disp.phase === 'to_dropoff' || disp.phase === 'dropoff_stop'
              ? 'dropoff'
              : null,
        troubles: traf.activeTroubles,
        npcs: citySim.npcRenderBuffer,
        ...(citySim.cityPack
          ? {
              waterZones: citySim.cityPack.waterZones,
              parkZones: citySim.cityPack.parkZones,
              landmarks: citySim.cityPack.landmarks,
            }
          : {}),
      };
    } else {
      hudSnapshot.phase2 = {
        sceneId: activeScene,
        nav3dEnabled: settings.current.guide,
        hazardLightsOn: false,
        autoStopActive: false,
        autoStopPhase: 'idle',
        autoStopStyle: null,
        autoStopCanCancel: false,
        dialogue: null,
        district: null,
        timeOfDay: 'midday',
        clockLabel: TIME_STAGE_META.midday.clockLabel,
        autoCycleTime: false,
        chunkLabel: '0,0',
        activeChunkCount: snap.activeChunkCount,
        totalChunkCount: snap.totalChunkCount,
        potholesHit: 0,
        nav: {
          hasRoute: false,
          currentStreetName: '',
          nextTurn: 'straight',
          nextTurnDistanceM: 0,
          nextStreetName: '',
          distanceRemainingM: 0,
          brakingHint: false,
          rerouteFlash: false,
          troubleAheadKind: null,
        },
        dispatch: {
          phase: 'idle',
          wallet: 0,
          completedCalls: 0,
          avgStars: 0,
          activeTier: null,
          destination: '',
          passengerName: null,
          etaRemainingSec: 0,
          satisfaction: 100,
          riskCombo: 0,
          riskMultiplier: 1,
          offer: null,
          lastSettlement: null,
          smartDetourAwarded: false,
        },
        trafficCount: 0,
        troubleCount: 0,
      };
    }

    hud.update(hudSnapshot, minimapData);
  }

  const updateCollection = () => {
    if (!switching && title) {
      hudSnapshot.collection = trophies.read();
      refreshHud(true);
    }
  };
  trophies.subscribe(updateCollection);
  // An import in another tab can change all 90 slots in one transaction.
  // Read the latest collection once per frame, keeping the current selection.
  let syncingCollection = false;
  window.addEventListener('storage', (event) => {
    if (
      title &&
      !switching &&
      !syncingCollection &&
      (event.key === null || event.key.startsWith(trophyPrefix))
    ) {
      syncingCollection = true;
      requestAnimationFrame(() => {
        syncingCollection = false;
        updateCollection();
      });
    }
    if (event.key === SAVE_KEY || event.key === SAVE_KEY + ':repair' || event.key === null) {
      store.checkForChange();
      refreshHud(true);
    }
  });
  store.checkForChange();
  refreshHud(true);

  const stepPhysics = (dt: number) => {
    inputAdapter.advanceTick(rawInput, getSim().getSnapshot());
    renderer?.launch.onInput(rawInput);
    if (citySim) citySim.step(rawInput, dt);
    else whiteboxSim?.step(rawInput, dt);
  };
  let cityInput: { -readonly [K in keyof CityRenderInput]: CityRenderInput[K] } | undefined;
  function frame(now: number): void {
    framePending = false;
    if (switching) return;
    const paused = panel !== null;
    const still = paused || (!!title && calmTitle());
    if (still && !dirty) return;
    dirty = false;
    const frameMs = still ? 0 : Math.max(0.1, now - lastTimestamp);
    lastTimestamp = now;
    const frameDtSec = Math.min(frameMs / 1000, 0.05);

    const sim = getSim();
    if (
      !title &&
      !paused &&
      renderer &&
      (licensed() || (import.meta.env.DEV && activeScene !== 'philly'))
    ) {
      inputAdapter.readInto(rawInput, frameDtSec);
      renderer.launch.onInput(rawInput);
      const t0 = performance.now();
      alpha = sim.loop.advance(frameDtSec, stepPhysics);
      lastPhysicsMs = performance.now() - t0;
      sim.syncConePoses(conePositions, coneRotations);
    }

    if (renderer) {
      if (citySim) {
        const npcs = title ? title.update(frameDtSec) : citySim.syncNpcRenderBuffer();
        const guidePoints = citySim.navigation.getGuidePoints();
        const curbZone = citySim.getCurbZoneVisual();
        const troubles = citySim.traffic.getActiveTroubles();
        const nav3dEnabled = settings.current.guide;
        const timeOfDay = title ? 'evening_rush' : citySim.traffic.getTimeOfDay();
        if (!cityInput)
          cityInput = { npcs, guidePoints, curbZone, troubles, timeOfDay, nav3dEnabled };
        else {
          cityInput.npcs = npcs;
          cityInput.guidePoints = guidePoints;
          cityInput.curbZone = curbZone;
          cityInput.troubles = troubles;
          cityInput.timeOfDay = timeOfDay;
          cityInput.nav3dEnabled = nav3dEnabled;
        }
        if (title) cityInput.titleTime = title.seconds;
      } else cityInput = undefined;

      renderer.reserveInstruments(!title && !viewStore.current.hideMeter);
      const perf = renderer.renderFrame(
        sim.getSnapshot(),
        alpha,
        frameDtSec,
        frameMs,
        lastPhysicsMs,
        conePositions,
        coneRotations,
        coneCount,
        cityInput,
      );
      hudSnapshot.perf = perf;
    }

    if (!title && !paused) {
      audio.update(sim.getSnapshot(), false, cityInput?.npcs);
      // Never hold the old route or a stale speed through the short
      // alignment, door-open and early-departure transitions.
      const current = sim.getSnapshot();
      refreshHud(
        hudSnapshot.penalty !== current.penalty ||
          hudSnapshot.tireCue !== current.tireCue ||
          !!hudSnapshot.phase2?.autoStopActive !== current.autoStopActive ||
          (current.autoStopActive && Math.abs(hudSnapshot.speedKmh - current.speedKmh) >= 3),
      );
    }
    // The first WebGPU submission can still be in flight at the next RAF.
    // Settle a still title once when it finishes, without blocking a live drive.
    if (firstFrame && still && renderer) {
      const initial = renderer;
      void initial.afterSubmission()?.then(
        () => {
          if (renderer === initial && (panel || (title && calmTitle()))) redraw();
        },
        () => {
          /* The device was lost or disposed. */
        },
      );
    }
    if (!still) scheduleFrame();
    firstFrame = false;
  }

  window.addEventListener('resize', redraw);
  window.addEventListener('pageshow', redraw);
  reducedMotion.addEventListener('change', () => {
    if (title) resumeFrames();
  });
  scheduleFrame();
}

void bootstrap();
