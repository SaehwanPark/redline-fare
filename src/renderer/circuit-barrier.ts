import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import type { Track } from '../shared/circuit/track';
import type { Strip } from '../shared/circuit/ribbon';
import type { Disposable } from './mesh-batch';
import type { CircuitBatches } from './circuit-batches';

export function pitStraight(track: Track, i: number) {
  return track.id === 'gp' && (i < 155 || i > track.points.length - 58);
}

// Two runoff wings meet at the inside of the Arena turn. Retain the
// physical red-white faces on both sides of that narrow island, without
// extending either catch fence or its cap into the opposite approach.
export function fitsFence(track: Track, i: number, side: number) {
  return !(track.id === 'gp' && side > 0 && i >= 193 && i <= 209);
}

// The contact face stays flush. Recesses, fasteners and grain are painted
// into it, so a driver can graze the rail at the same point at any height.
function panelMap(wood: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  const rng = new SeededRng(1854);
  const line = (x: number, y: number, w: number, h: number, colour: string) => {
    g.fillStyle = colour;
    g.fillRect(x, y, w, h);
  };
  const bolt = (x: number, y: number) => {
    line(x - 3, y - 3, 8, 9, '#1c262ba1');
    line(x - 3, y - 4, 6, 6, '#414649');
    line(x - 2, y - 4, 4, 2, '#e2dcc6');
  };
  line(0, 0, 1024, 512, '#322b24');
  if (wood) {
    for (let j = 0; j < 4; j++) {
      const top = 4 + j * 62;
      line(0, top, 1024, 57, ['#846145', '#896449', '#7d583c', '#69492e'][j]!);
      line(0, top, 1024, 3, '#c6a077');
      line(0, top + 52, 1024, 5, '#130b064f');
      for (let i = 0; i < 350; i++) {
        const y = top + rng.range(4, 54),
          x = rng.range(-340, 1024),
          extent = rng.range(36, 410);
        g.strokeStyle = i % 2 ? '#190e073d' : '#f1dca827';
        g.lineWidth = rng.range(0.45, 2.4);
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 0.55 * extent, y + rng.range(-4, 4), x + extent, y);
        g.stroke();
      }
      for (let i = 0; i < 7; i++) {
        const x = rng.next() * 1024,
          y = top + rng.range(11, 46);
        for (let k = 0; k < 4; k++) {
          g.strokeStyle = '#39261388';
          g.beginPath();
          g.ellipse(x, y, 3 + k * 5, 1 + k * 1.4, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
      for (let x = 14; x < 1024; x += 512) {
        bolt(x, top + 16);
        bolt(x, top + 41);
      }
    }
  } else {
    for (let j = 0; j < 3; j++) {
      const y = 5 + 82 * j,
        finish = g.createLinearGradient(0, y, 0, y + 82);
      for (const [u, c] of [
        [0, '#5f6e76'],
        [0.04, '#e9ebde'],
        [0.13, '#bec3c1'],
        [0.42, '#89949d'],
        [0.61, '#48505a'],
        [0.68, '#66707b'],
        [0.88, '#bcc2c5'],
        [0.95, '#a5a9a5'],
        [1, '#242c31'],
      ] as const)
        finish.addColorStop(u, c);
      g.fillStyle = finish;
      g.fillRect(0, y, 1024, 82);
      for (let x = 18; x < 1024; x += 256) {
        bolt(x, y + 21);
        bolt(x, y + 63);
        line(x - 12, y, 2, 82, '#32415288');
        line(x - 10, y, 2, 82, '#eeeeee4d');
      }
    }
  }
  // White concrete receives a separate red/white vertex tint.
  line(0, 256, 1024, 256, '#d8d6cb');
  line(0, 260, 1024, 5, '#f2eddf');
  line(0, 472, 1024, 40, '#454040');
  line(0, 473, 1024, 4, '#645950');
  for (let x = 10; x < 1024; x += 512) {
    line(x, 256, 4, 256, '#4c464580');
    line(x + 5, 256, 3, 256, '#f4eeda');
    for (const y of [298, 442]) for (const off of [40, 472]) bolt(x + off, y);
  }
  for (let i = 0; i < 1450; i++) {
    const x = rng.next() * 1024,
      y = rng.range(290, 484);
    line(x, y, 1 + rng.next() * 76, rng.range(0.4, 4), '#13151717');
  }
  const image = g.getImageData(0, 0, 1024, 512);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rng.next() + rng.next() - 1) * 32;
    for (let j = 0; j < 3; j++) image.data[i + j] = image.data[i + j]! + n;
  }
  g.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function barriers(
  track: Track,
  walls: Strip[],
  scene: THREE.Scene,
  resources: Disposable[],
  batches: CircuitBatches,
) {
  const pos: number[] = [],
    uv: number[] = [],
    colour: number[] = [],
    index: number[] = [];
  const historic = track.id === 'south';
  const loops = Math.round(track.length / 6.44);
  const tint = new THREE.Color();
  for (const strip of walls) {
    for (const [k, i] of strip.segments.entries()) {
      const a = track.points[i]!,
        b = track.points[(i + 1) % track.points.length]!;
      const face = !historic && (a.kerb || pitStraight(track, i));
      const base = pos.length / 3;
      tint.setHex(face && Math.floor(i / 2) % 2 === 0 ? 0xe12d27 : 0xffffff);
      for (let j = 0; j < 4; j++) {
        const t = (k * 4 + j) * 3;
        pos.push(strip.xyz[t]!, strip.xyz[t + 1]!, strip.xyz[t + 2]!);
        const high = k % 2 ? j >= 2 : j < 2;
        const u =
          ((j % 2 ? (track.closed ? b.s || track.length : b.s) : a.s) * loops) / track.length;
        uv.push(u, (face ? 0 : 0.5) + (high ? 0.489 : 0.011));
        const ao = high ? 1 : 0.64;
        colour.push(tint.r * ao, tint.g * ao, tint.b * ao);
      }
      index.push(base, base + 2, base + 3, base, base + 3, base + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  batches.add(geo);
  const map = panelMap(historic);
  const mat = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: historic ? 0.87 : 0.61,
    metalness: historic ? 0 : 0.16,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  resources.push(map, mat, geo);
}
