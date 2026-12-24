import * as THREE from 'three';
import type { Node } from 'three/webgpu';
import { attribute, float, fract, fwidth, smoothstep, step, texture, uv, vec2 } from 'three/tsl';
import { SeededRng } from '../shared/math';
import type { Track } from '../shared/circuit/track';
import { createCanvas } from './textures';
import type { Disposable } from './mesh-batch';

const across = 5.6,
  length = 12.86;
const slots = 28;
type Pen = CanvasRenderingContext2D;

// In the atlas the car faces upwards. Two separate channels of pigment
// leave the aggregate, skid marks and headlamps visible through the paint.
function box(c: Pen, j: number, mask = true) {
  c.fillStyle = mask ? '#f00' : '#efeee4';
  c.fillRect(-1.3, -0.15, 2.6, 0.15);
  for (const side of [-1, 1]) c.fillRect(side * 1.23 - 0.07, 0, 0.14, 1.1);
  c.fillStyle = mask ? '#0f0' : '#fcb82a';
  c.fillRect(-0.3, 0.33, 0.6, 0.15);
  c.fillStyle = mask ? '#c00000' : '#d7d4cd';
  c.font = 'bold 100px monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.save();
  c.translate(j % 2 ? 1.944 : -1.944, 0.418);
  c.scale(0.00683, 0.0111);
  c.fillText(String(j + 1).padStart(2, '0'), 0, 0);
  c.restore();
}

// The emergency renderer uses an ordinary colour atlas instead of TSL.
const origin = 124;
export function drawSimpleGrid(c: Pen, track: Track) {
  c.fillStyle = '#656463';
  c.fillRect(0, 8, 512, 2040);
  c.fillStyle = '#efeee4';
  for (const x of [4, 502]) c.fillRect(x, 8, 6, 2040);
  c.save();
  const half = track.points[0]!.left;
  c.translate(256, origin);
  c.scale(256 / half, 10);
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? '#182636' : '#efeee4';
      c.fillRect(((i - 20) * half) / 20, -(j + 1) * 0.32, half / 20, 0.32);
    }
  if (track.id === 'gp')
    for (let j = 0; j < slots; j++) {
      const p = track.points[track.points.length - 3 - 2 * j]!;
      c.save();
      c.translate(j % 2 ? 3.8 : -3.8, track.length - p.s);
      box(c, j, false);
      c.restore();
    }
  c.restore();
}

export function simpleGridUV(track: Track, i: number, band: number, uv: number[]) {
  const n = track.points.length;
  if (i !== 0 && (track.id !== 'gp' || i < n - 2 * slots - 2)) return false;
  const start = i ? track.length : 0;
  const a = 1 - (origin + 10 * (start - track.points[i]!.s)) / 2048;
  const b = 1 - (origin + 10 * (start - (track.points[i + 1]?.s ?? track.length))) / 2048;
  const x = (1 + band) * 0.5,
    y = x + 0.5;
  uv.push(x, a, y, a, y, b, x, a, y, b, x, b);
  return true;
}

function launch(c: Pen, x: number, start: number, rng: SeededRng) {
  const skid = rng.range(2.57, 8.37);
  const drift = rng.range(-0.338, 0.338);
  const opacity = rng.range(0.073, 0.264);
  const coat = c.createLinearGradient(0, start, 0, start - skid);
  coat.addColorStop(0, '#0000ff00');
  coat.addColorStop(0.038, '#0000ff');
  coat.addColorStop(0.238, '#0000ffae');
  coat.addColorStop(1, '#0000ff00');
  c.strokeStyle = coat;
  c.globalAlpha = opacity;
  c.lineWidth = rng.range(0.155, 0.324);
  for (const sign of [-1, 1]) {
    const u = x + sign * rng.range(0.692, 0.864);
    c.beginPath();
    c.moveTo(u, start);
    c.bezierCurveTo(
      u,
      start - 0.75,
      u + drift * 0.26,
      start - skid * 0.71,
      u + drift,
      start - skid,
    );
    c.stroke();
  }
  c.globalAlpha = 1;
}

