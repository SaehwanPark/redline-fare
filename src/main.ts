import { ProceduralAudioEngine } from './audio';
import { HeadlessSimulation } from './core';
import { WHITEBOX_TEST_TRACK } from './data/whitebox-track';
import { TuningPanel } from './debug/tuning-panel';
import { HudController } from './hud';
import { InputAdapter } from './input/input-adapter';
import { RendererController } from './renderer';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESETS,
  type DrivingMode,
  type VehicleId,
} from './shared/presets';
import { SURFACES } from './shared/surfaces';
import type { HudSnapshot, InputScheme, RawInputFrame } from './shared/types';

async function bootstrap(): Promise<void> {
  const canvasRoot = document.getElementById('canvas-root');
  const hudRoot = document.getElementById('hud-root');
  if (!canvasRoot || !hudRoot) {
    throw new Error('Missing #canvas-root or #hud-root elements');
  }

  const sim = await HeadlessSimulation.create({
    layout: WHITEBOX_TEST_TRACK,
    seed: 20261219,
    presetId: 'fr_coupe',
    drivingMode: 'Comfort',
  });

  const renderer = await RendererController.create(
    canvasRoot,
    WHITEBOX_TEST_TRACK,
    sim.getPreset(),
  );
  const audio = new ProceduralAudioEngine();
  sim.eventBus.subscribe((event) => {
    audio.handleSimEvent(event);
  });

  const coneCount = sim.getConeCount();
  const conePositions = new Float32Array(coneCount * 3);
  const coneRotations = new Float32Array(coneCount * 4);
  sim.syncConePoses(conePositions, coneRotations);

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
    engineRpm: sim.getPreset().drivetrain.idleRpm,
    maxRpm: sim.getPreset().drivetrain.maxRpm,
    drivetrain: sim.getPreset().drivetrain.type,
    drivingMode: sim.getDrivingMode(),
    presetId: sim.getPreset().id,
    presetName: sim.getPreset().name,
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

  let tuningPanel: TuningPanel | null = null;

  const setPresetById = (id: VehicleId): void => {
    sim.setPresetById(id, true);
    renderer.applyPresetVisuals(sim.getPreset());
    renderer.resetVisuals(sim.getSnapshot());
    tuningPanel?.syncFromSource();
    refreshHud(true);
  };

  const setDrivingMode = (mode: DrivingMode): void => {
    sim.setDrivingMode(mode);
    tuningPanel?.syncFromSource();
    refreshHud(true);
  };

  const resetVehicle = (): void => {
    sim.reset();
    paused = false;
    pointerLockLost = false;
    renderer.resetVisuals(sim.getSnapshot());
    refreshHud(true);
  };

  const input = new InputAdapter(renderer.getDomElement(), {
    onReset: resetVehicle,
    onPauseToggle: () => {
      if (paused) {
        paused = false;
        pointerLockLost = false;
        input.requestPointerLockIfNeeded();
      } else {
        paused = true;
        input.clearKeys();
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
      const next = order[(order.indexOf(input.getScheme()) + 1) % order.length] ?? 'keyboard';
      input.setScheme(next);
      refreshHud(true);
    },
    onToggleTuningPanel: () => {
      tuningPanel?.toggle();
    },
    onToggleAudioMute: () => {
      audio.setMuted(!audio.isMuted());
      refreshHud(true);
    },
    onUserGesture: () => {
      audio.unlock();
    },
  });

  const hud = new HudController(hudRoot, {
    onSelectPreset: setPresetById,
    onSelectMode: setDrivingMode,
    onSelectInputScheme: (scheme) => {
      input.setScheme(scheme);
      refreshHud(true);
    },
    onReset: resetVehicle,
    onResume: () => {
      audio.unlock();
      paused = false;
      pointerLockLost = false;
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
    getPreset: () => sim.getPreset(),
    getDrivingMode: () => sim.getDrivingMode(),
    onApplyPreset: (preset) => {
      sim.loadPreset(preset, false);
      input.setMouseParams(preset.assist.mouseSteerSensitivity, preset.assist.mouseSteerExponent);
      renderer.applyPresetVisuals(preset);
    },
    onSelectPresetId: setPresetById,
    onSelectMode: setDrivingMode,
    onExportReplay: () => JSON.stringify(sim.captureReplay(), null, 2),
  });

  const refreshHud = (force = false): void => {
    const snap = sim.getSnapshot();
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
    hud.update(hudSnapshot, force);
  };

  renderer.resetVisuals(sim.getSnapshot());
  refreshHud(true);

  const frame = (now: number): void => {
    const frameMs = Math.max(0.1, now - lastTimestamp);
    lastTimestamp = now;
    const frameDtSec = Math.min(frameMs / 1000, 0.05);

    let alpha = 1;
    if (!paused) {
      input.readInto(rawInput, frameDtSec);
      const t0 = performance.now();
      alpha = sim.loop.advance(frameDtSec, (dt) => {
        sim.step(rawInput, dt);
      });
      lastPhysicsMs = performance.now() - t0;
      sim.syncConePoses(conePositions, coneRotations);
    }

    const perf = renderer.renderFrame(
      sim.getSnapshot(),
      alpha,
      frameDtSec,
      frameMs,
      lastPhysicsMs,
      conePositions,
      coneRotations,
      coneCount,
    );
    hudSnapshot.perf = perf;
    audio.update(sim.getSnapshot(), paused, frameDtSec);
    refreshHud(false);

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

void bootstrap();
