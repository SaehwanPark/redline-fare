import { streetVisibility } from './street-submissions';
import { Mesh, PlaneGeometry } from 'three';
import type { RendererController } from '../../src/renderer/renderer-controller';

// The light test has restored the original exposure. Revisit the same
// camera without ticking the simulation or submitting another HUD frame.
export function boardingLayers(active: RendererController) {
  const { scene } = active['built'];
  const camera = active['cameraRig'].camera;
  const renderer = active['renderer'];
  const hall = scene.getObjectByName('independence_hall clock')?.parent;
  if (!hall?.visible) throw Error('No Independence Hall in the pickup scene');
  const floors = scene.children.filter(
    (object) =>
      object.visible &&
      object instanceof Mesh &&
      object.geometry instanceof PlaneGeometry &&
      object.geometry.parameters.width === 2000 &&
      object.geometry.parameters.height === 2000,
  );
  if (floors.length !== 1) throw Error('Expected the full city floor');
  const floor = floors[0]!;
  const human = scene.getObjectByName('Waiting passenger');
  const canvas = document.createElement('canvas');
  const image = renderer.domElement;
  if (image.width !== 1280 || image.height !== 720) throw Error('Expected the full boarding frame');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const draw = () => {
    renderer.render(scene, camera.clone());
    ctx.drawImage(image, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1]!;
  };
  const full = draw();
  const flags = streetVisibility(null, active);
  let street;
  try {
    street = draw();
  } finally {
    streetVisibility(flags, active);
  }
  const visible = human?.visible;
  let passenger;
  try {
    if (human) human.visible = false;
    passenger = draw();
  } finally {
    if (human) human.visible = visible!;
  }
  let background;
  try {
    hall.visible = false;
    background = draw();
  } finally {
    hall.visible = true;
  }
  let ground;
  try {
    floor.visible = false;
    ground = draw();
  } finally {
    floor.visible = true;
  }
  return { full, street, passenger, background, ground, restored: draw() };
}

// Keep the camera, input, exposure and atlas fixed while drawing each
// layer independently at the two observed pickup locations.
export async function pickupPixels(active: RendererController, tick: number) {
  const { scene } = active['built'];
  const camera = active['cameraRig'].camera;
  const backend = active['renderer'];
  const image = backend.domElement;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  if (image.width !== 1280 || image.height !== 720) throw Error('Different pickup viewport');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const points =
    tick === 410
      ? ([
          [555, 275],
          [566, 276],
          [1154, 332],
        ] as const)
      : ([
          [561, 278],
          [562, 278],
          [563, 278],
        ] as const);
  const measure = async (visibility: boolean[] | null, length: number) => {
    streetVisibility(visibility, active);
    const samples = [];
    for (let i = 0; i < length; i++) {
      await new Promise(window.nativeFrame!);
      backend.render(scene, camera.clone());
      ctx.drawImage(image, 0, 0);
      samples.push(points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)));
    }
    return samples;
  };
  const original = streetVisibility(null, active);
  try {
    const before = await measure(original, 120);
    const layers = [];
    for (let index = 0; index < original.length; index++) {
      const visible = [...original];
      visible[index] = false;
      layers.push(await measure(visible, 12));
    }
    const street = await measure(null, 120);
    const restored = await measure(original, 120);
    return { points, original, before, layers, street, restored };
  } finally {
    streetVisibility(original, active);
  }
}
