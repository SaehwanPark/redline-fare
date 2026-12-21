import { Vector3 } from 'three';
import { HeadlessSimulation } from '../../src/core/simulation';
import { PHILLY_GRAPH, PHILLY_WORLD_LAYOUT as layout } from '../../src/data/philly-city';
import { RendererController } from '../../src/renderer/renderer-controller';
import { createNpcRenderBuffer } from '../../src/shared';
import { makeInput } from '../headless/scenarios';
import { visibility } from './sight';

async function scenario() {
  const sim = await HeadlessSimulation.create({
    layout,
    presetId: 'ff_compact',
    seed: 20261219,
    drivingMode: 'Comfort',
  });
  const z = 149,
    yaw = Math.PI / 2;
  const facade = layout.buildings!.find((b) => b.id === 'b_4_4_0_1')!;
  const front = facade.centerX - facade.halfWidthX;
  const viewport = document.querySelector<HTMLElement>('#canvas-root')!;
  viewport.style.cssText = 'position:fixed;inset:0';
  const renderer = await RendererController.create(viewport, layout, sim.getPreset(), PHILLY_GRAPH);
  if (location.search.includes('unlimited'))
    renderer['built'].clearance.resolve = (_car, _eye, look) => look;
  sim.teleportToPose(5, z, yaw);
  const revision = sim.getPoseRevision();
  const v = sim.getSnapshot();
  renderer.resetVisuals(v);
  const camera = renderer['cameraRig'].camera;
  const blank = new Float32Array(0);
  const target = { name: 'route', x: -5, y: 0.055, z };
  const city = {
    npcs: createNpcRenderBuffer(1),
    guidePoints: [{ x: target.x, z, yawRad: yaw, brakingHint: false }],
    troubles: [],
    curbZone: { active: false, purpose: null, x: 0, z: 0, yawRad: 0, widthM: 0, lengthM: 0 },
    timeOfDay: 'midday' as const,
    nav3dEnabled: true,
  };
  let first = 0;
  const back = makeInput(0, 1, 0, 0, false),
    leave = makeInput(0.82, 0, 0, 0, false);
  window.addEventListener(
    'pagehide',
    () => {
      renderer.dispose();
      sim.dispose();
    },
    { once: true },
  );
  return async (until: number) => {
    const rows = [];
    while (v.tick < until) {
      for (let step = 0; step < 2; step++) {
        sim.step(!first || v.tick - first < 19 ? back : leave);
        if (v.totalCollisions && !first) first = v.tick;
      }
      if (sim.getPoseRevision() !== revision) throw Error('Unexpected reset');
      await new Promise(requestAnimationFrame);
      const stats = renderer.renderFrame(v, 1, 1 / 60, 1000 / 60, 0, blank, blank, 0, city);
      const s = visibility(camera, v, [target]);
      const { x, y, z } = new Vector3().copy(v.position).project(camera);
      const mark = s.targets[0]!;
      rows.push({
        tick: v.tick,
        position: { ...v.position },
        rotation: { ...v.rotation },
        speed: v.forwardSpeedMs,
        impulse: v.lastImpulseNs,
        fov: s.fov,
        eye: s.eye,
        gap: front - camera.position.x,
        car: Math.max(Math.abs(x), Math.abs(y), Math.abs(z)),
        lost: mark.covered + mark.outside,
        calls: stats.drawCalls,
        scale: stats.drsScale,
        backend: stats.backendName,
      });
    }
    return { front, first, rows };
  };
}
declare global {
  interface Window {
    driveToWall: Awaited<ReturnType<typeof scenario>>;
  }
}
window.driveToWall = await scenario();
