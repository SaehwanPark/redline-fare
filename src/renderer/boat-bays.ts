import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import { createCanvas } from './textures';

type Painter = CanvasRenderingContext2D;
const masonry = [
  ['#975341', '#ae6952', '#884d40', '#b27757'],
  ['#ac9d89', '#b9ab97', '#8e8275', '#9a938d'],
  ['#955441', '#a76244', '#9a503d', '#9c5b46'],
  ['#baa081', '#b99971', '#a38b72', '#ac8f75'],
  ['#814336', '#914938', '#854634', '#995144'],
  ['#a79b89', '#a29580', '#a79d94', '#948778'],
];
const joinery = ['#314941', '#674733', '#17525c', '#694338', '#354156', '#4e5949'];

function rect(c: Painter, ink: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = ink;
  c.fillRect(x, y, w, h);
}

// Triangular fanlight panes and stone voussoirs around the boat doors.
// All paint stays on the contact plane, even for the brass handles.
function doors(c: Painter, tint: string, i: number, arched: boolean) {
  const bottom = 452,
    y = 324;
  const r = arched ? 86 : 94;
  rect(c, '#362f2e', -r - 16, y - 2, 2 * r + 32, bottom - y + 2);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++)
      rect(c, k % 2 ? '#afa189' : '#c7b9a4', side * (r + 9) - 7, y + 22 * k, 14, 21);
    rect(c, '#f4d7ad', side * (r + 9) - 11, y - 5, 22, 11);
  }
  if (arched) {
    c.save();
    c.translate(0, y);
    c.scale(1, 0.68);
    const arc = (color: string, radius: number, lo: number, hi: number, width: number) => {
      c.beginPath();
      c.arc(0, 0, radius, lo, hi);
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    };
    arc('#352a28', r + 8, Math.PI, 2 * Math.PI, 25);
    for (let k = 0; k < 13; k++) {
      arc(
        k % 2 ? '#d1bfa2' : '#bcaa8e',
        r + 8,
        Math.PI * (1 + k / 13) + 0.007,
        Math.PI * (1 + (k + 1) / 13) - 0.007,
        k === 6 ? 25 : 17,
      );
    }
    c.beginPath();
    c.arc(0, 0, r - 4, Math.PI, 2 * Math.PI);
    c.closePath();
    c.fillStyle = '#1c2a37';
    c.fill();
    for (let k = 0; k <= 8; k++) {
      c.save();
      c.rotate((k * Math.PI) / 8);
      rect(c, '#876448', -r + 4, -1.7, r - 5, 3.4);
      c.restore();
    }
    arc('#b99764', r * 0.46, Math.PI, 2 * Math.PI, 4);
    c.restore();
  } else {
    rect(c, '#968064', -r - 24, y - 52, 2 * r + 48, 13);
    rect(c, '#dac8a4', -r - 25, y - 59, 2 * r + 50, 9);
    for (let k = -3; k <= 3; k++)
      rect(c, i % 2 ? '#1f2939' : '#344551', 25 * k - 11, y - 37, 22, 31);
  }
  rect(c, '#211c1b', -r, y, 2 * r, bottom - y);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    rect(c, tint, 1.5, y + 4, r - 4, bottom - y - 6);
    for (let k = 0; k < 9; k++) rect(c, '#1a181952', 9 + k * 9, y + 7, 1.5, bottom - y - 12);
    for (let j = 0; j < 3; j++) {
      rect(c, '#d1bda0', 10 + 24 * j, y + 15, 22, 30);
      rect(c, '#1a2331', 12 + 24 * j, y + 17, 18, 26);
      rect(c, '#96aeb355', 12 + 24 * j, y + 18, 18, 8);
    }
    for (let j = 0; j < 2; j++) {
      rect(c, '#120f1740', 10, 379 + j * 33, r - 21, 28);
      rect(c, '#dbcba05f', 10, 405 + j * 33, r - 21, 2);
      rect(c, '#100d0e', r - 32, 370 + j * 57, 29, 3);
    }
    rect(c, '#b48f5b', 5, 381, 3, 14);
    rect(c, '#d1ad79', 1.5, y + 6, r - 4, 1.5);
    c.restore();
  }
}

// Preserve the painted stone in RGB, packing the warm pool of each
// fixture into unused opacity. Only its intensity follows the time of day.
function pool(c: Painter, x: number, y: number, radius: number) {
  c.save();
  c.globalCompositeOperation = 'destination-out';
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, 'rgba(0,0,0,0.8)');
  g.addColorStop(0.17, 'rgba(0,0,0,0.37)');
  g.addColorStop(0.56, 'rgba(0,0,0,0.076)');
  g.addColorStop(1, 'transparent');
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  c.restore();
}

