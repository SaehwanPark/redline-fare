import * as THREE from 'three';
import type { WaterZoneDef } from '../shared/city-pack';
import type { WorldLayout } from '../shared/world-layout';
import { landmarkParts } from '../shared/landmark-parts';
import { canopyForm } from './tree-canopy';
import { clubGable, roomLit, sashOffset } from './boathouses';

// West and east distances in metres from the water, at the main tree
// lines and the fronts of the clubs, station, museum and housing blocks.
// Each row stores a vertical interval, a roof-light mask and lit openings.
export const setbacks = [
  [8.4, 2.73],
  [24.9, 8.7],
  [41.4, 19.6],
  [57.9, 36.1],
  [72, 52.3],
  [88, 65.46],
  [103, 83],
  [120, 134],
  [190, 186],
] as const;
const resolution = 4096;
const rows = setbacks.length * 2;

export function reflectionProfile(layout: WorldLayout, w: WaterZoneDef) {
  const data = new Uint8Array(resolution * 4 * rows);
  const step = (w.halfLengthZ * 2) / resolution;
  const start = w.z - w.halfLengthZ;

  function section(
    x: number,
    z: number,
    radius: number,
    column: (u: number) => readonly [number, number, number, number],
  ) {
    const side = x < w.x ? 0 : 1;
    const reach = Math.abs(x - w.x) - w.halfWidthX;
    if (reach < 0 || reach > 211) return;
    let best = 0;
    for (let j = 1; j < setbacks.length; j++)
      if (Math.abs(setbacks[j]![side] - reach) < Math.abs(setbacks[best]![side] - reach)) best = j;
    const offset = (2 * best + side) * resolution;
    const left = Math.max(0, Math.ceil((z - radius - start) / step - 0.5));
    const right = Math.min(resolution - 1, Math.floor((z + radius - start) / step - 0.5));
    for (let i = left; i <= right; i++) {
      const u = start + (i + 0.5) * step - z;
      const [bottom, top, roof, lamps] = column(u);
      const index = 4 * (offset + i);
      if (data[index]! > top * 4) continue;
      data[index] = Math.min(255, Math.round(top * 4));
      data[index + 1] = Math.min(255, Math.round(bottom * 16));
      data[index + 2] = roof;
      data[index + 3] = lamps;
    }
  }
  for (const t of layout.street?.trees ?? []) {
    const form = canopyForm(t.district, t.seed);
    const scale = t.size[0];
    const r = scale * (form === 'column' ? 1.42 : form === 'spreading' ? 3.18 : 2.35);
    const height = scale * (form === 'column' ? 11.4 : form === 'spreading' ? 8.87 : 9.65);
    section(t.center[0], t.center[2], r, (u) => {
      const outline = Math.sqrt(Math.max(0, 1 - (u / r) ** 2));
      const center = (height + scale * 4.6) * 0.5;
      const half = (height - center) * outline;
      return [Math.abs(u) < 0.28 * scale ? 0 : center - half, center + half, 0, 0];
    });
  }
  const facade = (x: number, z: number, r: number, h: number) =>
    section(x, z, r, (u) => [0, h, 0, Math.cos(u * 1.616) > 0.52 ? 87 : 0]);
  for (const b of layout.buildings ?? [])
    facade(
      b.centerX - Math.sign(b.centerX - w.x) * b.halfWidthX,
      b.centerZ,
      b.halfLengthZ,
      b.heightM,
    );
  for (const l of layout.landmarks ?? []) {
    if (l.kind !== 'boathouse_row') {
      facade(l.x - Math.sign(l.x - w.x) * l.halfWidthX, l.z, l.halfLengthZ, l.heightM);
      continue;
    }
    for (const [index, house] of landmarkParts(l).entries()) {
      const half = house.length * 0.5;
      const { pair, rise } = clubGable(index);
      section(l.x - house.width * 0.5, l.z + house.z, half, (u) => {
        const run = Math.abs(u) / half;
        const ridge = pair ? 1 - Math.abs(run * 2 - 1) : 1 - run;
        let glow = 0;
        for (let k = 0; k < 6; k++) {
          const center = sashOffset(house.length, k);
          if (Math.abs(u - center) < 0.91 && roomLit(index, k, -1)) glow = 216;
        }
        return [0, house.height + rise * ridge, 255, glow];
      });
    }
  }
  const tex = new THREE.DataTexture(data, resolution, rows, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
