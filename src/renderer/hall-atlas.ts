import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { texture, vec3 } from 'three/tsl';
import type { LandmarkDef } from '../shared/city-pack';
import { SeededRng } from '../shared/math';
import type { Disposable } from './mesh-batch';
import type { Night } from './shop-glass';
import { bays, floors, hallProfile, sconces } from './hall-profile';
import { createCanvas } from './textures';

type Ink = CanvasRenderingContext2D;
export type HallFinish = [from: number, to: number][];
const width = 2048,
  height = 1536;
const half = width / 2;

function tile(lm: LandmarkDef, side: boolean) {
  const { brick, w, top } = hallProfile(lm, side);
  const scale = Math.min((half - 45) / w, (brick ? 316 : 673) / top);
  return { w, brick, top, scale, y: brick ? (side ? 719 : 352) : 1458 };
}

// Project the base, openings and wall from one metric drawing. A change
// of depth at the collider cap must not split the bottom run of windows.
export function coatHall(lm: LandmarkDef, geo: THREE.BufferGeometry, finish: HallFinish) {
  const pos = geo.getAttribute('position'),
    n = geo.getAttribute('normal'),
    color = geo.getAttribute('color');
  const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  const front = tile(lm, false),
    flank = tile(lm, true);
  for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.023, 0.029);
  for (const [begin, end] of finish) {
    for (let i = begin; i < end; i++) {
      if (Math.abs(n.getY(i)) > 0.5) continue;
      const x = pos.getX(i) * n.getZ(i) - pos.getZ(i) * n.getX(i);
      const { scale, y } = Math.abs(n.getX(i)) > 0.5 ? flank : front;
      uv.setXY(i, (half + x * scale) / width, 1 - (y - pos.getY(i) * scale) / height);
      color.setXYZ(i, 1, 1, 1);
    }
  }
  geo.setAttribute('uv', uv);
  return geo;
}

function wash(c: Ink, x: number, y: number, w: number, h: number, power: number) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  c.globalCompositeOperation = 'destination-out';
  const halo = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  halo.addColorStop(0, '#000');
  halo.addColorStop(0.28, '#0008');
  halo.addColorStop(1, '#0000');
  c.globalAlpha = power;
  c.fillStyle = halo;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function masonry(c: Ink, rng: SeededRng, w: number, h: number, brick: boolean) {
  c.fillStyle = brick ? '#a77560' : '#827967';
  c.fillRect(-w - 0.4, -0.45, 2 * w + 0.8, h + 0.9);
  for (let y = 0, row = 0; y < h + 0.4; row++) {
    const plinth = y < (brick ? 1.37 : 3.3);
    const bond = brick && !plinth;
    const course = bond ? 0.159 : brick ? 0.48 : 0.694;
    const length = bond ? 0.409 : brick ? 1.59 : 1.93;
    const joint = bond ? 0.028 : 0.047;
    for (let x = -w - length + ((row % 2) * length) / 2; x < w + 0.3; x += length) {
      const light = rng.range(-6, 6) + (plinth ? -16 + row * 2 : 0);
      c.fillStyle = bond
        ? 'hsl(' + rng.range(7, 17) + ' 46% ' + (36 + light) + '%)'
        : 'hsl(37 14% ' + (73 + light) + '%)';
      c.fillRect(x, y, length - joint, course - joint);
      if (!bond) {
        c.fillStyle = '#fff7df8f';
        c.fillRect(x, y + course - joint * 2, length - joint, joint);
        c.fillStyle = '#2d21194d';
        c.fillRect(x, y, length - joint, joint * 1.7);
      }
    }
    y += course;
  }
  for (const edge of [0, brick ? 1.43 : 3.47, h * 0.481, h * 0.96]) {
    const band = c.createLinearGradient(0, edge - 0.86, 0, edge + 0.146);
    band.addColorStop(0, '#24142300');
    band.addColorStop(0.79, '#261e2bab');
    band.addColorStop(0.82, '#786655');
    band.addColorStop(0.93, '#f1e6cb');
    band.addColorStop(1, '#a89583');
    c.fillStyle = band;
    c.fillRect(-w, edge - 0.86, w * 2, 1.006);
  }
  for (let i = 0; i < 785; i++) {
    c.fillStyle = i % 2 ? '#ffedbc11' : '#1d152015';
    c.fillRect(rng.range(-w, w), rng.range(0, h), rng.range(0.02, 0.17), rng.range(0.11, 0.96));
  }
}