function apron(c: Painter, rng: SeededRng) {
  c.save();
  c.translate(0, 1536);
  c.beginPath();
  c.rect(0, 0, 2048, 396);
  c.clip();
  rect(c, '#524f4c', 0, 0, 2048, 396);
  for (let j = 0; j < 24; j++)
    for (let k = -1; k < 65; k++) {
      const x = k * 32 + (j % 2) * 16;
      const y = j * 17;
      const tone = Math.round(rng.range(94, 137));
      rect(c, 'rgb(' + tone + ',' + (tone - 11) + ',' + (tone - 20) + ')', x, y, 31, 16);
      rect(c, '#ffdac036', x, y, 31, 1.55);
    }
  for (let y = 336; y < 388; y += 26) {
    rect(c, '#29282a', 0, y, 2048, 26);
    for (let k = 0; k < 31; k++) rect(c, '#aba599', k * 67, y, 66, 25);
  }
  rect(c, '#342e2c', 0, 294, 2048, 22);
  for (let x = 0; x < 2048; x += 6) rect(c, '#686564', x, 297, 3, 16);
  const shade = c.createLinearGradient(0, 0, 0, 101);
  shade.addColorStop(0, '#10111aec');
  shade.addColorStop(0.47, '#16182732');
  shade.addColorStop(1, '#16182700');
  c.fillStyle = shade;
  c.fillRect(0, 0, 2048, 101);
  for (let k = -1.5; k < 2; k += 1) pool(c, 1024 + k * 506, 52, 302);
  c.restore();
}

function elevation(c: Painter, i: number, rng: SeededRng) {
  const colors = masonry[i]!;
  rect(c, '#96826d', 0, 0, 1024, 512);
  const step = i % 2 ? 19 : 10;
  const w = i % 2 ? 46 : 26;
  for (let y = 0; y < 512; y += step)
    for (let x = (y / step) % 2 ? -w / 2 : 0; x < 1024; x += w) {
      rect(c, colors[Math.floor(rng.next() * colors.length)]!, x, y, w - 1, step - 1);
      if (rng.next() < 0.38) rect(c, '#1d141832', x, y + step - 2, w - 1, 1);
    }
  for (let y = 0; y < 512; y += 24)
    for (const side of [42, 982])
      rect(c, y % 48 ? '#af9c82' : '#cfbb96', side - (y % 48 ? 12 : 17.5), y, y % 48 ? 24 : 35, 23);
  for (const [y, h] of [
    [20, 34],
    [213, 9],
    [228, 6],
    [432, 29],
  ] as const)
    rect(c, '#baa887', 0, y, 1024, h);
  for (let n = 0; n < 6; n++) {
    const x = 142 + 148 * n;
    rect(c, '#d4bf9a', x - 43, 78, 86, 112);
    rect(c, '#55443a', x - 37, 81, 74, 107);
    rect(c, '#342928', x - 34, 84, 68, 103);
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const a = x + side * 16 - 14,
          b = 88 + j * 32;
        rect(c, j === 0 ? '#435569' : '#233242', a, b, 28, 28);
        rect(c, '#89654366', a, b + 18, 28, 10);
      }
    rect(c, '#d0bda4', x - 48, 190, 96, 6);
    rect(c, '#32242777', x - 45, 196, 90, 5);
  }
  for (let n = -1; n <= 1; n++) {
    c.save();
    c.translate(512 + n * 286, 0);
    doors(c, joinery[i]!, i, i % 3 !== 1 || !n);
    c.restore();
  }
  const dark = c.createLinearGradient(0, 0, 0, 512);
  for (const [s, t] of [
    [0, 0.87],
    [0.28, 0],
    [0.48, 0.11],
    [0.54, 0],
    [0.79, 0],
    [0.883, 0.13],
    [0.915, 0.82],
    [1, 0.96],
  ] as const)
    dark.addColorStop(s, 'rgba(20,18,23,' + t + ')');
  c.fillStyle = dark;
  c.fillRect(0, 0, 1024, 512);
  for (let k = -1.5; k < 2; k += 1) pool(c, 512 + k * 286, 294, 102);
}

// Six 960 × 416 elevations with independent mip gutters. The last
// strip supplies a uniformly white patch for the untextured trim.
export function clubMap() {
  const { canvas, ctx } = createCanvas(2048);
  rect(ctx, 'white', 0, 0, 2048, canvas.height);
  const rng = new SeededRng(481);
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate((i % 2) * 1024, Math.floor(i / 2) * 512);
    ctx.beginPath();
    ctx.rect(0, 0, 1024, 512);
    ctx.clip();
    elevation(ctx, i, rng);
    ctx.restore();
  }
  apron(ctx, rng);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
