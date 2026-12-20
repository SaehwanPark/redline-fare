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
    capturePace: Awaited<ReturnType<typeof start>>;
  }
}
window.capturePace = await start();
