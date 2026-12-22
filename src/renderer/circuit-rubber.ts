import * as THREE from 'three';
import type { Track } from '../shared/circuit/track';
import measured from './tyre-lines.json';
import { SeededRng } from '../shared/math';

// The broad band is burnished pavement. The narrower, broken pairs are
// individual lock-ups and pick-up. These follow the pavement normals,
// including the Karussell joints, without another translucent road surface.
export function tyreImprints() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const g = canvas.getContext('2d')!,
    rng = new SeededRng(6053);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 1024);
  const paint = (
    center: number,
    y: number,
    len: number,
    width: number,
    drift: number,
    alpha: number,
  ) => {
    const tint = 'rgba(255,255,255,' + alpha + ')';
    for (let row = y - len; row < y + 1024; row += 1024) {
      const grad = g.createLinearGradient(center, row, center, row + len);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(0.2, tint);
      grad.addColorStop(0.64, tint);
      grad.addColorStop(1, 'transparent');
      g.strokeStyle = grad;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(center, row);
      g.quadraticCurveTo(center + drift * 0.23, row + len * 0.51, center + drift, row + len);
      g.stroke();
    }
  };
  for (let i = 0; i < 270; i++) {
    const centre = 256 + rng.range(-55, 55) + rng.range(-74, 74);
    const y = rng.next() * 1024,
      len = rng.range(64, 755);
    const track = rng.range(56, 72),
      drift = rng.range(-24, 24);
    const alpha = rng.range(0.009, 0.066);
    for (const sign of [-1, 1]) {
      const x = centre + sign * track;
      paint(x, y, len, 14, drift, alpha);
      for (let j = 0; j < 5; j++)
        paint(x + rng.range(-7, 7), y + 30, len - 14, 1.3, drift, rng.range(0.013, 0.12));
    }
  }
  for (const x of [177, 308, 340]) paint(x, 758, 734, 13, -34, 0.44);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// One compact sample per station, generated offline from completed laps.
// Never derive new tyre dynamics from the painted residue.
export function rubberLine(track: Track) {
  const { points: p, id } = track;
  const sample = id === 'gp' || id === 'north' || id === 'south' ? measured[id] : undefined;
  if (sample?.version === track.version) {
    const data = atob(sample.data);
    if (data.length === 6 * p.length) {
      return p.map((_, i) => {
        const k = i * 6;
        const stored = data.charCodeAt(k) + data.charCodeAt(k + 1) * 256;
        return {
          lateral: (stored >= 32768 ? stored - 65536 : stored) / 100,
          half: data.charCodeAt(k + 2) / 200,
          scatter: data.charCodeAt(k + 3) / 100,
          work: data.charCodeAt(k + 4) / 1000,
          braking: data.charCodeAt(k + 5) / 255,
        };
      });
    }
  }
  // Keep the development track and unmeasured packs procedural.
  const n = p.length;
  const bend = p.map((_, i) => {
    const a = p[(i + n - 6) % n]!,
      b = p[(i + 6) % n]!;
    return a.rx * b.rz - a.rz * b.rx;
  });
  return p.map((s, i) => {
    const turn = bend[i]!,
      approach = bend[(i + 18) % n]!,
      exit = bend[(i + n - 14) % n]!;
    const amplitude = Math.min(
      1,
      0.32 + Math.abs(turn) * 0.95 + Math.abs(approach) * 1.18 + Math.abs(exit) * 0.41,
    );
    const line = Math.tanh(1.8 * turn - 0.94 * approach - 0.48 * exit);
    const lateral = line * (Math.min(s.left, s.right) - 2.12);
    return { lateral, half: 0.773, scatter: 0.18, work: amplitude * 0.069, braking: 0 };
  });
}
