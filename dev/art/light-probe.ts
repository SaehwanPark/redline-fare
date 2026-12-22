import { boardingLayers, pickupPixels } from './boarding-layers';
import { guideCores, guideMask, guideRegions } from './guide-mask';
import { rearIntensity } from '../../src/renderer/vehicle-rig';
import type { RendererController } from '../../src/renderer/renderer-controller';
import * as THREE from 'three';

// Same transforms, instance buffers and material state. Rerender only after
// the screenshot so the diagnostic passes cannot contaminate timing or DRS.
export function lightProbe(get: () => RendererController) {
  const hallMap = () => {
    const active = get();
    const hall = active['built'].scene.getObjectByName('independence_hall clock')?.parent;
    const wall = hall?.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const map = wall?.material.map;
    if (!map || !(map.image instanceof HTMLCanvasElement)) throw Error('No hall map');
    return map as THREE.Texture<HTMLCanvasElement>;
  };
  window.readHall = () => hallMap().image.toDataURL('image/png').split(',')[1]!;
  window.pickupPixels = (tick) => pickupPixels(get(), tick);
  let textures: HTMLCanvasElement[] = [];
  window.prepareHall = async ({ samples, cpu }) => {
    const source = hallMap().image;
    textures = [source];
    const digests = [];
    for (const data of samples) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      if (image.width !== source.width || image.height !== source.height)
        throw Error('Different hall map extent');
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = cpu
        ? canvas.getContext('2d', { willReadFrequently: true })!
        : canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No hall PNG'))));
      });
      const bytes = cpu
        ? ctx.getImageData(0, 0, image.width, image.height).data
        : await png.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      digests.push(Array.from(hash, (v) => v.toString(16).padStart(2, '0')).join(''));
      textures.push(canvas);
    }
    return digests;
  };
  window.drawHall = (index) => {
    const active = get(),
      map = hallMap(),
      canvas = textures[index];
    if (!canvas) throw Error('Missing hall control');
    map.image = canvas;
    map.needsUpdate = true;
    active['renderer'].render(active['built'].scene, active['cameraRig'].camera.clone());
  };
  return (isolate = false) => {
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
    const layers = isolate ? boardingLayers(active) : undefined;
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
        layers,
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
    readHall: () => string;
    pickupPixels: (tick: number) => ReturnType<typeof pickupPixels>;
    prepareHall: (data: { samples: string[]; cpu: boolean }) => Promise<string[]>;
    drawHall: (index: number) => void;
    artLights: ReturnType<typeof lightProbe>;
  }
}
