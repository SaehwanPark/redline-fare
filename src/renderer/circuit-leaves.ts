import * as THREE from 'three';
import { SeededRng } from '../shared/math';

type Brush = CanvasRenderingContext2D;
const tau = 2 * Math.PI;

function tile(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d')!;
}

function twig(
  g: Brush,
  colour: string,
  width: number,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + dx * 0.5, y + dy * 0.7, x + dx, y + dy);
  g.stroke();
}

// The attachment point is at the left edge. Needles hang in sprays
// below the branch, with light on the new growth and a blue underside.
function bough(rng: SeededRng) {
  const g = tile(512, 320);
  const shades = ['#46575d', '#617372', '#828b82', '#a3b1a4', '#c6cea6', '#f1ecb3'];
  const branch = (u: number) => 103 + u * 90 - 58 * u ** 5;
  twig(g, '#544534', 7, 0, 103, 491, 40);
  for (let i = 0; i < 130; i++) {
    const u = rng.next() * 0.94;
    const x = u * 484,
      y = branch(u);
    const h = rng.range(22, 128) * (1 - 0.63 * u);
    const rise = i % 4 === 0 ? -0.86 : 1;
    const length = rng.range(0.17, 0.98);
    const dx = h * length,
      dy = h * rise;
    twig(g, '#535249', 2.7, x, y, dx, dy);
    const light = Math.floor(rng.range(0, 1.91) + (rise < 0 ? 1.57 : 0.06) + u * 0.89);
    for (let j = 0; j < 18; j++) {
      const f = j / 18;
      const ax = x + f * dx,
        ay = y + dy * f * (1.4 - 0.4 * f);
      const reach = (1 - f * 0.62) * rng.range(12, 41);
      const slope = rng.range(0.48, 1.45);
      const tipX = (j % 2 === 0 ? 0.81 : -0.45) * reach + 5;
      const tipY = rise * slope * reach;
      const tint = shades[Math.min(5, light + (j % 3 ? 0 : 1))]!;
      twig(g, tint, 3.7, ax, ay, tipX, tipY);
      g.strokeStyle = tint;
      g.lineWidth = 1.55;
      g.beginPath();
      for (let n = 0; n < 12; n++) {
        const t = n / 13;
        const bx = ax + tipX * t,
          by = ay + tipY * t;
        g.moveTo(bx, by);
        g.lineTo(bx + rng.range(-9, 11), by + rise * rng.range(5, 15));
      }
      g.stroke();
    }
  }
  return g;
}

function spray(rng: SeededRng) {
  const g = tile(512, 512);
  const shades = [
    '#45515b',
    '#5e6869',
    '#80877b',
    '#939c84',
    '#b2b794',
    '#d5d59e',
    '#eee6ae',
    '#fcf4ca',
  ];
  for (let i = 0; i < 78; i++) {
    const a = 2.399 * i;
    const d = Math.sqrt(rng.next());
    const x = 256 + Math.cos(a) * 202 * d,
      y = 226 + Math.sin(a) * 180 * d;
    twig(g, '#675848', 3, 250, 487, x - 250, y - 487);
    const r = rng.range(31, 69);
    const shade = (1 - y / 512) * 3.25 + rng.range(-1.25, 1.15);
    for (let j = 0; j < 13; j++) {
      const u = (tau * j) / 13;
      const tx = r * Math.cos(u) * rng.range(0.49, 1),
        ty = r * Math.sin(u) * rng.range(0.44, 1);
      const k = Math.max(0, Math.floor(shade + 0.21 - (ty / r) * 1.25));
      twig(g, shades[k]!, 2.6, x, y, tx, ty);
      for (let n = 0; n < 20; n++) {
        const f = rng.next();
        g.fillStyle = shades[Math.min(7, k + Math.floor(2.6 * f + rng.range(0, 1.43)))]!;
        g.beginPath();
        g.ellipse(
          x + tx * f + rng.range(-11, 11),
          y + ty * f + rng.range(-12, 12),
          rng.range(4, 10),
          rng.range(2.1, 5.75),
          u + 2.39 * n,
          0,
          tau,
        );
        g.fill();
      }
    }
  }
  return g;
}

// Back rows reuse the same individual fronds as the full branch geometry.
// Separating species keeps the sparse tips of the fir out of oak mipmaps.
function silhouette(branch: Brush, needle: boolean, rng: SeededRng) {
  const g = tile(needle ? 448 : 704, 1024);
  const x = g.canvas.width / 2;
  g.fillStyle = '#765741';
  g.beginPath();
  g.moveTo(x - 11, 1024);
  g.lineTo(x, needle ? 10 : 250);
  g.lineTo(x + 11, 1024);
  g.fill();
  if (needle) {
    for (let i = 0; i < 221; i++) {
      const u = (220 - i) / 220;
      const size = (21 + 196 * Math.pow(u, 0.77)) * rng.range(0.29, 1.03);
      g.save();
      g.translate(x + 5 * Math.cos(11 * u), 11 + 812 * u);
      if (i % 2) g.scale(-1, 1);
      g.rotate(rng.range(-0.4, 0.24) - 0.26 * (1 - u));
      g.drawImage(branch.canvas, -5, -0.2 * size, size, 0.645 * size);
      g.restore();
    }
  } else {
    for (let i = 0; i < 84; i++) {
      const t = rng.next() * tau,
        r = Math.sqrt(rng.next());
      const ax = Math.cos(t) * 229 * r,
        y = 394 + Math.sin(t) * 283 * r;
      const w = rng.range(135, 257);
      if (i < 24) twig(g, '#766758', rng.range(4, 9), x, 815, ax, y - 815);
      g.drawImage(branch.canvas, x + ax - w / 2, y - w / 2, w, w);
    }
  }
  return g;
}

function map(g: Brush, bark = false) {
  if (bark) {
    const patch = tile(g.canvas.width, g.canvas.height + 48);
    patch.drawImage(g.canvas, 0, 0);
    patch.fillStyle = '#997150';
    patch.fillRect(0, g.canvas.height + 10, g.canvas.width, 38);
    for (let i = 0; i < g.canvas.width; i += 11) {
      patch.fillStyle = i % 2 ? '#312a2b66' : '#fed99733';
      patch.fillRect(i, g.canvas.height + 10, 4, 38);
    }
    g = patch;
  }
  const tex = new THREE.CanvasTexture(g.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
export function foliageMaps() {
  const rng = new SeededRng(626205);
  const pine = bough(rng),
    oak = spray(rng);
  return {
    fir: map(silhouette(pine, true, rng)),
    beech: map(silhouette(oak, false, rng)),
    spruce: map(pine, true),
    birch: map(oak, true),
  };
}
