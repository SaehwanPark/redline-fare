import * as THREE from 'three';
import type { Track } from '../shared/circuit/track';
import type { Disposable } from './mesh-batch';
import type { CircuitBatches } from './circuit-batches';
import { offset } from './circuit-landscape';

// Diamond mesh fades into the permanent tension wires as its lines become sub-pixel.
export function catchFence(
  track: Track,
  scene: THREE.Scene,
  resources: Disposable[],
  batches: CircuitBatches,
) {
  if (track.id === 'south') return;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#586575';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let k = -128; k <= 256; k += 32) {
    ctx.moveTo(k, 0);
    ctx.lineTo(k + 128, 128);
    ctx.moveTo(k, 0);
    ctx.lineTo(k - 128, 128);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.64,
    alphaTest: 0.12,
    depthWrite: false,
    forceSinglePass: true,
  });
  const geo = new THREE.BufferGeometry();
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const p = track.points;
  const repeats = Math.round(track.length / 0.77);
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!,
      b = p[(i + 1) % p.length]!;
    const h = track.id === 'gp' && (i < 155 || i > p.length - 58) ? 5.3 : 2.87;
    for (const side of [-1, 1]) {
      const r = side * ((side > 0 ? a.right : a.left) + a.runoff);
      const t = side * ((side > 0 ? b.right : b.left) + b.runoff);
      const k = pos.length / 3,
        u = (a.s / track.length) * repeats,
        v = ((b.s || track.length) / track.length) * repeats;
      pos.push(
        ...offset(a, r, 1.15),
        ...offset(b, t, 1.15),
        ...offset(a, r, h),
        ...offset(b, t, h),
      );
      uv.push(u, 0, v, 0, u, (h - 1.15) / 0.77, v, (h - 1.15) / 0.77);
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  batches.add(geo, 1);
  scene.add(new THREE.Mesh(geo, mat));
  resources.push(geo, mat, tex);
}
