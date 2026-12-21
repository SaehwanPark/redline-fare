import * as THREE from 'three';
import { SeededRng } from '../shared/math';

// Packed coverage: narrow tar repairs, pick-up just off the racing surface,
// and crushed grass. Keep large-scale contrast below the edge stripe.
export function surfaceWear() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const rng = new SeededRng(155039);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.globalCompositeOperation = 'lighter';
  function fracture(x: number, y: number, angle: number, count: number, fork: boolean) {
    const width = rng.range(0.53, 1.3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    const branches = [];
    for (let i = 0; i < count; i++) {
      const a = angle + rng.range(-0.67, 0.67);
      const l = rng.range(1, 8);
      x += l * Math.cos(a);
      y += l * Math.sin(a);
      if (x < 4 || y < 4 || x > 1020 || y > 1020) break;
      ctx.lineTo(x, y);
      if (fork && rng.next() < 0.053) branches.push({ x, y });
    }
    ctx.strokeStyle = '#450000';
    ctx.lineWidth = width * 2.9;
    ctx.stroke();
    ctx.strokeStyle = '#ad0000';
    ctx.lineWidth = width;
    ctx.stroke();
    for (const b of branches) fracture(b.x, b.y, angle + rng.range(-1.44, 1.44), 12, false);
  }
  for (let i = 0; i < 18; i++)
    fracture(rng.range(34, 990), rng.range(34, 990), rng.range(0, 6.28), rng.range(16, 76), true);
  for (let i = 0; i < 430; i++) {
    const centre = rng.range(12, 1012),
      row = rng.range(35, 989);
    const drift = rng.range(-0.36, 0.36);
    for (let j = 0; j < 26; j++) {
      const dy = rng.range(-32, 32);
      const x = centre + rng.range(-8, 8) + dy * drift;
      const scale = rng.range(0.5, 1.9);
      ctx.fillStyle = '#00dc00';
      ctx.fillRect(x, row + dy, scale, scale * 1.72);
      ctx.fillStyle = '#004900';
      ctx.fillRect(x + 0.5, row + dy, scale * 1.8, scale * 2.1);
    }
  }
  ctx.strokeStyle = '#0000ac';
  ctx.lineWidth = 1.34;
  ctx.beginPath();
  for (let i = 0; i < 22000; i++) {
    const x = rng.range(3, 1021),
      y = rng.range(4, 1020);
    for (let j = 0; j < 3; j++) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng.range(-2.8, 2.8), y - rng.range(1, 4));
    }
  }
  ctx.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
