import * as THREE from 'three';
import type { RendererController } from '../../src/renderer/renderer-controller';

// Two flat colours identify the visible player and opponents after depth testing.
export function mask(renderer: RendererController) {
  const { scene, vehicle } = renderer['built'];
  const camera = renderer['cameraRig'].camera;
  const previous = new Map<THREE.Mesh, THREE.Mesh['material']>();
  const player = new THREE.MeshBasicMaterial({
    color: 0xff00ff,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const rival = new THREE.MeshBasicMaterial({
    color: 0x00ff00,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  function paint(group: THREE.Object3D, mat: THREE.Material) {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        previous.set(o, o.material);
        o.material = mat;
      }
    });
  }
  paint(vehicle.root, player);
  if (renderer.view.cabin?.group.visible) paint(renderer.view.cabin.group, player);
  for (const r of renderer['rivals']) paint(r['chassis'], rival);
  try {
    renderer['renderer'].render(scene, camera);
    const c = document.createElement('canvas');
    c.width = innerWidth;
    c.height = innerHeight;
    const ctx = c.getContext('2d')!;
    const canvas = renderer.getDomElement();
    const rect = canvas.getBoundingClientRect();
    ctx.drawImage(canvas, rect.left, rect.top, rect.width, rect.height);
    const raw = ctx.getImageData(0, 0, c.width, c.height);
    const d = raw.data;
    for (let i = 0; i < d.length; i += 4) {
      const own = d[i]! > 210 && d[i + 1]! < 100 && d[i + 2]! > 190;
      const other = d[i]! < 175 && d[i + 1]! > 200 && d[i + 2]! < 130;
      d[i] = d[i + 2] = own ? 255 : 0;
      d[i + 1] = other ? 255 : 0;
    }
    ctx.putImageData(raw, 0, 0);
    return c.toDataURL();
  } finally {
    for (const [o, mat] of previous) o.material = mat;
    player.dispose();
    rival.dispose();
  }
}
