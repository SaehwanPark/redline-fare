import * as THREE from 'three';
import type { RendererController } from '../../../src/renderer';

// Repeat the identical render. Keep depth tests and the scene in place.
// Use bright magenta for the driver including wheels and green for the wing.
export function pixels(r: RendererController, road: number) {
  const { vehicle, scene } = r['built'];
  const target = r['renderer'];
  const camera = r['cameraRig'].camera;
  const live = new Map<THREE.Mesh, THREE.Mesh['material']>();
  const surface = (color: number) =>
    new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false });
  const car = surface(0xff00ff),
    wing = surface(0x00ff00);
  const canvas = document.createElement('canvas');
  const width = (canvas.width = innerWidth),
    height = (canvas.height = innerHeight);
  const ctx = canvas.getContext('2d')!;
  function paint(group: THREE.Object3D) {
    group.traverseVisible((o) => {
      if (o instanceof THREE.Mesh) {
        live.set(o, o.material);
        o.material = o === vehicle.wing ? wing : car;
      }
    });
  }
  paint(vehicle.root);
  for (const pivot of vehicle.wheelPivots) paint(pivot);
  try {
    target.render(scene, camera);
    ctx.drawImage(target.domElement, 0, 0, width, height);
    const mask = ctx.getImageData(0, 0, width, height);
    const d = mask.data;
    let min = width,
      max = -1,
      top = height,
      bottom = -1,
      area = 0,
      center = 0,
      tail = 0,
      wingY = 0;
    for (let i = 0; i < d.length; i += 4) {
      const x = (i / 4) % width,
        y = Math.floor(i / 4 / width);
      const a = d[i]!,
        b = d[i + 1]!,
        c = d[i + 2]!;
      const own = a > 210 && b < 100 && c > 190;
      const vane = !!vehicle.wing && a < 175 && b > 200 && c < 130;
      d[i] = own ? 255 : 0;
      d[i + 1] = vane ? 255 : 0;
      d[i + 2] = own || vane ? 255 : 0;
      if (!own && !vane) continue;
      if (vane) {
        tail++;
        wingY = Math.max(wingY, y);
      }
      area++;
      if (x >= width * 0.4 && x < width * 0.6 && y >= road * 0.34 && y < road * 0.55) center++;
      min = Math.min(min, x);
      max = Math.max(max, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (!area) throw Error('Empty player');
    ctx.putImageData(mask, 0, 0);
    const span = max - min + 1;
    return {
      mask: canvas.toDataURL().split(',')[1]!,
      data: {
        min,
        max,
        top,
        bottom,
        span,
        percent: (span * 100) / width,
        area,
        center,
        road,
        gap: road - 1 - bottom,
        tail,
        wingGap: tail ? road - 1 - wingY : null,
      },
    };
  } finally {
    for (const [o, m] of live) o.material = m;
    car.dispose();
    wing.dispose();
    target.render(scene, camera);
  }
}
