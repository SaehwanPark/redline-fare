import * as THREE from 'three';
import type { Track } from '../shared/circuit/track';
import type { CircuitBatches } from './circuit-batches';
import type { Disposable } from './mesh-batch';
import { SeededRng } from '../shared/math';
import { offset } from './circuit-landscape';

// Faded rubber between the braking zone and the apex. Current skids are
// drawn separately by the wheel-contact pool. Neither changes the grip model.
export function rubberTraces(
  track: Track,
  scene: THREE.Scene,
  resources: Disposable[],
  batches: CircuitBatches,
) {
  const p = track.points,
    n = p.length;
  const bend = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const before = p[(i + n - 6) % n]!,
      after = p[(i + 6) % n]!;
    bend[i] = before.rx * after.rz - before.rz * after.rx;
  }
  const pos: number[] = [],
    rgba: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = p[i % n]!,
      turn = bend[i % n]!,
      approach = bend[(i + 18) % n]!,
      exit = bend[(i + n - 14) % n]!;
    const amplitude = Math.min(
      1,
      Math.max(0, Math.abs(turn) * 1.35 + Math.abs(approach) * 0.73 + Math.abs(exit) * 0.35 - 0.07),
    );
    const line = Math.tanh(1.5 * turn - 0.71 * approach - 0.45 * exit);
    const r = line * (Math.min(a.left, a.right) - 2.4);
    const v = ((i === n ? track.length : a.s) / track.length) * Math.round(track.length / 31);
    const fade = (a.concrete ? 0.28 : 0.19) * amplitude;
    for (let j = 0; j < 2; j++) {
      pos.push(...offset(a, r + (j ? 2.3 : -2.3), 0.012));
      rgba.push(1, 1, 1, fade);
      uv.push(j, v);
    }
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext('2d')!,
    rng = new SeededRng(5436);
  for (let i = 0; i < 1700; i++) {
    const sign = i % 2 ? 1 : -1;
    const x = 128 + 42 * sign + rng.range(-29, 29) + rng.range(-22, 22) + rng.range(-24, 24);
    const y = rng.range(0, 512),
      h = rng.range(3, 190),
      w = rng.range(0.5, 3);
    g.fillStyle = i % 3 ? '#18171f17' : '#13172024';
    g.fillRect(x, y, w, h);
    if (y + h > 512) g.fillRect(x, y - 512, w, h);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapT = THREE.RepeatWrapping;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  batches.add(geo, 2);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -2;
  scene.add(mesh);
  resources.push(geo, texture, mat);
}
