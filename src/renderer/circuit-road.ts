import { rubberTraces } from './circuit-rubber';
import type { CircuitBatches } from './circuit-batches';
import * as THREE from 'three';
import { circuitTiles, edge, type Strip } from '../shared/circuit/ribbon';
import type { Track } from '../shared/circuit/track';
import type { Disposable } from './mesh-batch';

// One repeating atlas across the whole road. UV seams follow the physical bands.
function roadTexture(historic: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  rect(historic ? '#756f66' : '#626266', 0, 0, 1024, 512);
  rect('#b1aa98', 1024, 0, 512, 512);
  rect('#627939', 1536, 0, 256, 512);
  rect('#c6c8c7', 1792, 0, 128, 512);
  rect('#b9b5a8', 1920, 0, 128, 512);
  for (let i = 0; i < 3; i++) {
    const x = 1792 + i * 42;
    rect('#555b61', x, 0, 10, 512);
    rect('#86919a', x + 10, 0, 11, 512);
    rect('#eef4f5', x + 35, 0, 7, 512);
  }
  if (historic) {
    rect('#906848', 1792, 0, 128, 512);
    for (let i = 0; i < 4; i++) {
      const x = 1792 + i * 32;
      rect('#513f31', x, 0, 4, 512);
      rect('#c1a680', x + 4, 0, 3, 512);
      for (let j = 0; j < 8; j++) rect('#61493333', x + 8 + ((i * 3 + j * 7) % 23), j * 61, 1, 128);
    }
  }
  for (let i = 0; i < 512; i += 128) rect('#635f53', 1024, i, 512, 3);
  for (const x of [0, 1024]) {
    const w = x ? 512 : 1024;
    for (const u of [0.365, 0.46, 0.54, 0.635]) {
      const grad = g.createLinearGradient(x + w * u - 55, 0, x + w * u + 55, 0);
      grad.addColorStop(0, '#17192300');
      grad.addColorStop(0.5, '#17192320');
      grad.addColorStop(1, '#17192300');
      g.fillStyle = grad;
      g.fillRect(x + w * u - 55, 0, 110, 512);
    }
    for (const u of [0.018, 0.965]) rect('#f3f0db', x + w * u, 0, w * 0.017, 512);
  }
  let seed = 5907;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 1800; i++) {
    const x = random() * 1536;
    rect(
      random() < 0.5 ? '#0d111512' : '#fff8d908',
      x,
      random() * 512,
      random() * 3,
      random() * 145,
    );
  }
  // Tufts, clover and bare patches blend across the shoulder. Long horizontal
  // strokes tile visibly at driving speed, so vary the footprints in both axes.
  for (let i = 0; i < 1800; i++) {
    const x = 1542 + random() * 244,
      y = random() * 512;
    const bright = random() > 0.46;
    const r = 2 + random() * 9;
    g.fillStyle = bright ? '#c6b9471a' : '#172b1929';
    g.beginPath();
    g.ellipse(x, y, r, r * 0.65, random() * Math.PI, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 5; k++) {
      rect(
        bright ? '#ecdb6c33' : '#4657324c',
        x + random() * 12 - 6,
        y + random() * 8 - 4,
        1.5,
        2 + random() * 4,
      );
    }
  }
  // Worn paint at the kerb edge and tyre deposits on the rumble strip.
  for (let i = 0; i < 880; i++) {
    const x = random() * 128;
    rect('#302a271f', 1920 + x, random() * 512, random() * 3 + 1, random() * 62);
  }
  for (let i = 0; i < 680; i++) {
    const x = i % 2 ? 20 : 986;
    rect('#4a463d5c', x + random() * 15, random() * 512, random() * 2.4, random() * 6);
  }
  // Guardrail bolts, rubber flecks at the edge and light abrasion on the paint.
  for (let k = 0; k < 1200; k++) {
    const r = random();
    const x = k % 2 ? 48 + 115 * r * r : 975 - 115 * r * r;
    rect('#14151a55', x, random() * 512, random() * 2.1, random() * 5.4);
  }
  if (!historic)
    for (let y = 0; y < 512; y += 128) {
      for (let x = 1815; x < 1920; x += 42) {
        rect('#444f55', x, y, 6, 3);
        rect('#eeeeed', x + 2, y, 3, 1);
      }
    }
  const pixels = g.getImageData(0, 0, 2048, 512);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const x = (i / 4) % 2048;
    const grain = (random() - 0.5) * (x >= 1536 && x < 1792 ? 66 : 33);
    for (let j = 0; j < 3; j++) pixels.data[i + j] = pixels.data[i + j]! + grain;
  }
  g.putImageData(pixels, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function buildCircuitRoad(
  track: Track,
  scene: THREE.Scene,
  dispose: Disposable[],
  batches: CircuitBatches,
) {
  const tex = roadTexture(track.id === 'south');
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.86,
  });
  const xyz: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const color = new THREE.Color();
  const repeats = Math.round(track.length / 9);
  const grassRepeats = Math.round(track.length / 13);
  function append(strip: Strip, wall: boolean) {
    const spans = wall ? 1 : 8;
    for (const [k, i] of strip.segments.entries()) {
      const a = track.points[i]!,
        b = track.points[i + 1];
      const v0 = (a.s / track.length) * repeats,
        v1 = ((b?.s ?? track.length) / track.length) * repeats;
      for (let j = 0; j < spans; j++) {
        const start = xyz.length / 3,
          base = k * (spans + 1) * 2 + j * 2;
        const road = j === 3 || j === 4,
          kerb = a.kerb && j > 0 && j < 7 && !road;
        const x = wall ? 1792 : road ? (a.concrete ? 1024 : 0) : kerb ? 1920 : 1536;
        const width = wall || kerb ? 128 : road ? (a.concrete ? 512 : 1024) : 256;
        const u0 = road && j === 4 ? x + width / 2 : x + 5,
          u1 = road && j === 3 ? x + width / 2 : x + width - 5;
        color.setHex(kerb ? (i % 2 ? 0xff3030 : 0xffffff) : 0xffffff);
        for (let l = 0; l < 4; l++) {
          const t = (base + l) * 3;
          xyz.push(strip.xyz[t]!, strip.xyz[t + 1]!, strip.xyz[t + 2]!);
          const grass = !wall && !road && !kerb;
          const p = l % 2 && b ? b : a;
          const band = j - 4 + (l < 2 ? 0 : 1);
          let u = l < 2 ? u0 : u1,
            v = l % 2 ? v1 : v0;
          if (grass) {
            // Match continuous UVs at all seven physical band boundaries.
            const border = band < 0 ? p.left : p.right;
            u = 1547 + (232 * (Math.abs(edge(p, band)) - border)) / p.runoff;
            v *= grassRepeats / repeats;
          }
          uv.push(u / 2048, v);
          const shadow = Math.sin(p.x * 0.096 + p.z * 0.062) * Math.cos(p.z * 0.08);
          const shade = grass
            ? (Math.abs(band) === 4 ? 0.51 : 1) *
              (0.84 + 0.1 * shadow + 0.09 * Math.sin(p.s * 0.51))
            : wall
              ? 0.93 + 0.06 * shadow
              : 0.97 + 0.03 * shadow;
          colors.push(color.r * shade, color.g * shade, color.b * shade);
        }
        indices.push(start, start + 2, start + 3, start, start + 3, start + 1);
      }
    }
  }
  for (const tile of circuitTiles(track)) {
    append(tile.floor, false);
    append(tile.wall, true);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  batches.add(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  dispose.push(geo, mat, tex);
  rubberTraces(track, scene, dispose, batches);
}
