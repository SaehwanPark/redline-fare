import * as THREE from 'three';
import { MeshBatch } from '../../src/renderer/mesh-batch';
import { offset } from '../../src/renderer/circuit-location';
import type { RendererController } from '../../src/renderer/renderer-controller';
import type { Track } from '../../src/shared/circuit/track';

// A dark 30-section roof over a straight. Both walls sit beyond the existing
// steel. The fixed stress fixture and all its measurements live in dev only.
function tunnel(track: Track) {
  const batch = new MeshBatch();
  for (let i = 5925; i < 5955; i++) {
    const a = track.points[i]!,
      b = track.points[i + 1]!;
    const r = 10.7,
      h = 6.3;
    batch.quad(0x171b21, offset(a, -r, h), offset(a, r, h), offset(b, r, h), offset(b, -r, h));
    for (const side of [-1, 1]) {
      const x = side * r;
      batch.quad(0x454447, offset(a, x, -1), offset(a, x, h), offset(b, x, h), offset(b, x, -1));
      const y = h - 0.09;
      if (i % 3 === 0)
        batch.quad(
          0xeee0ba,
          offset(a, x * 0.69, y),
          offset(a, x * 0.63, y),
          offset(b, x * 0.63, y),
          offset(b, x * 0.69, y),
        );
    }
  }
  const obj = new THREE.Mesh(
    batch.build(),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  );
  obj.castShadow = true;
  obj.receiveShadow = true;
  return obj;
}

export function portalProbe(renderer: RendererController) {
  const { scene } = renderer['built'],
    road = renderer['road']!;
  if (road.track.id === 'north') scene.add(tunnel(road.track));
  const camera = renderer['cameraRig'].camera;
  const backend = renderer['renderer'];
  const guide = renderer['marks']!['mesh'];
  const canvas = document.createElement('canvas');
  const w = (canvas.width = 1280),
    h = (canvas.height = 720);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  // Each readback must replace the prior frame, even where the 3D
  // canvas has partial alpha along antialiased geometry.
  ctx.globalCompositeOperation = 'copy';
  const paint = () => {
    backend.render(scene, camera.clone());
    ctx.drawImage(backend.domElement, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  };
  window.artPortal = () => {
    if (!guide.visible || backend.domElement.width !== w) throw Error('Portal guide or DRS');
    const point = road.track.points[road.index + 5]!;
    const v = new THREE.Vector3().copy(point).project(camera);
    const x = Math.round(((1 + v.x) * w) / 2),
      y = Math.round(((1 - v.y) * h) / 2);
    if (x < 76 || x > w - 76 || y < 12 || y > h - 12) throw Error('Lost road in portal');
    const normal = paint();
    const repeat = paint();
    let bare;
    try {
      guide.visible = false;
      bare = paint();
    } finally {
      guide.visible = true;
      backend.render(scene, camera.clone());
    }
    const luma = (d: Uint8ClampedArray, k: number) =>
      (d[k]! * 54 + d[k + 1]! * 183 + d[k + 2]! * 19) / 256;
    const difference: number[] = [],
      roadValues: number[] = [];
    let noise = 0;
    for (let j = 180; j < 530; j++)
      for (let i = 270; i < 1010; i++) {
        const k = (j * w + i) * 4;
        noise = Math.max(noise, Math.abs(luma(normal, k) - luma(repeat, k)));
        const b = luma(bare, k);
        const dy = Math.abs(luma(normal, k) - b);
        if (dy > 1) difference.push(dy);
        if (Math.abs(i - x) < 40 && Math.abs(j - y) < 9) roadValues.push(b);
      }
    if (noise > 1) throw Error('Unstable guide reference ' + noise);
    const quantile = (a: number[], p: number) => a.sort((a, b) => a - b)[Math.floor(p * a.length)]!;
    return {
      xy: [x, y],
      guide: difference.length,
      noise,
      contrast: quantile(difference, 0.9),
      road: quantile(roadValues, 0.5),
      black: roadValues.filter((n) => n < 3).length / roadValues.length,
      clipped: roadValues.filter((n) => n >= 253).length / roadValues.length,
    };
  };
}
declare global {
  interface Window {
    artPortal: () => {
      xy: number[];
      guide: number;
      contrast: number;
      noise: number;
      road: number;
      black: number;
      clipped: number;
    };
  }
}
