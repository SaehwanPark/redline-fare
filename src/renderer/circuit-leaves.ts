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
    '#3c485c',
    '#525d6d',
    '#677475',
    '#8a978c',
    '#afbb9d',
    '#cdd5b5',
    '#edeab7',
    '#fff8c6',
  ];
  // Branches emerge from one common socket at the heel. Keep small
  // clearings between the sprays instead of filling a solid round canopy.
  twig(g, '#716256', 12, 256, 488, 4, -248);
  for (let i = 0; i < 63; i++) {
    const a = 2.399 * i;
    const d = Math.sqrt(rng.next());
    const x = 256 + Math.cos(a) * 201 * d,
      y = 218 + Math.sin(a) * 174 * d;
    const fork = 488 - (488 - y) * 0.41;
    twig(g, '#76665b', 2.9, 257, fork, x - 257, y - fork);
    const r = rng.range(20, 61);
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
          rng.range(3.1, 8.6),
          rng.range(2, 5),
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

// Leave air between fronds at the top of the hedge. Grass seed heads
// catch the light above the lower, much darker fern leaves.
function fronds(rng: SeededRng) {
  const g = tile(768, 384);
  const hues = ['#687469', '#8a9484', '#acb299', '#d1d5a4', '#fff8c1'];
  for (let i = 0; i < 502; i++) {
    const x = rng.range(42, 726);
    const h = (0.45 + 0.55 * Math.sin((Math.PI * x) / 768)) * rng.range(52, 309);
    const dx = rng.range(-93, 100);
    const seed = i % 11 === 0;
    const tip = seed ? h + 42 : h;
    const rise = 384 - tip;
    twig(g, seed ? '#fff2ca' : '#828b7b', seed ? 1.9 : 3.25, x, 384, dx, -tip);
    if (seed) {
      twig(g, '#fff4c8', 4.8, x + 0.87 * dx, rise + 19, 0.13 * dx, -19);
      continue;
    }
    for (let j = 1; j < 12; j++) {
      const f = j / 12;
      const u = x + dx * f,
        v = 384 - tip * f * (1.4 - 0.4 * f);
      const w = rng.range(24, 58) * (1 - 0.8 * f);
      const side = j % 2 ? 1 : -1;
      const color = hues[Math.max(0, Math.floor(f * 3.21 + rng.range(-1.09, 1.3)))]!;
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(u, v);
      g.quadraticCurveTo(u + w * 0.37 * side, v - 18, u + w * side, v - w * 0.44);
      g.quadraticCurveTo(u + w * 0.57 * side, v + 2, u, v + 5);
      g.fill();
    }
  }
  return g;
}

function map(g: Brush, bark = false) {
  if (bark) {
    const patch = tile(g.canvas.width, g.canvas.height + 48);
    patch.drawImage(g.canvas, 0, 0);
    patch.fillStyle = '#a18d7e';
    patch.fillRect(0, g.canvas.height + 10, g.canvas.width, 38);
    const rng = new SeededRng(98172);
    for (let i = 0; i < 492; i++) {
      patch.fillStyle = i % 3 ? '#372e2b44' : '#ede6d454';
      patch.fillRect(
        rng.next() * g.canvas.width,
        g.canvas.height + rng.range(10, 45),
        rng.range(1, 12),
        rng.range(1, 15),
      );
    }
    g = patch;
  }
  const tex = new THREE.CanvasTexture(g.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
export function streetLeaves() {
  const leaves = map(spray(new SeededRng(33211)), true);
  leaves.anisotropy = 4;
  return leaves;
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
    bracken: map(fronds(rng)),
  };
}
