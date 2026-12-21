import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import { createCanvas } from './textures';

// These are local shop identities. They never control the navigation labels.
export const stores = [
  ['MORNING STAR', '#14484f', 'coffee'],
  ['FRESH  •  DELI', '#9e392b', 'lunch'],
  ['CHAPTERS', '#512e3d', 'books'],
  ['CUT   +   COLOR', '#233f61', 'studio'],
  ['CITY  COFFEE', '#533b2c', 'coffee'],
  ['MERCANTILE', '#215247', 'apparel'],
  ['VINYL  ROOM', '#273444', 'studio'],
  ['LUNCHETTE', '#b04e30', 'lunch'],
  ['CORNER  STORE', '#264b50', 'market'],
  ['BAKEHOUSE', '#934a37', 'lunch'],
  ['PETAL  &  STEM', '#425536', 'flowers'],
  ['FINE   PRINT', '#1e4564', 'books'],
  ['NIGHT  SHIFT', '#863241', 'studio'],
  ['ORCHARD', '#385239', 'flowers'],
  ['NOODLES', '#972b24', 'coffee'],
  ['POST   &   INK', '#1d313f', 'studio'],
] as const;

function atlas(canvas: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function retailSigns() {
  const { canvas, ctx } = createCanvas(1024);
  canvas.width = 512;
  canvas.height = 80 * stores.length;
  for (const [i, [name, color]] of stores.entries()) {
    ctx.save();
    ctx.translate(0, i * 80);
    const inverse = i % 5 === 2;
    const paper = inverse ? '#f0dfb6' : color;
    const ink = inverse ? color : '#fff2ce';
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 512, 80);
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.lineWidth = 2.5;
    if (i % 3 === 0) {
      ctx.strokeRect(9, 8, 494, 64);
      for (const x of [34, 478]) {
        ctx.beginPath();
        for (let j = 0; j < 16; j++) {
          const a = (j * Math.PI) / 8,
            r = j % 2 ? 6 : 16;
          ctx.lineTo(x + r * Math.cos(a), 40 + r * Math.sin(a));
        }
        ctx.fill();
      }
    } else if (i % 3 === 1) {
      for (const x of [12, 438]) for (const y of [31, 39, 47]) ctx.fillRect(x, y, 62, 2.6);
    } else {
      ctx.fillRect(0, 7, 512, 4);
      ctx.fillRect(0, 69, 512, 3);
    }
    ctx.font = [
      'bold 48px Georgia,serif',
      '900 49px Arial,sans-serif',
      'bold 43px Georgia,serif',
      'bold 46px system-ui',
    ][i % 4]!;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = i % 4 === 2 ? '5px' : '2px';
    ctx.fillText(name, 256, 42, i % 3 === 1 ? 339 : 395);
    ctx.restore();
  }
  return atlas(canvas);
}

