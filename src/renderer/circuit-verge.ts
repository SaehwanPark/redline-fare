import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import type { Disposable } from './mesh-batch';

// A seamless patch of turf projected onto all the surrounding hills. The UVs
// stay in world metres so there are no seams or scale changes between cells.
export function hillside(geo: THREE.BufferGeometry, resources: Disposable[]) {
  const uv: number[] = [];
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) uv.push(pos.getX(i) / 24, pos.getZ(i) / 24);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const size = 512,
    rng = new SeededRng(339);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#e8e8e3';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const x = rng.next() * size,
      y = rng.next() * size;
    const r = rng.range(3, i < 140 ? 65 : 16);
    const turn = rng.next() * Math.PI;
    g.fillStyle = rng.next() > 0.6 ? '#fff6af48' : '#17312d22';
    for (let dx = -size; dx <= size; dx += size)
      for (let dy = -size; dy <= size; dy += size) {
        if (x + dx < -r || x + dx > size + r || y + dy < -r || y + dy > size + r) continue;
        g.beginPath();
        g.ellipse(x + dx, y + dy, r, r * 0.57, turn, 0, 2 * Math.PI);
        g.fill();
      }
  }
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const shade = (rng.next() + rng.next() - 1) * 86;
    for (let j = 0; j < 3; j++) img.data[i + j] = img.data[i + j]! + shade;
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  resources.push(map, mat);
  return mesh;
}
