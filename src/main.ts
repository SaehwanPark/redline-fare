import { ProceduralAudioEngine } from './audio';
import { CitySimulation, HeadlessSimulation } from './core';
import { MINI_CITY_GRAPH, MINI_CITY_WORLD_LAYOUT } from './data/mini-city';
import { PHILLY_CITY_PACK, PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from './data/philly-city';
import { WHITEBOX_TEST_TRACK } from './data/whitebox-track';
import { TuningPanel } from './debug/tuning-panel';
import { HudController } from './hud';
import type { MinimapData } from './hud/Minimap';
import { InputAdapter } from './input/input-adapter';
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
import {
  createInitialProgression,
  getNextUnlockTarget,
  parseProgressionState,
  type ProgressionState,
} from './shared/progression';
import { yawFromQuat } from './shared/math';
import { SURFACES } from './shared/surfaces';
import { nextTimeOfDay, TIME_STAGE_META } from './shared/time-cycle';
import type { HudSnapshot, InputScheme, RawInputFrame } from './shared/types';
import type { UpgradeSlot } from './shared/upgrades';

const SAVE_KEY = 'philly-fare:progression:v1';

function loadSavedProgression(): ProgressionState {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return createInitialProgression('ff_compact', 0);
    const parsed: unknown = JSON.parse(raw);
    return parseProgressionState(parsed) ?? createInitialProgression('ff_compact', 0);
  } catch {
    return createInitialProgression('ff_compact', 0);
  }
}

function saveProgression(state: ProgressionState): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or iframe restrictions safely.
  }
}

