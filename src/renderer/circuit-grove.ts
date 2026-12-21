import { SeededRng } from '../shared/math';
import type { Track } from '../shared/circuit/track';
import { edge } from '../shared/circuit/ribbon';
import type { Placement } from './nearby-instances';
import type { relief } from './circuit-relief';

export const woodland = ['fir', 'beech', 'spruce', 'birch', 'hazel', 'scree'] as const;
export type Species = (typeof woodland)[number];
const palettes = {
  fir: [0x7c946f, 0x617d66, 0x577366, 0x738669, 0x849d7c],
  beech: [0x97a15c, 0x8a955f, 0xb6aa63, 0x9caa6b, 0x869762],
  spruce: [0x769475, 0x839675, 0x6c896c, 0x779575, 0x5e7c69],
  birch: [0x92a355, 0xbbad61, 0x9ba563, 0xa4b36a, 0x97aa67],
  hazel: [0x889852, 0xb09d59, 0x999245, 0x8d9c56, 0xb5af6e],
  scree: [0x857963, 0x766959, 0x888171, 0x918979, 0x9c886c],
};

function preserveView({ points, id }: Track, x: number, z: number) {
  const origin = points[0]!;
  const dx = x - origin.x,
    dz = z - origin.z;
  const s = dx * origin.rz - dz * origin.rx,
    r = Math.abs(dx * origin.rx + dz * origin.rz);
  if (id === 'south') return s > -143 && s < 264 && r < 41;
  if (id === 'north') return Math.abs(s) < 80 && r < 45;
  return s > -180 && s < 530 && r < 78;
}

export function grove(track: Track, field: ReturnType<typeof relief>) {
  const { points, id } = track;
  const stands: Record<Species, Placement[]> = {
    fir: [],
    beech: [],
    spruce: [],
    birch: [],
    hazel: [],
    scree: [],
  };
  const rng = new SeededRng(36829);
  function plant(kind: Species, x: number, y: number, z: number, h: number, w: number) {
    const palette = palettes[kind];
    const tint = palette[Math.floor(rng.next() * palette.length)]!;
    stands[kind].push({
      center: [x, y, z],
      size: [w, h, w],
      yaw: rng.next() * Math.PI * 2,
      color: tint,
    });
  }

  // Use the actual terrain lattice for the back rows. The treeline
  // follows continuous moisture bands rather than independent colour noise.
  const v = field.geometry.getAttribute('position');
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      z = v.getZ(i);
    if (preserveView(track, x, z)) continue;
    const d = field.closest(x, z).d;
    if (d < 22) continue;
    const slope = Math.sin(x * 0.029 + z * 0.018) + Math.sin(0.049 * z - 0.017 * x);
    const stand = Math.cos(z * 0.041 + x * 0.038) + Math.sin(x * 0.015);
    const density = id === 'gp' && d < 60 ? 0.14 : 0.81;
    if (rng.next() > density + 0.21 * slope) continue;
    const xx = x + rng.range(-3.7, 3.7),
      zz = z + rng.range(-3.7, 3.7);
    const y = field.ground(xx, zz);
    // In the coarse hills a single high point anchors a distant silhouette.
    const fine = Number.isFinite(y);
    const large = rng.next() + (id === 'south' ? 0.22 : 0) + stand * 0.23 > 0.68;
    const height = (large ? rng.range(13, 21) : rng.range(16, 31)) + slope * 2.4;
    plant(
      large ? 'beech' : 'fir',
      fine ? xx : x,
      (fine ? y : v.getY(i)) - 1.2,
      fine ? zz : z,
      height,
      height * rng.range(0.75, 1.13),
    );
  }

  const frequency = id === 'gp' ? 5 : 2;
  for (let i = 0; i < points.length; i += frequency) {
    const p = points[i]!;
    for (const side of [-1, 1]) {
      const wall = edge(p, side * 4);
      const open =
        (id === 'north' &&
          ((side < 0 && p.s > 17800 && p.s < 19600) || (side > 0 && p.s > 13200 && p.s < 14300))) ||
        (id === 'south' && side < 0 && p.grade < -0.046);
      const band = Math.cos(p.s * 0.023 + side) + Math.sin(p.s * 0.067 + side * 1.7);
      function place(kind: Species, away: number, h: number, w: number) {
        const along = rng.range(-2.8, 2.8);
        const x = p.x + p.rx * (wall + away * side) + p.rz * along,
          z = p.z + p.rz * (wall + away * side) - p.rx * along;
        if (preserveView(track, x, z)) return;
        // All foliage fits inside radius 0.46 inclusive of branches.
        // Allow for station spacing before checking every swept face in QA.
        if (field.closest(x, z).d < 0.46 * w + 2.3) return;
        const y = field.ground(x, z);
        if (!Number.isFinite(y) || Math.abs(y - p.y - p.bank * wall) > 10) return;
        plant(kind, x, y - (kind === 'scree' ? 0 : 0.16), z, h, w);
      }
      const full = id !== 'gp' || band > 0.4;
      if (!open && full && band > -1.35) {
        const leafy = rng.next() + 0.31 * band + (id === 'south' ? 0.25 : 0) > 0.6;
        const h = (leafy ? rng.range(11, 17) : rng.range(15, 23)) + band * 1.9;
        place(leafy ? 'birch' : 'spruce', rng.range(11.4, 21), h, h * rng.range(0.78, 1.08));
      }
      if (full && rng.next() > 0.13 + (open ? 0.36 : 0)) {
        const h = rng.range(2.7, 6.25) + band * 0.67;
        place('hazel', rng.range(6.2, 9.5), h, rng.range(5.6, 9.4));
        if (id !== 'gp' && band > 0.58)
          place('hazel', rng.range(7, 11.8), h + 1.45, rng.range(7, 10.4));
      }
      if (id !== 'gp' && Math.cos(p.s * 0.037 + side * 0.69) > 0.72)
        place('scree', rng.range(4.95, 7.5), rng.range(1, 3.3), rng.range(3, 5.75));
    }
  }
  return stands;
}