// One rear wall per identity. The glass shader places the joinery, doors,
// reflections and shadows in front of these shelves at a different depth.
export function displays() {
  const { canvas, ctx } = createCanvas(1024);
  const paint = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const inks = ['#973e27', '#dfa650', '#3b665e', '#d0bc8c', '#d17249', '#414452', '#693e46'];
  for (const [i, [name, color, kind]] of stores.entries()) {
    const rng = new SeededRng(9753 + i * 4317);
    const tint = () => inks[Math.floor(rng.next() * inks.length)]!;
    ctx.save();
    ctx.translate((i % 4) * 256, Math.floor(i / 4) * 256);
    ctx.beginPath();
    ctx.rect(0, 0, 256, 256);
    ctx.clip();
    const light = ctx.createLinearGradient(0, 0, 0, 256);
    light.addColorStop(0, '#2e2222');
    light.addColorStop(0.31, i % 3 ? '#e4ab70' : '#ffe2b3');
    light.addColorStop(0.78, '#83523b');
    light.addColorStop(1, '#30232a');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 8) paint('#30171625', x, 8, 1, 223);
    if (kind === 'books' || kind === 'market') {
      for (let k = 0; k < 5; k++) {
        const base = 77 + k * 33;
        paint('#2a191ac9', 5, base - 28, 246, 29);
        for (let x = 9; x < 241;) {
          const w = rng.range(3, 10),
            h = rng.range(11, 25);
          paint(tint(), x, base - h, w, h);
          paint('#ffdda3b0', x, base - h + 4, w, 2);
          if (kind === 'market') paint('#fbdf99', x + w * 0.27, base - h - 3, w * 0.46, 3);
          x += w + rng.range(0.4, 2.8);
        }
        paint('#dc9c59', 5, base, 246, 3);
      }
      for (let x = 3; x < 256; x += 62) paint('#4d3027', x, 46, 4, 166);
    } else if (kind === 'flowers') {
      paint('#283329', 0, 0, 256, 243);
      for (let x = 0; x < 256; x += 34) {
        const h = rng.range(132, 196);
        paint('#a45a31', x, h, 29, 225 - h);
        for (let j = 0; j < 47; j++) {
          ctx.fillStyle = j < 35 ? (j % 2 ? '#535c30' : '#647242') : tint();
          ctx.beginPath();
          ctx.arc(x + rng.range(-12, 42), h - rng.range(0, 73), rng.range(3, 11), 0, 2 * Math.PI);
          ctx.fill();
        }
      }
      paint('#302120', 0, 203, 256, 52);
      paint('#bc8562', 0, 201, 256, 5);
    } else if (kind === 'apparel') {
      paint('#5d443b', 0, 61, 256, 110);
      paint('#d69b58', 0, 59, 256, 4);
      for (const x of [22, 66, 110, 154, 198, 242]) {
        paint('#302534', x - 1, 63, 2, 13);
        paint(tint(), x - 20, 76, 40, 29);
        paint(tint(), x - 13, 78, 26, 82);
        paint('#ffecc4', x - 4, 77, 8, 5);
      }
      paint('#302120', 5, 182, 246, 40);
      paint('#d8995a', 5, 182, 246, 6);
    } else if (kind === 'studio') {
      for (const x of [10, 92, 174]) {
        paint('#311e24', x, 52, 70, 91);
        paint('#f2c88b', x + 3, 55, 64, 85);
        paint(tint(), x + 6, 58, 58, 64);
        ctx.fillStyle = tint();
        ctx.beginPath();
        ctx.arc(x + 34, 85, 21, 0, Math.PI * 2);
        ctx.fill();
        paint('#874331', x + 9, 128, 51, 5);
        paint('#432b2f', x, 162, 68, 43);
        paint('#bd7d4e', x, 167, 68, 3);
      }
    } else {
      paint('#432526', 33, 47, 190, 66);
      paint('#253531', 36, 50, 184, 60);
      ctx.font = 'bold 12px Georgia';
      ctx.fillStyle = '#ffe7ba';
      ctx.textAlign = 'center';
      ctx.fillText(name, 128, 69);
      for (const x of [49, 105, 161])
        for (let j = 0; j < 4; j++) paint('#fee0adbd', x, 77 + 6 * j, rng.range(23, 50), 2);
      for (let x = 5; x < 245; x += 17) {
        const h = rng.range(8, 23);
        paint(tint(), x, 145 - h, 11, h);
        paint('#fff2c4', x, 145 - h, 11, 3);
      }
      paint('#312326', 0, 145, 256, 65);
      paint('#eba463', 0, 143, 256, 5);
      if (kind === 'lunch') {
        for (const x of [4, 87, 170]) {
          paint('#fab676', x, 153, 79, 44);
          for (let j = 0; j < 7; j++) paint(tint(), x + 3 + j * 10, 173, 8, 23);
        }
      }
      for (const x of [24, 94, 163, 232]) {
        paint('#1a1e22', x - 3, 195, 6, 42);
        paint('#653528', x - 21, 189, 42, 6);
        paint('#1e1721', x - 17, 235, 34, 3);
      }
    }
    for (const x of [37, 128, 219]) {
      const y = rng.range(20, 45);
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 57);
      glow.addColorStop(0, '#fff5bddd');
      glow.addColorStop(1, '#ffc84a00');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 57, y - 57, 114, 114);
      paint('#24191b', x, 0, 1.5, y);
      paint(color, x - 11, y - 7, 22, 9);
      paint('#fff8d9', x - 8, y + 2, 16, 6);
    }
    ctx.restore();
  }
  return atlas(canvas);
}
