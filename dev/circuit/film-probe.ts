import { installLinearFrame } from '../art/linear-frame';
import { portalProbe } from '../art/portal-probe';
import { attachCells } from '../art/cell-probe';
import { trackTargets } from '../art/sight';
import { trace } from '../art/trace';
import type { SessionHooks } from '../../src/center-session';
import type { LapClock } from '../../src/shared/circuit/timing';
import type { CircuitReplay } from '../../src/circuit-replay';
import { DriveSound } from '../../src/audio/drive-sound';
import { Driver } from './driver';

// Render the normal scene and HUD on a fixed film clock. No teleport, speed
// multiplier or camera path. The cut starts after the AI has reached the mark.
export function attach(hooks: SessionHooks, get: () => LapClock, ghost: CircuitReplay | null) {
  const { renderer, sim } = hooks;
  if (location.search.includes('linear')) installLinearFrame(renderer);
  const v = sim.getSnapshot(),
    clock = get(),
    blank = new Float32Array(0);
  const driver = new Driver(clock.track, sim.getPreset(), 71);
  const log = new URLSearchParams(location.search).has('art')
    ? trace(
        () => v,
        () => trackTargets(clock.loc),
      )
    : null;
  const step = () => {
    const input = driver.drive(v, clock.loc);
    hooks.step(input);
    log?.(input);
    if (clock.fault || v.totalCollisions || !v.tick)
      throw Error('Bad take at ' + clock.loc.s + ' ' + clock.fault);
  };
  let audio: OfflineAudioContext;
  let engine: DriveSound;
  let frame = 0;
  const render = () => {
    step();
    step();
    if (frame % 3 === 0) hooks.draw(false);
    return renderer.renderFrame(v, 1, 1 / 60, 1000 / 60, 0, blank, blank, 0);
  };
  const capture = {
    prepare(lap: number, s: number, frames: number) {
      const limit = clock.track.length * 40;
      while (clock.lap < lap || (clock.lap === lap && clock.loc.s < s)) {
        if (v.tick > limit) throw Error('Missed capture mark');
        step();
      }
      if (lap === 2) {
        for (let i = 0; i < 219; i++) {
          const raw = driver.drive(v, clock.loc);
          raw.throttle = 0;
          raw.brake = 0.64;
          hooks.step(raw);
          log?.(raw);
        }
        if (!ghost?.lap) throw Error('Missing personal ghost');
      }
      renderer.resetVisuals(v);
      for (let i = 0; i < 45; i++) render();
      audio = new OfflineAudioContext(2, frames * 800, 48000);
      const master = audio.createGain();
      master.gain.setValueAtTime(0, 0);
      master.gain.linearRampToValueAtTime(0.78, 0.045);
      master.gain.setValueAtTime(0.78, frames / 60 - 0.05);
      master.gain.linearRampToValueAtTime(0, frames / 60);
      master.connect(audio.destination);
      engine = new DriveSound(audio, master, master);
      return { tick: v.tick, lap: clock.lap, s: clock.loc.s, car: sim.getPreset().id };
    },
    advance(s: number) {
      if (clock.loc.s > s) throw Error('Start beyond portal');
      // Integrate every tick and keep the normal follow camera history.
      while (clock.loc.s < s) render();
    },
    still() {
      step();
      hooks.draw(false);
      const stats = renderer.renderFrame(v, 1, 1 / 120, 1000 / 120, 0, blank, blank, 0);
      const cam = renderer['cameraRig'].camera;
      return {
        tick: v.tick,
        s: clock.loc.s,
        speed: v.speedKmh,
        position: { ...v.position },
        camera: [cam.fov, ...cam.matrixWorld.elements],
        backend: stats.backendName,
      };
    },
    next() {
      const stats = render();
      engine.update(v, frame++ / 60);
      return {
        tick: v.tick,
        s: clock.loc.s,
        speed: v.speedKmh,
        lap: clock.lap,
        backend: stats.backendName,
        triangles: stats.triangles,
        ghost: !!ghost?.lap,
        calls: stats.drawCalls,
        scale: stats.drsScale,
      };
    },
    async soundtrack() {
      const sound = await audio.startRendering();
      const data = new Float32Array(sound.length * 2);
      for (let c = 0; c < 2; c++) {
        const channel = sound.getChannelData(c);
        for (let i = 0; i < sound.length; i++) data[i * 2 + c] = channel[i]!;
      }
      const bytes = new Uint8Array(data.buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 16384)
        text += String.fromCharCode(...bytes.subarray(i, i + 16384));
      return btoa(text);
    },
  };
  window.circuitFootage = capture;
  if (location.search.includes('portal')) portalProbe(renderer);
  if (location.search.includes('canopy')) attachCells(hooks);
  return capture;
}

declare global {
  interface Window {
    circuitFootage: ReturnType<typeof attach>;
  }
}