async function bootstrap(): Promise<void> {
  const canvasRoot = document.getElementById('canvas-root');
  const hudRoot = document.getElementById('hud-root');
  if (!canvasRoot || !hudRoot) {
    throw new Error('Missing #canvas-root or #hud-root elements');
  }

  const params = new URLSearchParams(window.location.search);
  const trackParam = params.get('track');
  let activeScene: SceneId =
    trackParam === 'whitebox' ? 'whitebox' : trackParam === 'mini_city' ? 'mini_city' : 'philly';
  let nav3dEnabled = true;
  let lastRerouteFlashTick = -99999;
  let savedProgression: ProgressionState = loadSavedProgression();

  const audio = new ProceduralAudioEngine();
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

  const attachScene = async (sceneId: SceneId): Promise<void> => {
    renderer?.dispose();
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
        seed: 20261219,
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
          saveProgression(savedProgression);
        }
      });
      citySim.spawnCall({ tier: 'standard_vip', autoAccept: false });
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
      citySim.spawnCall({ tier: 'standard_vip', autoAccept: false });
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
    input?.setElement(renderer.getDomElement());
    tuningPanel?.syncFromSource();
  };

  await attachScene(activeScene);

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

  let paused = false;
  let pointerLockLost = false;
  let lastTimestamp = performance.now();
  let lastPhysicsMs = 0;

  const hudSnapshot: HudSnapshot = {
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
    maxGripUtilization: 0,
    absActive: false,
    tcsActive: false,
    handbrakeActive: false,
    inputScheme: 'keyboard',
    paused: false,
    pointerLockLost: false,
    audioMuted: false,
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
    if (citySim) {
      const ok = citySim.buyOrSelectVehicle(id, false);
      if (!ok) return;
      if (activeScene === 'philly') {
        savedProgression = citySim.getProgression();
        saveProgression(savedProgression);
      }
      renderer?.applyPresetVisuals(citySim.sim.getPreset());
    } else {
      const sim = getSim();
      sim.setPresetById(id, true);
      renderer?.applyPresetVisuals(sim.getPreset());
      renderer?.resetVisuals(sim.getSnapshot());
    }
    tuningPanel?.syncFromSource();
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
      hud.setGarageVisible(true);
      paused = true;
      refreshHud(true);
    }
  };

  const buyUpgrade = (slot: UpgradeSlot): void => {
    if (!citySim) return;
    if (citySim.buyUpgrade(slot)) {
      if (activeScene === 'philly') {
        savedProgression = citySim.getProgression();
        saveProgression(savedProgression);
      }
      tuningPanel?.syncFromSource();
      refreshHud(true);
    }
  };

  const toggleGarage = (): void => {
    if (!citySim) return;
    const next = !hud.isGarageVisible();
    hud.setGarageVisible(next);
    paused = next;
    if (!next) pointerLockLost = false;
    refreshHud(true);
  };

  const cycleTimeOfDay = (): void => {
    if (!citySim) return;
    const next = nextTimeOfDay(citySim.traffic.getTimeOfDay());
    citySim.setTimeOfDay(next);
    refreshHud(true);
  };

  const setDrivingMode = (mode: DrivingMode): void => {
    getSim().setDrivingMode(mode);
    tuningPanel?.syncFromSource();
    refreshHud(true);
  };

  const resetVehicle = (): void => {
    if (citySim) {
      citySim.reset();
      citySim.spawnCall({ tier: 'standard_vip', autoAccept: false });
    } else {
      whiteboxSim?.reset();
    }
    paused = false;
    pointerLockLost = false;
    hud.setGarageVisible(false);
    renderer?.resetVisuals(getSim().getSnapshot());
    refreshHud(true);
  };

  const acceptOrRequestCall = (): void => {
    if (!citySim) return;
    const phase = citySim.dispatch.getPhase();
    if (phase === 'offered') {
      citySim.acceptOffer();
    } else if (phase === 'idle' || phase === 'settled') {
      citySim.spawnCall({ autoAccept: true });
    }
    refreshHud(true);
  };

  const inputAdapter = new InputAdapter(renderer!.getDomElement(), {
    onReset: resetVehicle,
    onPauseToggle: () => {
      if (hud.isGarageVisible()) {
        hud.setGarageVisible(false);
        paused = false;
        refreshHud(true);
        return;
      }
      if (paused) {
        paused = false;
        pointerLockLost = false;
        inputAdapter.requestPointerLockIfNeeded();
      } else {
        paused = true;
        inputAdapter.clearKeys();
      }
      refreshHud(true);
    },
    onPointerLockLost: () => {
      paused = true;
      pointerLockLost = true;
      refreshHud(true);
    },
    onDrivingModeKey: (modeIdx) => {
      const mode = DRIVING_MODE_ORDER[modeIdx];
      if (mode) setDrivingMode(mode);
    },
    onCycleInputScheme: () => {
      const order: readonly InputScheme[] = ['keyboard', 'mouse_steer', 'mouse_freelook'];
      const next =
        order[(order.indexOf(inputAdapter.getScheme()) + 1) % order.length] ?? 'keyboard';
      inputAdapter.setScheme(next);
      refreshHud(true);
    },
    onToggleTuningPanel: () => {
      tuningPanel?.toggle();
    },
    onToggleAudioMute: () => {
      audio.setMuted(!audio.isMuted());
      refreshHud(true);
    },
    onAcceptOrRequestCall: acceptOrRequestCall,
    onToggleNav3d: () => {
      nav3dEnabled = !nav3dEnabled;
      refreshHud(true);
    },
    onToggleGarage: toggleGarage,
    onCycleTimeOfDay: cycleTimeOfDay,
    onUserGesture: () => {
      audio.unlock();
    },
  });
  input = inputAdapter;

  const hud = new HudController(hudRoot, {
    onSelectPreset: selectOrBuyPreset,
    onSelectDrivetrainQuick: selectDrivetrainQuick,
    onBuyUpgrade: buyUpgrade,
    onToggleGarage: toggleGarage,
    onSelectMode: setDrivingMode,
    onSelectInputScheme: (scheme) => {
      input.setScheme(scheme);
      refreshHud(true);
    },
    onSelectScene: (scene) => {
      if (scene === activeScene) return;
      hud.setGarageVisible(false);
      paused = false;
      void attachScene(scene).then(() => {
        refreshHud(true);
      });
    },
    onCycleTimeOfDay: cycleTimeOfDay,
    onToggleNav3d: () => {
      nav3dEnabled = !nav3dEnabled;
      refreshHud(true);
    },
    onAcceptOffer: () => {
      citySim?.acceptOffer();
      refreshHud(true);
    },
    onDeclineOffer: () => {
      citySim?.declineOffer();
      refreshHud(true);
    },
    onRequestCall: () => {
      citySim?.spawnCall({ autoAccept: false });
      refreshHud(true);
    },
    onReset: resetVehicle,
    onResume: () => {
      audio.unlock();
      paused = false;
      pointerLockLost = false;
      hud.setGarageVisible(false);
      input.requestPointerLockIfNeeded();
      refreshHud(true);
    },
    onTogglePause: () => {
      paused = !paused;
      refreshHud(true);
    },
    onToggleMute: () => {
      audio.unlock();
      audio.setMuted(!audio.isMuted());
      refreshHud(true);
    },
    onTogglePerf: () => {
      hud.togglePerf();
      refreshHud(true);
    },
    onToggleTuning: () => {
      tuningPanel?.toggle();
    },
  });

  tuningPanel = new TuningPanel({
    getPreset: () => getSim().getPreset(),
    getDrivingMode: () => getSim().getDrivingMode(),
    onApplyPreset: (preset) => {
      getSim().loadPreset(preset, false);
      input.setMouseParams(preset.assist.mouseSteerSensitivity, preset.assist.mouseSteerExponent);
      renderer?.applyPresetVisuals(preset);
    },
    onSelectPresetId: selectOrBuyPreset,
    onSelectMode: setDrivingMode,
    onExportReplay: () => JSON.stringify(getSim().captureReplay(), null, 2),
  });

  const refreshHud = (force = false): void => {
    const snap = getSim().getSnapshot();
    const surf = SURFACES[snap.dominantSurface];
    const preset = VEHICLE_PRESETS[snap.presetId];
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
    hudSnapshot.maxGripUtilization = snap.maxGripUtilization;
    hudSnapshot.absActive = snap.absActive;
    hudSnapshot.tcsActive = snap.tcsActive;
    hudSnapshot.handbrakeActive = snap.handbrakeActive;
    hudSnapshot.inputScheme = input.getScheme();
    hudSnapshot.paused = paused;
    hudSnapshot.pointerLockLost = pointerLockLost;
    hudSnapshot.audioMuted = audio.isMuted();
    hudSnapshot.collisions = snap.totalCollisions;
    hudSnapshot.destructiblesHit = snap.destructiblesHit;

    let minimapData: MinimapData | null = null;
    if (citySim) {
      const nav = citySim.navigation.getSnapshot();
      const disp = citySim.dispatch.getSnapshot();
      const traf = citySim.traffic.getSummary();
      const tc = citySim.getTimeCycleSnapshot();
      const prog = citySim.getProgression();
      const comf = citySim.getComfortMetrics();
      const nextUnlock = getNextUnlockTarget(prog);
      const currEdge = citySim.roadGraph.edges[nav.currentEdgeIndex];
      const troubleAhead =
        traf.activeTroubles.find((t) => nav.routeEdgeIndices.includes(t.edgeIndex))?.kind ?? null;
      hudSnapshot.phase2 = {
        sceneId: activeScene,
        nav3dEnabled,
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
          completedCalls: disp.completedCalls,
          avgStars: disp.avgStars,
          activeTier: disp.activeTier,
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
        nav3dEnabled,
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
          avgStars: 5,
          activeTier: null,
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

    hud.update(hudSnapshot, minimapData, force);
  };

  refreshHud(true);

  const frame = (now: number): void => {
    const frameMs = Math.max(0.1, now - lastTimestamp);
    lastTimestamp = now;
    const frameDtSec = Math.min(frameMs / 1000, 0.05);

    let alpha = 1;
    const sim = getSim();
    if (!paused && renderer) {
      input.readInto(rawInput, frameDtSec);
      const t0 = performance.now();
      alpha = sim.loop.advance(frameDtSec, (dt) => {
        if (citySim) {
          citySim.step(rawInput, dt);
        } else {
          whiteboxSim?.step(rawInput, dt);
        }
      });
      lastPhysicsMs = performance.now() - t0;
      sim.syncConePoses(conePositions, coneRotations);
    }

    if (renderer) {
      const cityInput: CityRenderInput | undefined = citySim
        ? {
            npcs: citySim.syncNpcRenderBuffer(),
            guidePoints: citySim.navigation.getSnapshot().guidePoints,
            nav3dEnabled,
            curbZone: citySim.getCurbZoneVisual(),
            troubles: citySim.traffic.getActiveTroubles(),
            timeOfDay: citySim.traffic.getTimeOfDay(),
          }
        : undefined;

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

    audio.update(sim.getSnapshot(), paused, frameDtSec);
    refreshHud(false);

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

void bootstrap();
