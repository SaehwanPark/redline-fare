import * as THREE from 'three';
import type { Disposable, Point } from './mesh-batch';
import { offset, historicSpans } from './circuit-location';
import type { Track } from '../shared/circuit/track';
import { SeededRng } from '../shared/math';

// Painted pit numbers, hand-lettered bridge signs and checkered borders.
// Original decoration for the historic variant. No modern race sponsors.
export function enamel({ points }: Track, scene: THREE.Scene, resources: Disposable[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const g = canvas.getContext('2d')!;
  const rng = new SeededRng(38723);
  const pos: number[] = [],
    uv: number[] = [],
    ids: number[] = [];
  const paper = '#f0e4c5',
    red = '#a03a21',
    pine = '#174538',
    dark = '#202b32';
  const add = (a: Point, b: Point, h: number, x: number, y: number, w: number, height: number) => {
    const k = pos.length / 3;
    pos.push(...a, ...b, a[0], a[1] + h, a[2], b[0], b[1] + h, b[2]);
    const left = (x + 1) / 1024,
      right = (x + w - 1) / 1024,
      bottom = 1 - (y + height - 1) / 1024,
      top = 1 - (y + 1) / 1024;
    uv.push(left, bottom, right, bottom, left, top, right, top);
    ids.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  };
  g.textAlign = 'center';
  g.fillStyle = paper;
  g.fillRect(0, 0, 1024, 1024);
  for (const [i, text] of ['SÜDSCHLEIFE', 'REDLINE  •  1968', 'MOTORSPORT'].entries()) {
    const y = i * 144;
    const bg = [pine, red, dark][i]!;
    g.fillStyle = bg;
    g.fillRect(0, y, 1024, 144);
    g.strokeStyle = paper;
    g.lineWidth = 3;
    g.strokeRect(9, y + 9, 1006, 126);
    g.fillStyle = paper;
    g.font = 'bold 91px Georgia';
    g.fillText(text, 512, y + 104, 835);
    for (const k of [24, 928])
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++)
          if ((a + b) % 2 === 0) g.fillRect(k + 18 * a, y + 36 + 18 * b, 18, 18);
    const p = points[historicSpans[i]!]!;
    const z = historicSpans[i] === 1961 ? -1.68 : -3.45;
    add(offset(p, -5.57, 6.23, z), offset(p, 5.57, 6.23, z), 1.56, 0, y, 1024, 144);
  }
  for (let n = 0; n < 50; n++) {
    const p = points[(points.length + (n - 16) * 2) % points.length]!;
    const x = (n % 10) * 102,
      y = 442 + Math.floor(n / 10) * 111;
    g.fillStyle = n % 7 === 0 ? red : pine;
    g.fillRect(x, y, 102, 106);
    g.fillStyle = paper;
    g.fillRect(x + 5, y + 5, 92, 96);
    g.fillStyle = dark;
    g.font = '900 70px Georgia';
    g.fillText(String(n + 1), x + 51, y + 77, 86);
    add(offset(p, -14.89, 2.24, -2.87), offset(p, -14.89, 2.24, -1.97), 0.93, x, y, 102, 106);
  }
  for (let i = 0; i < 44000; i++) {
    g.fillStyle = i % 2 ? '#ebdfb630' : '#22150e2e';
    g.fillRect(rng.range(0, 1024), rng.range(0, 1024), rng.range(0.33, 2.66), rng.range(0.2, 1.88));
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(ids);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ map, side: THREE.FrontSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  resources.push(map, mat, geo);
}
