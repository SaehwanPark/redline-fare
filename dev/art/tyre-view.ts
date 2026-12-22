import type { Mesh } from 'three';
import type { CitySimulation } from '../../src/core';
import type { RendererController } from '../../src/renderer';

declare global {
  interface Window {
    zipRenderer?: RendererController;
    zipStart: (city: CitySimulation, options: Parameters<CitySimulation['spawnCall']>[0]) => void;
    stanceCity?: CitySimulation;
  }
}

// This function executes in the local ZIP page after an untouched screenshot.
// A fresh side camera exposes both contact patches. The car and simulation
// stay where the game placed them, even when the title freezes at tick zero.
export function wheelView() {
  const ctrl = window.zipRenderer!,
    city = window.stanceCity!;
  const sim = city.sim,
    state = sim.getSnapshot(),
    preset = sim.getPreset();
  const rd = ctrl['renderer'],
    scene = ctrl['built'].scene,
    cam = ctrl['cameraRig'].camera;
  const rig = ctrl['built'].vehicle,
    patch = rig.tyreShadows,
    root = rig.root;
  const render = {
    backend: rd.backendName,
    calls: rd.getDrawCalls(),
    scale: ctrl['drs'].getScale(),
  };
  const shadow = patch.geometry.getAttribute('position');
  const positions = rig.wheelPivots.map((pivot, i) => {
    const wheel = rig.wheelSpinners[i]!.children[0]! as Mesh;
    const pos = wheel.geometry.getAttribute('position');
    let lowest = Infinity;
    const point = root.position.clone();
    for (let k = 0; k < pos.count; k++)
      lowest = Math.min(
        lowest,
        point.fromBufferAttribute(pos, k).applyMatrix4(wheel.matrixWorld).y,
      );
    const contact = pivot.position.clone();
    contact.y -= preset.wheelRadiusM;
    const corners =
      patch.visible && patch.geometry.drawRange.count >= 6 * (i + 1)
        ? [0, 1, 2, 3].map((k) => point.fromBufferAttribute(shadow, i * 4 + k).toArray())
        : [];
    return { contact: contact.toArray(), lowest, corners };
  });
  const capture = document.createElement('canvas');
  const w = (capture.width = rd.domElement.width),
    h = (capture.height = rd.domElement.height);
  if (w !== 1280 || h !== 720) throw Error('Unexpected view size');
  const ctx = capture.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  const sides = [-1, 1].map((sign) => {
    const eye = cam.clone();
    eye.fov = 40;
    eye.position
      .set(5.38 * sign, 0, 0)
      .applyQuaternion(root.quaternion)
      .add(root.position);
    eye.position.y = 0.85;
    eye.lookAt(root.position.x, 0.46, root.position.z);
    eye.updateProjectionMatrix();
    const surface = {
      shoot() {
        rd.render(scene, eye);
        ctx.drawImage(rd.domElement, 0, 0);
        return ctx.getImageData(0, 0, w, h).data;
      },
    };
    // Prime the diagnostic side camera at this exact tick, before
    // differencing the two shadow states. The game screenshot has
    // already been saved, and the car and simulation remain untouched.
    rd.render(scene, eye);
    const a = surface.shoot();
    const png = capture.toDataURL().split(',')[1]!;
    const refs = positions.map(({ contact }) => {
      const p = root.position.clone().fromArray(contact).project(eye);
      return [Math.round(((1 + p.x) * w) / 2), Math.round(((1 - p.y) * h) / 2)];
    });
    const keep = patch.visible;
    let b;
    try {
      patch.visible = false;
      b = surface.shoot();
    } finally {
      patch.visible = keep;
    }
    const repeat = surface.shoot();
    let peak = 0;
    const changes = [];
    for (let j = 0; j < a.length; j += 4) {
      const first = 54 * a[j]! + 183 * a[j + 1]! + 19 * a[j + 2]!;
      const next = 54 * repeat[j]! + 183 * repeat[j + 1]! + 19 * repeat[j + 2]!;
      peak = Math.max(peak, Math.abs(first - next) / 256);
      if (54 * b[j]! + 183 * b[j + 1]! + 19 * b[j + 2]! !== first)
        changes.push([j / 4, a[j]!, a[j + 1]!, a[j + 2]!, b[j]!, b[j + 1]!, b[j + 2]!]);
    }
    return { sign, refs, changes, peak, png };
  });
  rd.render(scene, cam);
  return {
    render,
    physics: {
      tick: state.tick,
      car: preset.id,
      radius: preset.wheelRadiusM,
      body: state.position,
      rotation: state.rotation,
      contacts: state.wheels,
    },
    pose: {
      car: root.position.toArray(),
      rotation: root.quaternion.toArray(),
      camera: cam.matrixWorld.toArray(),
      projection: cam.projectionMatrix.toArray(),
    },
    positions,
    sides,
  };
}