function startingPlaces() {
  const { canvas, ctx: c } = createCanvas(2048);
  const rng = new SeededRng(907);
  c.fillStyle = '#000';
  c.fillRect(0, 0, 2048, 2048);
  for (let j = 0; j < slots; j++) {
    c.save();
    c.translate(((j % 8) + 0.5) * 256, (Math.floor(j / 8) + 0.5) * 512);
    c.scale(256 / across, 512 / length);
    c.beginPath();
    c.rect(-across / 2 + 0.073, -length / 2 + 0.11, across - 0.146, length - 0.22);
    c.clip();
    box(c, j);
    c.globalCompositeOperation = 'lighter';
    // Several starts in the same box leave pairs of diverging marks,
    // small dark service stains, and lighter travel between the axles.
    for (let k = 0; k < 13; k++) {
      launch(c, rng.range(-0.178, 0.178), rng.range(0.68, 1.26) + (k % 2) * 2.57, rng);
    }
    const stain = c.createRadialGradient(0, 1.83, 0, 0, 1.83, 1.961);
    stain.addColorStop(0, '#0000ff56');
    stain.addColorStop(1, '#0000ff00');
    c.fillStyle = stain;
    c.fillRect(-2, -0.21, 4, 4);
    for (let n = 0; n < 62; n++) {
      c.fillStyle = n % 3 === 0 ? '#0000ff4f' : '#0000ff20';
      const r = rng.range(0.013, 0.076);
      c.beginPath();
      c.ellipse(
        rng.range(-0.53, 0.53),
        rng.range(0.467, 3.4),
        r,
        r * rng.range(0.48, 1.9),
        rng.next(),
        0,
        2 * Math.PI,
      );
      c.fill();
    }
    c.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  return map;
}

// Average alternating unit squares over the pixel footprint. The signed
// integral is triangular: +1 through one cell, -1 through the next.
// This keeps the chequers legible without a hard on/off edge in motion.
function alternation(t: Node<'float'>) {
  const width = fwidth(t).clamp(0.001, 2);
  const integral = (p: Node<'float'>) => fract(p.mul(0.5)).mul(2).sub(1).abs();
  const half = width.mul(0.5);
  return integral(t.sub(half))
    .sub(integral(t.add(half)))
    .div(width)
    .clamp(-1, 1);
}

// Use the very same stations as the old painted quads. Keeping the
// fractional station in the road buffer avoids accumulating a pitch error
// along the grid. Every tyre sees pigment at the physical surface height.
export function gridPaint(track: Track, resources: Disposable[]) {
  const lateral = uv().x,
    s = uv().y;
  if (!track.closed) {
    const edge = fwidth(lateral).mul(0.5).clamp(0.002, 0.08);
    const yellow = smoothstep(float(0.075).sub(edge), edge.add(0.075), lateral.abs()).oneMinus();
    const line = s.abs().min(s.sub(track.length).abs());
    return {
      white: smoothstep(0.14, 0.22, line).oneMinus(),
      yellow,
      black: float(0),
      stain: float(0),
    };
  }
  const half = track.points[0]!.left;
  const x = lateral.add(half).mul(20 / half);
  const y = s.min(1).div(0.32);
  const aa = fwidth(s).mul(0.66).clamp(0.001, 0.193);
  const finish = smoothstep(float(0.64).sub(aa), aa.add(0.64), s).oneMinus();
  const check = alternation(x).mul(alternation(y)).mul(0.5).add(0.5);
  const white = finish.mul(check);
  const black = finish.sub(white);
  const empty = float(0);
  if (track.id !== 'gp') return { white, black, yellow: empty, stain: empty };

  const map = startingPlaces();
  resources.push(map);
  const back = attribute('passes', 'vec4').z;
  const side = step(0, lateral);
  const relative = back.sub(side.mul(2)).sub(3);
  const row = relative.mul(0.25).round();
  const slot = row.mul(2).add(side);
  const d = row
    .mul(4)
    .sub(relative)
    .mul(track.length / track.points.length);
  const u = lateral.sub(side.mul(7.6).sub(3.8)).div(across);
  const v = d.div(length);
  const valid = step(0, slot)
    .mul(step(slot, slots - 1))
    .mul(smoothstep(0.461, 0.49, u.abs().max(v.abs())).oneMinus());
  const cell = slot.clamp(0, slots - 1);
  const col = cell.mod(8),
    band = cell.div(8).floor();
  const address = vec2(
    col.add(0.5).add(u.clamp(-0.48, 0.48)).div(8),
    band.add(0.5).sub(v.clamp(-0.48, 0.48)).div(4).oneMinus(),
  );
  const marks = texture(map, address).rgb.mul(valid);
  return { white: white.add(marks.r), black, yellow: marks.g, stain: marks.b };
}
