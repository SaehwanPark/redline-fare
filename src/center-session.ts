import { ProceduralAudioEngine } from './audio';
import type { HeadlessSimulation } from './core';
import { InputAdapter, type InputAdapterCallbacks } from './input/input-adapter';
import type { RendererController, CityRenderInput } from './renderer';
import type { DriverSettings } from './shared/driver-settings';
import type { RawInputFrame } from './shared/types';

export interface SessionHooks {
  sim: HeadlessSimulation;
  renderer: RendererController;
  step(input: Readonly<RawInputFrame>): void;
  blocked(): boolean;
  draw(paused: boolean): void;
  restart(): void;
  exit?(): void;
  menu?(event: KeyboardEvent): boolean;
  controls?: InputAdapterCallbacks;
  city?(): CityRenderInput;
}

export function runCenter(settings: DriverSettings, hooks: SessionHooks) {
  const { sim, renderer } = hooks;
  const audio = new ProceduralAudioEngine();
  audio.setMuted(settings.muted);
  audio.setMix(settings.mix);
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
  const input = new InputAdapter(renderer.getDomElement(), {
    onToggleAudioMute: () => audio.setMuted(!audio.isMuted()),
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
    if (hooks.blocked()) return;
    paused = !paused;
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
    renderer.resetVisuals(sim.getSnapshot());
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
  const count = sim.getConeCount(),
    positions = new Float32Array(count * 3),
    rotations = new Float32Array(count * 4);
  const tick = () => {
    if (hooks.blocked()) return;
    input.advanceTick(raw, sim.getSnapshot());
    hooks.step(raw);
  };
  let stopped = false,
    request = 0;
  let buttons = 0;
  function frame(now: number) {
    if (hooks.exit) {
      const pad = input.readActiveGamepad();
      const pressed =
        (pad?.buttons[9]?.pressed ? 1 : 0) |
        (pad?.buttons[3]?.pressed ? 2 : 0) |
        (pad?.buttons[8]?.pressed ? 4 : 0);
      const edge = pressed & ~buttons;
      buttons = pressed;
      if (edge & 4) {
        hooks.exit();
        return;
      }
      if (edge & 2) restart();
      else if (edge & 1) toggle();
    }
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const t0 = performance.now();
    let alpha = 1;
    if (!paused && !hooks.blocked()) {
      input.readInto(raw, dt);
      alpha = sim.loop.advance(dt, tick);
    }
    const still = paused || hooks.blocked();
    if (still && !stopped) input.suspend();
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
      audio.update(snap, still, city?.npcs);
      if (still || now - lastHUD >= 50) {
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
  request = requestAnimationFrame(frame);
  function dispose() {
    cancelAnimationFrame(request);
    window.removeEventListener('resize', resize);
    window.removeEventListener('blur', pause);
    input.suspend();
    input.dispose();
    audio.dispose();
    renderer.dispose();
    sim.dispose();
  }
  return { restart, toggle, input, dispose };
}
