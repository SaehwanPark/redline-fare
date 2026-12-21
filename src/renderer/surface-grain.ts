import * as THREE from 'three';
import { SeededRng } from '../shared/math';

// Tileable value noise in four independent octaves. Sampling in two different
// coordinate systems keeps surfacing, wear and oil stains from repeating in step.
export function surfaceGrain() {
  const n = 512;
  const bytes = new Uint8Array(n * n * 4);
  const rng = new SeededRng(57119);
  function octave(channel: number, period: number, weight: number) {
    const stride = n / period,
      mask = stride - 1;
    const field = Float32Array.from({ length: stride * stride }, () => rng.next());
    const f = (u: number) => u * u * (3 - 2 * u);
    for (let y = 0; y < n; y++) {
      const i = Math.floor(y / period);
      const ty = f(y / period - i);
      const a = i * stride,
        b = ((i + 1) & mask) * stride;
      for (let x = 0; x < n; x++) {
        const j = Math.floor(x / period),
          k = (j + 1) & mask;
        const tx = f(x / period - j);
        const u = field[a + j]! * (1 - tx) + tx * field[a + k]!;
        const v = field[b + j]! * (1 - tx) + tx * field[b + k]!;
        const index = (y * n + x) * 4 + channel;
        bytes[index] = Math.round(bytes[index]! + weight * (u * (1 - ty) + v * ty));
      }
    }
  }
  octave(0, 1, 156);
  octave(0, 2, 98);
  octave(1, 4, 128);
  octave(1, 8, 126);
  octave(2, 16, 140);
  octave(2, 32, 114);
  octave(3, 64, 143);
  octave(3, 128, 111);
  const tex = new THREE.DataTexture(bytes, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