function sash(c: Ink, x: number, y: number, w: number, h: number, lit: number, brick: boolean) {
  c.save();
  c.translate(x - w / 2, y - h / 2);
  const trim = brick ? '#e3d4b7' : '#726352';
  c.fillStyle = '#28202ea1';
  c.fillRect(-0.13, -0.29, w + 0.32, h + 0.48);
  c.fillStyle = trim;
  c.fillRect(-0.112, -0.109, w + 0.224, h + 0.218);
  c.fillStyle = '#191d27';
  c.fillRect(-0.015, -0.015, w + 0.03, h + 0.03);
  const panes = c.createLinearGradient(0, 0, w, h);
  panes.addColorStop(0, '#20232c');
  panes.addColorStop(0.35, '#293643');
  panes.addColorStop(0.45, '#5e7384');
  panes.addColorStop(0.72, '#415263');
  panes.addColorStop(1, '#222638');
  c.fillStyle = panes;
  c.fillRect(0.084, 0.077, w - 0.132, h - 0.21);
  if (lit > 0) {
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = lit;
    c.fillRect(0.092, 0.082, w - 0.159, h - 0.36);
    c.restore();
  }
  c.fillStyle = '#0b0b1773';
  c.fillRect(0, h * 0.742, w, h * 0.258);
  for (let j = 0; j < 4; j++) {
    c.fillStyle = trim;
    c.fillRect((w * j) / 4 - 0.027, 0, 0.054, h);
    c.fillRect(0, (h * j) / 4 - 0.036, w, 0.072);
  }
  c.fillStyle = brick ? '#e4dbc5' : '#aa9472';
  c.fillRect(-0.231, -0.193, w + 0.462, 0.127);
  c.restore();
}

// These doors are closed and flush with the physical wall on all four sides.
function arch(c: Ink, r: number, h: number, brick: boolean) {
  c.fillStyle = '#302229';
  c.fillRect(-r, 0, r * 2, h);
  c.save();
  c.beginPath();
  c.arc(0, h, r, 0, Math.PI);
  c.clip();
  c.fillStyle = '#465462';
  c.fillRect(-r, h, r * 2, r);
  wash(c, 0, h, 1.6 * r, 1.7 * r, 0.96);
  c.lineWidth = 0.12;
  c.strokeStyle = '#c1a478';
  c.beginPath();
  c.arc(0, h, r * 0.53, 0, Math.PI);
  c.stroke();
  c.restore();
  const d = r * 0.605;
  for (let i = -1; i <= 1; i++) {
    const x = (i * r * 2) / 3;
    c.fillStyle = brick ? '#653727' : '#294047';
    c.fillRect(x - d / 2, 0.085, d, h - 0.26);
    for (const bottom of [0.048, 0.4, 0.727]) {
      c.fillStyle = '#0e131aa8';
      c.fillRect(x - d * 0.429, h * bottom, d * 0.858, h * 0.203);
      c.fillStyle = brick ? '#46261e' : '#1b3035';
      c.fillRect(x - d * 0.366, h * bottom + 0.08, d * 0.732, h * 0.17);
      c.fillStyle = '#ae8053';
      c.fillRect(x - d * 0.428, h * bottom, d * 0.856, 0.048);
    }
    c.fillStyle = '#daab58';
    c.fillRect(x + d * 0.29, 1.025, 0.091, 0.41);
  }
  sconces(r, (x) => {
    wash(c, x, 2.93, 2.936, 3.346, 0.557);
    c.fillStyle = '#473728';
    c.fillRect(x - 0.262, 2.253, 0.524, 1.34);
    c.fillStyle = '#f8db8e';
    c.fillRect(x - 0.187, 2.427, 0.374, 0.966);
    wash(c, x, 2.854, 0.558, 1.252, 0.959);
  });
}

function elevation(c: Ink, lm: LandmarkDef, side: boolean) {
  const { brick, w, y, scale, top } = tile(lm, side);
  const rng = new SeededRng(brick ? (side ? 184 : 846) : 207);
  const { h, paneWidth, paneHeight, radius, spring } = hallProfile(lm, side);
  c.save();
  c.translate(half, y);
  c.scale(scale, -scale);
  masonry(c, rng, w, top, brick);
  for (const i of bays) {
    const x = (w * i) / 7;
    for (const floor of floors) {
      const lamp = rng.next() > 0.46 ? rng.range(0.215, 0.76) : 0;
      sash(c, x, h * floor, paneWidth, paneHeight, lamp, brick);
    }
    if (Math.abs(i) % 2 === 0) wash(c, x, 0.37, w * 0.063, brick ? 4.619 : 8.2, 0.286);
  }
  for (let i = -3; i < 3; i++)
    sash(c, w * (i + 0.5) * 0.078, h * 0.216, w * 0.063, h * 0.087, 0.26, brick);
  arch(c, radius, spring, brick);
  c.restore();
}

export function hallMaterial(
  landmarks: readonly LandmarkDef[],
  night: Night,
  resources: Disposable[],
) {
  const { canvas, ctx } = createCanvas(width);
  canvas.height = height;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  for (const lm of landmarks) {
    if (lm.kind === 'independence_hall') elevation(ctx, lm, true);
    if (lm.kind === 'independence_hall' || lm.kind === 'city_hall') elevation(ctx, lm, false);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new MeshStandardNodeMaterial({ map, vertexColors: true, roughness: 0.752 });
  if (night)
    material.emissiveNode = vec3(0.782, 0.379, 0.136).mul(texture(map).a.oneMinus()).mul(night);
  resources.push(map, material);
  return material;
}
