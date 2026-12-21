import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { positionWorld, texture } from 'three/tsl';
import { SeededRng } from '../shared/math';
import { createCanvas } from './textures';
import type { Disposable } from './mesh-batch';

type Finish = 'lawn' | 'plaza' | 'sidewalk';

function grain(ctx: CanvasRenderingContext2D, rng: SeededRng, amount: number) {
  const size = ctx.canvas.width;
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const noise = amount * (rng.next() + rng.next() - 1);
    for (let c = i; c < i + 3; c++) data[c] = data[c]! + noise;
  }
  ctx.putImageData(image, 0, 0);
}

function turf(ctx: CanvasRenderingContext2D, rng: SeededRng) {
  ctx.fillStyle = '#696e3a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 472; i++) {
    const radius = rng.range(7, 63),
      x = rng.range(0, 512),
      y = rng.range(0, 512);
    for (const dx of [0, x > 256 ? -512 : 512])
      for (const dy of [0, y > 256 ? -512 : 512]) {
        const u = x + dx,
          v = y + dy;
        if (u + radius < 0 || u - radius > 512 || v + radius < 0 || v - radius > 512) continue;
        const gradient = ctx.createRadialGradient(u, v, 0, u, v, radius);
        gradient.addColorStop(0, i % 2 ? '#12392398' : '#ccc56481');
        gradient.addColorStop(1, '#51682d00');
        ctx.fillStyle = gradient;
        ctx.fillRect(u - radius, v - radius, 2 * radius, 2 * radius);
      }
  }
  for (let i = 0; i < 11007; i++) {
    const x = rng.range(0, 512),
      y = rng.range(0, 512);
    ctx.fillStyle = i % 2 ? '#25442f8e' : '#c9b86e87';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-3, 3), y - rng.range(1.5, 7.2));
    ctx.lineTo(x + 1.623, y);
    ctx.fill();
  }
  grain(ctx, rng, 28);
}

function stone(ctx: CanvasRenderingContext2D, rng: SeededRng, walk: boolean) {
  ctx.fillStyle = walk ? '#797570' : '#535151';
  ctx.fillRect(0, 0, 512, 512);
  const w = walk ? 256 : 64,
    h = walk ? 128 : 32;
  for (let row = 0; row < 512 / h; row++) {
    const border = !walk && row % 8 < 2;
    const offset = !walk && !border && row % 2 ? w / 2 : 0;
    for (let x = -offset; x < 512; x += w) {
      const y = row * h;
      const light = walk ? rng.range(219, 251) : border ? rng.range(110, 123) : rng.range(124, 149);
      ctx.fillStyle = `rgb(${light + 8},${light},${light - 6})`;
      ctx.fillRect(x + 1.1, y + 1.13, w - 1.1, h - 1.13);
      ctx.strokeStyle = walk ? '#37332c34' : '#2a21182c';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1.6, y + 1.6, w - 2.2, h - 2.2);
      ctx.fillStyle = '#fffaea49';
      ctx.fillRect(x + 1.35, y + 1.06, w - 1.35, 1.11);
    }
  }
  // Darkened lip and paired control joints, aligned to the same slab
  // boundaries that support the parked furniture.
  if (walk)
    for (const edge of [0, 512]) {
      const dirt = ctx.createLinearGradient(edge, 0, 256, 0);
      dirt.addColorStop(0, '#332d239a');
      dirt.addColorStop(0.12, '#54423738');
      dirt.addColorStop(0.46, '#67513a00');
      ctx.fillStyle = dirt;
      ctx.fillRect(Math.min(256, edge), 0, 256, 512);
    }
  for (let i = 0; i < 2927; i++) {
    ctx.fillStyle = i % 2 ? '#30282531' : '#fff9dc41';
    ctx.fillRect(rng.range(0, 512), rng.range(0, 512), rng.range(0.8, 3.2), rng.range(0.8, 2.45));
  }
  grain(ctx, rng, walk ? 25 : 21);
}

export function groundMap(finish: Finish) {
  const { canvas, ctx } = createCanvas(512);
  const rng = new SeededRng(9071);
  if (finish === 'lawn') turf(ctx, rng);
  else stone(ctx, rng, finish === 'sidewalk');
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

export function lawn(resources: Disposable[]) {
  const map = groundMap('lawn');
  resources.push(map);
  const fine = texture(map, positionWorld.xz.mul(0.118)).rgb;
  const broad = texture(map, positionWorld.zx.mul(0.038)).rgb;
  const grass = new MeshStandardNodeMaterial({ roughness: 0.97 });
  grass.colorNode = fine.mul(broad.mul(2.04).add(0.746));
  return grass;
}
