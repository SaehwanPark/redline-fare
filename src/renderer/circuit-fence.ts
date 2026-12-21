import type { MeshBatch, Point } from './mesh-batch';
import type { historicPaddock } from './circuit-historic';
import { edge } from '../shared/circuit/ribbon';
import { pitStraight, fitsFence } from './circuit-barrier';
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
  ctx.lineWidth = 1.9;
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
    const h = pitStraight(track, i) ? 5.3 : 2.87;
    for (const side of [-1, 1]) {
      if (!fitsFence(track, i, side)) continue;
      const r = edge(a, side * 4),
        t = edge(b, side * 4);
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
  batches.add(geo, 3);
  scene.add(new THREE.Mesh(geo, mat));
  resources.push(geo, mat, tex);
}

// Keep the complete marker, including its support, behind the collider.
// On a widening runoff the track tangent is not the guardrail tangent.
export function fenceHardware(
  track: Track,
  batch: MeshBatch,
  box: Parameters<typeof historicPaddock>[1],
) {
  const points = track.points;
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length]!;
    for (const side of [-1, 1]) {
      if (!fitsFence(track, i, side)) continue;
      const w = edge(a, side * 4),
        u = edge(b, side * 4);
      if (track.id === 'south') {
        if (i % 2 === 0) {
          box(a, 0x503c2a, w + side * 0.16, 0.7, 0, 0.17, 1.64, 0.22);
          box(a, 0xe6e0ce, w + side * 0.16, 1.43, 0, 0.19, 0.24, 0.23);
          box(a, 0x282220, w + side * 0.16, 1.265, 0, 0.2, 0.067, 0.25);
        }
        continue;
      }
      const high = pitStraight(track, i);
      if (i % 2 === 0) {
        const start = offset(a, w, 0),
          end = offset(b, u, 0);
        const dx = end[0] - start[0],
          dy = end[1] - start[1],
          dz = end[2] - start[2];
        const length = Math.hypot(dx, dz);
        const at = (d: number, h: number, depth: number): Point => {
          const t = d / length,
            r = (side * depth) / length;
          return [start[0] + dx * t - dz * r, start[1] + dy * t + h, start[2] + dz * t + dx * r];
        };
        const y = high ? 5.4 : 2.96;
        const face = (tint: number, h: number, height: number, width: number, depth: number) => {
          batch.quad(
            tint,
            at(0.15 - width, h, depth),
            at(0.15 - width, h + height, depth),
            at(0.15 + width, h + height, depth),
            at(0.15 + width, h, depth),
          );
        };
        face(0x88969b, 1.15, y - 1.15, 0.063, 0.093);
        batch.quad(
          0x43505a,
          at(0.087, 1.15, 0.093),
          at(0.087, y, 0.093),
          at(0.087, y, 0.22),
          at(0.087, 1.15, 0.22),
        );
        face(0x2b363c, 1.18, 0.46, 0.097, 0.061);
        face(side < 0 ? 0xf7ad2a : 0xf7eee1, 1.25, 0.303, 0.069, 0.047);
        face(0xf6f7e5, 1.565, 0.025, 0.082, 0.041);
      }
      for (const y of high ? [1.4, 2.4, 3.4, 4.4, 5.3] : [1.4, 2.85]) {
        batch.quad(
          0x818992,
          offset(a, w, y),
          offset(b, u, y),
          offset(b, u, y + 0.037),
          offset(a, w, y + 0.037),
        );
      }
      batch.quad(
        0x9ca3a5,
        offset(a, w, 1.18),
        offset(b, u, 1.18),
        offset(b, u + side * 0.27, 1.18),
        offset(a, w + side * 0.27, 1.18),
      );
    }
  }
}
