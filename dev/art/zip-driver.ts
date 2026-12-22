import type { Mesh, MeshLambertMaterial } from 'three';
import type { CitySimulation } from '../../src/core';
import type { RendererController } from '../../src/renderer';
import type { SessionHooks } from '../../src/center-session';
import type { RawInputFrame, VehicleSnapshot } from '../../src/shared/types';
import type { views } from '../browser/streets-observer';

type Scene = (typeof views)[number] & { populateRamp?: boolean };
type Start = Parameters<CitySimulation['spawnCall']>[0];

declare global {
  interface Window {
    zipRenderer?: RendererController;
    zipSession?: SessionHooks;
    zipStart: (city: CitySimulation, options: Start) => void;
    zipReplay: ReturnType<typeof installReplay>;
  }
}

// Installed by Playwright in a fresh, local test page. The archive contains
// neither the input tape nor the callbacks. The only pose change is the
// initial city fixture, identical to the one used by streets-observer.
export function installReplay(view: Scene | null) {
  let city: CitySimulation | undefined;
  let revision = -1,
    cursor = 0;
  let tape: Float64Array, states: Float64Array;
  let contact = false;
  const { input, sample } = {
    input(): RawInputFrame {
      if (cursor * 9 >= tape.length) throw Error('Unexpected extra step');
      const i = cursor * 9;
      const gear = tape[i + 8];
      if (gear !== 0 && gear !== 1 && gear !== -1) throw Error('Bad gear command');
      return {
        throttle: tape[i]!,
        brake: tape[i + 1]!,
        steer: tape[i + 2]!,
        handbrake: tape[i + 3]!,
        mouseSteerNorm: tape[i + 4]!,
        freelookYaw: tape[i + 5]!,
        freelookPitch: tape[i + 6]!,
        isDigitalSteer: !!tape[i + 7],
        gearShiftRequest: gear,
      };
    },
    // An independent reading of all 32 channels from the shipping simulation.
    sample(s: Readonly<VehicleSnapshot>) {
      const p = s.position,
        q = s.rotation;
      const i = cursor++ * 32;
      if (cursor !== s.tick || (!contact && s.totalCollisions))
        throw Error('Unexpected replay tick ' + s.tick);
      states.set(
        [
          s.tick,
          p.x,
          p.y,
          p.z,
          q.x,
          q.y,
          q.z,
          q.w,
          s.speedMs,
          s.yawRateRadS,
          s.totalCollisions,
          s.lastImpulseNs,
        ],
        i,
      );
      let j = i + 12;
      for (const w of s.wheels) {
        states.set(
          [+w.grounded, w.normalLoadN, w.slipRatio, w.slipAngleRad, w.suspensionLength],
          j,
        );
        j += 5;
      }
    },
  };
  window.zipStart = (simulation, options) => {
    if (!view || city) throw Error('Unexpected new offer');
    city = simulation;
    const anchor = city.roadGraph.anchorById.get(view.origin ?? view.pickup);
    if (!anchor) throw Error('Missing pickup');
    city.setTimeOfDay(view.stage);
    city.setAutoCycleTime(false);
    if (view.approach !== null)
      city.sim.teleportToPose(
        anchor.pos.x - anchor.dirX * view.approach,
        anchor.pos.z - anchor.dirZ * view.approach,
        Math.atan2(-anchor.dirX, -anchor.dirZ),
      );
    // The reference cameras move only the player. A separate C2 control
    // draws the initial traffic around the ramp before tick one.
    if (view.populateRamp) {
      if (view.id !== 'merge' || city.getVehicleSnapshot().tick !== 0)
        throw Error('Unexpected ramp start');
      city.traffic.reset(city.sim.rng, view.stage, anchor.pos.x, anchor.pos.z);
    }
    revision = city.sim.getPoseRevision();
    Object.assign(options, {
      tier: 'standard_vip',
      pickupAnchorId: view.pickup,
      dropoffAnchorId: view.drop,
      autoAccept: true,
    });
    const step = city.step.bind(city);
    city.step = (_, dt) => {
      step(input(), dt);
      sample(simulation.getVehicleSnapshot());
    };
  };
  const replay = {
    ramp() {
      if (!city || !view?.populateRamp) throw Error('Missing ramp experiment');
      return city;
    },
    load(data: string, contactTake = false) {
      contact = contactTake;
      tape = new Float64Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
      if (!tape.length || tape.length % 9) throw Error('Truncated tape');
      states = new Float64Array((tape.length / 9) * 32);
    },
    // Film observers consume the same tape and the same 32-channel recorder.
    street() {
      if (city && city.sim.getPoseRevision() !== revision) throw Error('Unexpected pose change');
      return city;
    },
    async prefix() {
      const digest = await crypto.subtle.digest('SHA-256', states.slice(0, cursor * 32).buffer);
      return Array.from(new Uint8Array(digest));
    },
    advanceCircuit(to: number) {
      const hooks = window.zipSession;
      if (!hooks || view || city || cursor >= to) throw Error('Invalid circuit step');
      while (cursor < to) {
        hooks.step(input());
        sample(hooks.sim.getSnapshot());
      }
    },
    async race() {
      const hooks = window.zipSession;
      if (!hooks || view || city) throw Error('Missing circuit session');
      const { renderer, sim } = hooks;
      const v = sim.getSnapshot();
      const blank = new Float32Array(0);
      // 45 frames to settle the normal chase camera, then the reference frame.
      const first = tape.length / 9 - 92;
      while (cursor < tape.length / 9) {
        if (cursor === first) renderer.resetVisuals(v);
        // Let the browser present the warmup and open a new renderer frame.
        if (cursor === first + 90) {
          await renderer.afterSubmission();
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
        }
        hooks.step(input());
        sample(v);
        if (cursor <= first || (cursor - first) % 2) continue;
        hooks.draw(false);
        renderer.renderFrame(v, 1, 1 / 60, 1000 / 60, 0, blank, blank, 0);
      }
    },
    // Read both the complete GPU surface and the generated source maps
    // after the screenshot, without affecting the measured draw count.
    async coverage() {
      const stage = window.zipSession?.renderer;
      if (!stage) throw Error('No circuit renderer');
      const surface = stage['renderer'];
      const canvas = document.createElement('canvas');
      canvas.width = surface.domElement.width;
      canvas.height = surface.domElement.height;
      const paint = canvas.getContext('2d', { willReadFrequently: true });
      if (!paint) throw Error('Missing readback canvas');
      paint.globalCompositeOperation = 'copy';
      const alpha = [];
      surface.render(stage['built'].scene, stage['cameraRig'].camera.clone());
      paint.drawImage(surface.domElement, 0, 0);
      const data = paint.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) alpha.push((i - 3) / 4);
      const m = new Set<HTMLCanvasElement>();
      stage['built'].scene.traverse((obj) => {
        if (!('isMesh' in obj)) return;
        const mat = (obj as Mesh).material as MeshLambertMaterial;
        if (mat.alphaTest >= 0.3 && mat.map?.image instanceof HTMLCanvasElement)
          m.add(mat.map.image);
      });
      const textures = [];
      for (const image of m) {
        const { width, height } = image;
        const ctx = image.getContext('2d');
        if (!ctx) throw Error('Missing source canvas');
        const bytes = ctx.getImageData(0, 0, width, height).data;
        const samples = Uint8Array.from({ length: width * height }, (_, i) => bytes[4 * i + 3]!);
        const rgba = await crypto.subtle.digest('SHA-256', bytes);
        const mask = await crypto.subtle.digest('SHA-256', samples);
        textures.push({
          width,
          height,
          rgba: Array.from(new Uint8Array(rgba)),
          mask: Array.from(new Uint8Array(mask)),
        });
      }
      return { alpha, textures };
    },
    async read() {
      const renderer = city ? window.zipRenderer : window.zipSession?.renderer;
      const vehicle = city ? city.getVehicleSnapshot() : window.zipSession?.sim.getSnapshot();
      if (!vehicle || !renderer || cursor !== tape.length / 9)
        throw Error('Incomplete replay ' + cursor);
      if (city && city.sim.getPoseRevision() !== revision) throw Error('Unexpected pose change');
      const camera = renderer['cameraRig'].camera;
      const stats = renderer.stats;
      const trajectory = await crypto.subtle.digest('SHA-256', states.buffer as ArrayBuffer);
      return {
        backend: stats.backendName,
        scale: stats.drsScale,
        calls: stats.drawCalls,
        triangles: stats.triangles,
        ...(city
          ? { traffic: JSON.stringify(city.npcRenderBuffer), phase: city.dispatch.getPhase() }
          : {}),
        camera: [camera.fov, ...camera.matrixWorld.elements],
        vehicle,
        trajectory: Array.from(new Uint8Array(trajectory)),
      };
    },
  };
  window.zipReplay = replay;
  return replay;
}

// Keep Three's native animation loop alive to retire the preceding frame.
// Park only runCenter's scheduled integration. The tape drives the same
// session's step, HUD and rendering methods at exactly two ticks per frame.
export function holdCircuit() {
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    const source = Function.prototype.toString.call(cb);
    if (source.includes('.syncConePoses(') && source.includes('.renderFrame(')) return 0;
    return frame(cb);
  };
}
