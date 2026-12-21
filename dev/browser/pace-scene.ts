import { Vector3 } from 'three';
import { PHILLY_GRAPH, PHILLY_WORLD_LAYOUT } from '../../src/data/philly-city';
import { RendererController } from '../../src/renderer/renderer-controller';
import { createNpcRenderBuffer } from '../../src/shared';
import { clips, createPaceDriver } from './pace-driver';

async function start() {
  const requested = new URLSearchParams(location.search).get('pace');
  const clip = clips.find((c) => c === requested);
  if (!clip) throw Error('Unknown speed segment');
  const driver = await createPaceDriver(clip);
  const viewport = document.querySelector<HTMLElement>('#canvas-root')!;
  viewport.style.cssText = 'position:fixed;inset:0';
  const renderer = await RendererController.create(
    viewport,
    PHILLY_WORLD_LAYOUT,
    driver.sim.getPreset(),
    PHILLY_GRAPH,
  );
  const surface = renderer.getDomElement();
  if (surface.width !== 1280 || surface.height !== 720)
    throw Error('Unexpected drawing buffer dimensions');
  renderer.resetVisuals(driver.sim.getSnapshot());
  const blank = new Float32Array(0);
  const city = {
    npcs: createNpcRenderBuffer(1),
    guidePoints: [],
    troubles: [],
    curbZone: { active: false, purpose: null, x: 0, z: 0, yawRad: 0, widthM: 0, lengthM: 0 },
    timeOfDay: 'midday' as const,
    nav3dEnabled: false,
  };
  const render = () =>
    renderer.renderFrame(driver.sim.getSnapshot(), 1, 1 / 60, 1000 / 60, 0, blank, blank, 0, city);
  driver.prepare(render);
  window.addEventListener(
    'pagehide',
    () => {
      renderer.dispose();
      driver.sim.dispose();
    },
    { once: true },
  );
  if (new URLSearchParams(location.search).has('stills')) {
    const camera = renderer['cameraRig'].camera;
    const v = driver.sim.getSnapshot();
    const p = driver.path;
    const side = Math.cos(p.yaw);
    const back = Math.sin(p.yaw);
    let frame = 0;
    window.measurePace = async (until: number) => {
      // Fixed 120 Hz input, including all intervening camera updates. Project
      // a point next to the road at two instants 1/60 s apart, in CSS pixels.
      const xyz = new Vector3();
      const poses: number[] = [];
      do {
        if (frame >= p.frames) throw Error('Beyond measured segment');
        if (frame % 8 === 0 || frame === until) await new Promise(requestAnimationFrame);
        xyz.set(v.position.x + 6 * side - 12 * back, 0, v.position.z - 6 * back - 12 * side);
        const x = xyz.clone().project(camera).x;
        const state = driver.next();
        const stats = render();
        if (stats.drsScale !== 1) throw Error('Unexpected DRS');
        poses.push(
          state.tick,
          v.position.x,
          v.position.y,
          v.position.z,
          v.rotation.x,
          v.rotation.y,
          v.rotation.z,
          v.rotation.w,
          v.speedKmh,
        );
        if (frame++ === until)
          return {
            state,
            poses,
            backend: stats.backendName,
            calls: stats.drawCalls,
            fov: camera.fov,
            eye: camera.position.toArray(),
            distance: Math.hypot(camera.position.x - state.x, camera.position.z - state.z),
            flow: 640 * (xyz.project(camera).x - x),
          };
      } while (frame <= until);
      throw Error('Non-monotone frame');
    };
  }
  return () => {
    const data = driver.next();
    const stats = render();
    return {
      ...data,
      calls: stats.drawCalls,
      scale: stats.drsScale,
      backend: stats.backendName,
      image: renderer.getDomElement().toDataURL('image/png').split(',')[1]!,
    };
  };
}
declare global {
  interface Window {
    measurePace: (frame: number) => Promise<{
      state: ReturnType<Awaited<ReturnType<typeof createPaceDriver>>['next']>;
      poses: number[];
      backend: string;
      calls: number;
      fov: number;
      eye: number[];
      distance: number;
      flow: number;
    }>;
    capturePace: Awaited<ReturnType<typeof start>>;
  }
}
window.capturePace = await start();
