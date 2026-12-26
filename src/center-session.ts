import { changeView, restoreView, lookBack } from './drive-camera';
import { dismissView } from './hud/view-notice';
import type { ViewCommand } from './shared/drive-view';
import { ProceduralAudioEngine } from './audio';
import type { HeadlessSimulation } from './core';
import { InputAdapter, type InputAdapterCallbacks } from './input/input-adapter';
import type { RendererController, CityRenderInput } from './renderer';
import type { DriverSettings } from './shared/driver-settings';
import type { RawInputFrame } from './shared/types';

import type { DriveTrophy } from './drive-trophy';

export interface SessionHooks {
  initialHood?: boolean;
  onViewChange?(): void;
  challenge?: DriveTrophy;
  sim: HeadlessSimulation;
  renderer: RendererController;
  step(input: Readonly<RawInputFrame>): void;
  blocked(): boolean;
  canPause?(): boolean;
  /** Optional once-per-frame work after stepping, including results that need an immediate redraw. */
  settle?(): boolean;
  draw(paused: boolean): void;
  restart(): void;
  menu?(event: KeyboardEvent): boolean;
  controls?: InputAdapterCallbacks;
  city?(): CityRenderInput;
  competitionVolume?: number | undefined;
  competitors?: CityRenderInput['npcs'] | undefined;
}

export function runCenter(settings: DriverSettings, hooks: SessionHooks) {
  const { sim, renderer } = hooks;
  restoreView(renderer, settings.language, hooks.initialHood);
  const scene =
    hooks.competitionVolume !== undefined ? 'contest' : sim.layout.circuit ? 'circuit' : 'city';
  const audio = new ProceduralAudioEngine(sim.getPreset().track?.model, scene);
  function setMusicVolume(radio: number) {
    audio.setMix({ ...settings.mix, radio });
  }
  audio.setMuted(settings.muted);
  setMusicVolume(hooks.competitionVolume ?? settings.mix.radio);
  sim.eventBus.subscribe((event) => audio.handleSimEvent(event));
  const raw: RawInputFrame = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: true,
    gearShiftRequest: 0,
    assists: settings.assists,
  };
  let paused = false,
    last = performance.now(),
    lastHUD = -Infinity;
  function toggleMute() {
    audio.setMuted(!audio.isMuted());
  }
  function camera(command: ViewCommand) {
    if (paused || hooks.blocked() || renderer.spectator) return;
    changeView(renderer, settings.language, command);
    if (command === 'cycle') hooks.onViewChange?.();
  }
  const input = new InputAdapter(renderer.getDomElement(), {
    onRear: (held) => lookBack(renderer, settings.language, held && !paused && !hooks.blocked()),
    onView: camera,
    onToggleAudioMute: toggleMute,
    ...hooks.controls,
    onReset: restart,
    onPauseToggle: toggle,
    onPointerLockLost: pause,
    onMenuKey: (e) => {
      if (hooks.menu?.(e)) return true;
      if (!paused && !hooks.blocked()) return false;
      if (!e.repeat) {
        if (e.code === 'KeyR') restart();
        else if (e.code === 'Escape' || e.code === 'KeyP') toggle();
      }
      return true;
    },
    onUserGesture: () => audio.unlock(),
  });
  function pause() {
    if (!paused && !hooks.blocked()) toggle();
  }
  function toggle() {
    if (hooks.blocked() || (!paused && hooks.canPause?.() === false)) return;
    renderer.launch.skip();
    paused = !paused;
    dismissView();
    audio.setPaused(paused);
    input.suspend();
    if (!paused) {
      audio.unlock();
      input.requestPointerLockIfNeeded();
    }
    last = performance.now();
    hooks.draw(paused);
  }
  function restart() {
    input.suspend();
    hooks.restart();
    audio.retryVehicle();
    renderer.resetVisuals(sim.getSnapshot());
    if (paused) audio.setPaused(false);
    paused = false;
    last = performance.now();
    hooks.draw(false);
  }
  input.setScheme(settings.scheme);
  input.setControlResponse(settings.keyboard, settings.mouse, settings.freelook);
  const assist = sim.getPreset().assist;
  input.setSteeringAssist(assist);
  renderer.setGraphics(settings.graphics);
  renderer.resetVisuals(sim.getSnapshot());
  if (!hooks.blocked()) renderer.beginLaunch(sim.getSnapshot());
  const count = sim.getConeCount(),
    positions = new Float32Array(count * 3),
    rotations = new Float32Array(count * 4);
  const tick = () => {
    if (hooks.blocked()) return;
    input.advanceTick(raw, sim.getSnapshot());
    renderer.launch.onInput(raw);
    hooks.step(raw);
  };
  let stopped = false,
    request = 0;
  function frame(now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const t0 = performance.now();
    let alpha = 1;
    if (!paused && !hooks.blocked()) {
      input.readInto(raw, dt);
      renderer.launch.onInput(raw);
      alpha = sim.loop.advance(dt, tick);
    }
    hooks.challenge?.capture();
    const refresh = !paused && (!stopped || !hooks.blocked()) && hooks.settle?.();
    const still = paused || hooks.blocked();
    if (still && !stopped) input.suspend();
    if (renderer.spectator && renderer.view.rear) lookBack(renderer, settings.language, false);
    const snap = sim.getSnapshot();
    if (!stopped || !still) {
      const physicsMs = performance.now() - t0;
      sim.syncConePoses(positions, rotations);
      const city = hooks.city?.();
      renderer.renderFrame(
        snap,
        alpha,
        dt,
        dt * 1000,
        physicsMs,
        positions,
        rotations,
        count,
        city,
      );
      audio.update(snap, still, hooks.competitors ?? city?.npcs);
      if (still || refresh || now - lastHUD >= 50) {
        lastHUD = now;
        hooks.draw(paused);
      }
    }
    stopped = still;
    request = requestAnimationFrame(frame);
  }
  window.addEventListener('blur', pause);
  const resize = () => {
    stopped = false;
  };
  window.addEventListener('resize', resize);
  if (hooks.challenge) hooks.challenge.refresh = resize;
  request = requestAnimationFrame(frame);
  function dispose() {
    dismissView();
    cancelAnimationFrame(request);
    if (hooks.challenge) {
      hooks.challenge.capture();
      delete hooks.challenge.refresh;
    }
    window.removeEventListener('resize', resize);
    window.removeEventListener('blur', pause);
    input.suspend();
    input.dispose();
    audio.dispose();
    renderer.dispose();
    sim.dispose();
  }
  return {
    restart,
    toggleView: () => camera('cycle'),
    toggle,
    resume: () => {
      if (paused) toggle();
    },
    input,
    dispose,
    toggleMute,
    setMusicVolume,
    musicFailed: () => audio.musicFailed,
    isMuted: () => audio.isMuted(),
    startForController: () => audio.startForController(),
    enableAudio: () => audio.unlock(),
  };
}
