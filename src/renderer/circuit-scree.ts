import * as THREE from 'three';
import { SeededRng, clamp01 } from '../shared/math';

// Exposed shelves of fractured stone on the inside of the cutting. A
// slightly tilted group of strata shares its top edge with the rock cap.
export function ledge() {
  const rng = new SeededRng(309124);
  const pos: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    idx: number[] = [];
  const n = 9;
  const rings = [
    [-0.69, 0.395],
    [0.076, 0.398],
    [0.26, 0.361],
    [0.346, 0.305],
    [0.536, 0.226],
  ] as const;
  const variation = Array.from({ length: n }, () => rng.range(0.83, 1.06));
  for (const [j, [y, r]] of rings.entries()) {
    for (let k = 0; k <= n; k++) {
      const i = k % n;
      const a = (i * 2 * Math.PI) / n;
      const q = r * variation[i]! * (1 + Math.sin(1.98 * i + j * 3.87) * 0.045);
      const x = Math.cos(a) * q + (j - 1) * 0.018;
      const z = Math.sin(a) * q * 0.77;
      const h = y + 0.31 * x - 0.25 * z + Math.cos(1.37 * i + 0.66 * j) * 0.073;
      const v = pos.length / 3;
      pos.push(x, h, z);
      uv.push(k / n, 0.32 + 0.77 * y + 0.027 * Math.cos(3 * a));
      const b = (j === 3 ? 0.72 : 1) * (0.27 + 0.87 * clamp01((h + 0.06) * 2.28));
      color.push(b * (j === 4 ? 0.86 : 1), b, b * (j === 4 ? 0.74 : 1.04));
      if (j && k) idx.push(v - n - 2, v - 1, v, v - n - 2, v, v - n - 1);
    }
  }
  const mid = pos.length / 3;
  pos.push(0.084, 0.615, -0.033);
  color.push(0.77, 1.06, 0.8);
  uv.push(0.5, 0.98);
  for (let i = 0; i < n; i++) idx.push(mid, mid - i - 1, mid - i - 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const normal = g.getAttribute('normal'),
    v = new THREE.Vector3(),
    other = new THREE.Vector3();
  for (let i = 0; i < mid; i += n + 1) {
    v.fromBufferAttribute(normal, i)
      .add(other.fromBufferAttribute(normal, i + n))
      .normalize();
    for (const k of [i, i + n]) normal.setXYZ(k, v.x, v.y, v.z);
  }
  return g;
}

// Parallel fissures from flaking layers, with a lichen fringe along the
// upper edge. Vary the scale of the dark seams without fracturing the mesh.
export function slateMap() {
  const canvas = document.createElement('canvas');
  const w = 1024,
    h = 256;
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!,
    rng = new SeededRng(93653);
  const img = g.createImageData(w, h),
    d = img.data;
  const strata = Array.from({ length: h + 100 }, () => rng.range(-25, 19));
  for (let x = 0; x < w; x++) {
    const a = (x * 2 * Math.PI) / w;
    const wave =
      Math.sin(6 * a) * 4 + Math.cos(24 * a) * 1.1 + Math.cos(55 * a) * 0.79 + Math.sin(3 * a) * 12;
    const fault = Math.sin(14 * a) * Math.cos(12 * a + 1.2);
    for (let y = 0; y < h; y++) {
      const porosity = rng.next();
      const t = y + wave + 3 * porosity + fault * 4;
      const depth = Math.sin(t * 0.21 + 0.08 * Math.cos(44 * a));
      const vein = depth < -0.96 ? -73 : depth < -0.87 ? 21 : 0;
      const grain = (porosity + rng.next() - 1) * 111;
      const lichen = clamp01((101 - y + 30 * fault + 0.77 * grain) * 0.021);
      const level = 188 + grain + vein + strata[50 + Math.floor(t)]! + Math.cos(t * 0.79) * 15;
      const i = (y * w + x) * 4;
      d[i] = level - 34 * lichen;
      d[i + 1] = level + 8 * lichen;
      d[i + 2] = level - 82 * lichen;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 43; i++) {
    g.strokeStyle = '#2e2a2aaa';
    g.lineWidth = rng.range(0.8, 3.8);
    g.beginPath();
    let x = rng.range(0, w),
      y = rng.range(-32, h);
    g.moveTo(x, y);
    for (let j = 0; j < 5; j++) {
      x += rng.range(-9, 12);
      y += rng.range(3, 18);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  return map;
}
