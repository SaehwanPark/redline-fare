import { guideCores, guideMask, guideRegions } from './guide-mask';
import { rearIntensity } from '../../src/renderer/vehicle-rig';
import type { RendererController } from '../../src/renderer/renderer-controller';
import * as THREE from 'three';

// Same transforms, instance buffers and material state. Rerender only after
// the screenshot so the diagnostic passes cannot contaminate timing or DRS.
export function lightProbe(get: () => RendererController) {
  return () => {
    const active = get();
    const { scene, sunLight: sun, vehicle } = active['built'];
    const { camera } = active['cameraRig'];
    const backend = active['renderer'];
    const lights: string[] = [];
    scene.traverseVisible((o) => {
      if (o instanceof THREE.Light) lights.push(o.type);
    });
    const paint = () => {
      // Three resets draw counters per animation frame and caches a shadow
      // pass per camera. Count one submission and force an independent pass.
      const calls = backend.getDrawCalls(),
        triangles = backend.getTriangles();
      backend.render(scene, camera.clone());
      return {
        calls: backend.getDrawCalls() - calls,
        triangles: backend.getTriangles() - triangles,
      };
    };
    const canvas = document.createElement('canvas');
    canvas.width = backend.domElement.width;
    canvas.height = backend.domElement.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    // Each readback must replace the prior frame, even where the 3D
    // canvas has partial alpha along antialiased geometry.
    ctx.globalCompositeOperation = 'copy';
    const pixels = () => {
      ctx.drawImage(backend.domElement, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const diff = (original: Uint8ClampedArray) => {
      const other = pixels();
      let changed = 0,
        peak = 0,
        sum = 0;
      for (let i = 0; i < other.length; i += 4) {
        const d =
          Math.abs(
            54 * (other[i]! - original[i]!) +
              183 * (other[i + 1]! - original[i + 1]!) +
              19 * (other[i + 2]! - original[i + 2]!),
          ) / 256;
        peak = Math.max(d, peak);
        if (d >= 8) changed++;
        sum += d;
      }
      return { changed, peak, sum };
    };
    const shadow = sun.castShadow;
    const baseline = paint();
    const normal = pixels();
    // With an opaque sky behind the leaves, partial canvas alpha means
    // that coverage was applied twice, including by the page compositor.
    let partialAlpha = 0;
    for (let i = 3; i < normal.length; i += 4) if (normal[i] !== 255) partialAlpha++;
    paint();
    const repeat = diff(normal);
    if (repeat.changed) throw Error('Unstable light reference ' + JSON.stringify(repeat));
    const beam = active['headlights'];
    const pools = active['lights']?.['mesh'];
    const hidden = () => {
      const noShadow = paint();
      return { noShadow, shadowDelta: diff(normal) };
    };
    const solo = (o: THREE.Object3D | undefined) => {
      if (!o?.visible) return null;
      o.visible = false;
      try {
        const off = paint();
        return { off, ...diff(normal) };
      } finally {
        o.visible = true;
      }
    };
    // Keep the set of active lights constant across the two brake draws.
    // Changing it forces a new shader and can reuse the first intensity
    // once when the camera is cloned several times in the same RAF.
    const intensity = vehicle.brakeMat.emissiveIntensity;
    let brake;
    try {
      vehicle.brakeMat.emissiveIntensity = rearIntensity(true, active['glow']);
      paint();
      const on = pixels();
      vehicle.brakeMat.emissiveIntensity = rearIntensity(false, active['glow']);
      paint();
      brake = diff(on);
    } finally {
      vehicle.brakeMat.emissiveIntensity = intensity;
      paint();
    }
    const accent = scene.getObjectByName('Waiting passenger');
    const human = solo(accent);
    const headlights = solo(beam ?? pools);
    const ghost = solo(active['ghostCar']?.mesh);
    const guide = guideMask(active, normal, () => {
      paint();
      return pixels();
    });
    try {
      sun.castShadow = false;
      return {
        backend: backend.backendName,
        lights,
        baseline,
        guide,
        regions: guideRegions(active),
        cores: guideCores(active),
        size: [canvas.width, canvas.height],
        partialAlpha,
        repeat,
        ...hidden(),
        map: shadow ? sun.shadow.mapSize.toArray() : null,
        headlights,
        brake,
        human,
        ghost,
      };
    } finally {
      sun.castShadow = shadow;
      paint();
    }
  };
}
declare global {
  interface Window {
    artLights: ReturnType<typeof lightProbe>;
  }
}
