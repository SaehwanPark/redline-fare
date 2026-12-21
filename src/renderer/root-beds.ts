import * as THREE from 'three';
import { SeededRng } from '../shared/math';
import { sidewalk, type Placement } from '../shared/street-border';
import type { WorldLayout } from '../shared/world-layout';
import type { Disposable } from './mesh-batch';
import { createCanvas } from './textures';

function beds() {
  const { canvas, ctx: g } = createCanvas(512);
  const rng = new SeededRng(7726);
  function circle(x: number, y: number, r: number, color: string | CanvasGradient) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  function shade(x: number, y: number, radius: number, colour: string) {
    const shadow = g.createRadialGradient(x, y, 0, x, y, radius);
    shadow.addColorStop(0, colour);
    shadow.addColorStop(1, '#1e1a1400');
    circle(x, y, radius, shadow);
  }
  // Mortared iron grille with paired slots and a deep circular tree well.
  shade(128, 128, 127, '#171619e3');
  for (const [r, c] of [
    [81, '#363433'],
    [79, '#ada591'],
    [77, '#655d52'],
    [71, '#292623'],
  ] as const)
    circle(128, 128, r, c);
  for (let i = 0; i < 64; i++) {
    const a = (Math.PI * i) / 32;
    const d = i % 2 ? 56 : 36;
    g.strokeStyle = '#766e62';
    g.lineWidth = 2.86;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
    g.lineTo(128 + Math.cos(a) * 71, 128 + Math.sin(a) * 71);
    g.stroke();
  }
  circle(128, 128, 42, '#7c7264');
  circle(128, 128, 39, '#634736');
  shade(128, 128, 53, '#151110');
  // Soft soil, roots and a loose rim of leaves in the parks.
  shade(384, 128, 126, '#231b12ea');
  shade(384, 128, 56, '#5e3a22');
  for (let i = 0; i < 1600; i++) {
    const angle = rng.range(0, 6.283);
    const r = rng.range(14, 47) + (i % 4 === 1 ? rng.range(0, 62) : 0);
    const x = 384 + Math.cos(angle) * r,
      y = 128 + Math.sin(angle) * r;
    g.fillStyle = i % 2 ? '#39251367' : i % 5 ? '#a15f394d' : '#e1b7567d';
    g.fillRect(x, y, rng.range(1, 5), rng.range(1, 3));
  }
  // The two contacts under each seat follow the leg centres.
  g.save();
  g.translate(256, 384);
  g.scale(2, 1);
  shade(0, 0, 119, '#221b1a8b');
  for (const x of [-78, 78]) shade(x, 0, 42, '#191615d9');
  g.restore();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

type Street = NonNullable<WorldLayout['street']>;

// Index pavement slabs at load time. Clip the painted well independently
// to each slab so even a split at the trunk leaves the kerb and road clear.
export function footprints(details: Street) {
  const cells = new Map<number, Placement[]>();
  const key = (x: number, z: number) => Math.floor(x / 8) * 1024 + Math.floor(z / 8);
  for (const p of details.borders.props) {
    if (p.size[1] !== sidewalk.height) continue;
    const id = key(p.center[0], p.center[2]);
    const row = cells.get(id);
    if (row) row.push(p);
    else cells.set(id, [p]);
  }
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  function ink(entry: Placement, bench: boolean) {
    const [x, , z] = entry.center;
    let paved = false;
    const positionStart = positions.length,
      indexStart = indices.length,
      uvStart = uvs.length;
    function quad(
      y: number,
      yaw: number,
      u: number,
      v: number,
      hw: number,
      hd: number,
      tile: number,
    ) {
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      const i = positions.length / 3;
      const width = bench ? 0.764 : tile === 0 ? 1.157 : 2.732;
      const depth = bench ? 1.512 : width;
      const a = Math.max(u - hw, -width),
        b = Math.min(u + hw, width);
      const m = Math.max(v - hd, -depth),
        n = Math.min(v + hd, depth);
      if (a >= b || m >= n) return;
      if (Math.abs(u) <= hw + 0.01 && Math.abs(v) <= hd + 0.01) paved = true;
      for (const across of [a, b])
        for (const along of [m, n]) {
          positions.push(x + across * c + along * s, y, z - across * s + along * c);
          if (bench) {
            const diff = entry.yaw - yaw;
            const du = along * Math.cos(diff) + across * Math.sin(diff);
            const dv = across * Math.cos(diff) - along * Math.sin(diff);
            uvs.push(0.5 + (0.494 * du) / depth, 0.25 + (0.244 * dv) / width);
          } else
            uvs.push(0.25 + tile * 0.5 + (0.244 * across) / width, 0.75 + (0.244 * along) / depth);
        }
      indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const slabs = cells.get(key(x + i * 8, z + j * 8));
        if (!slabs) continue;
        for (const p of slabs) {
          const dx = p.center[0] - x,
            dz = p.center[2] - z;
          if (dx * dx + dz * dz > 25) continue;
          const c = Math.cos(p.yaw),
            s = Math.sin(p.yaw);
          quad(
            sidewalk.height + 0.003,
            p.yaw,
            dx * c - dz * s,
            dx * s + dz * c,
            p.size[0] / 2,
            p.size[2] / 2,
            0,
          );
        }
      }
    if (!bench && !paved) {
      // An off-pavement tree can still touch the lip of an adjacent slab.
      // The ground well should disappear underneath it, without a second grille.
      positions.length = positionStart;
      indices.length = indexStart;
      uvs.length = uvStart;
      quad(0.014, entry.yaw, 0, 0, 3, 3, 1);
    }
  }
  for (const tree of details.trees) ink(tree, false);
  for (const seat of details.benches) ink(seat, true);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function plantBeds(details: Street, group: THREE.Group, resources: Disposable[]) {
  const geometry = footprints(details);
  const map = beds();
  const mat = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  group.add(mesh);
  resources.push(map, mat, geometry);
}
