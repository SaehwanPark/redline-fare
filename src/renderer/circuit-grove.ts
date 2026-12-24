import { historicSpans } from './circuit-location';
import { SeededRng } from '../shared/math';
import type { Track } from '../shared/circuit/track';
import { edge } from '../shared/circuit/ribbon';
import type { Placement } from './nearby-instances';
import type { relief } from './circuit-relief';

export const woodland = ['fir', 'beech', 'spruce', 'birch', 'hazel', 'scree', 'bracken'] as const;
export type Plant = Placement & { readonly grade?: readonly [number, number] };
export type Species = (typeof woodland)[number];
const palettes = {
  fir: [0x759372, 0x6a876e, 0x658471, 0x70896b, 0x869b7d],
  beech: [0x8ca462, 0x8a9d71, 0x99a460, 0x9aa86e, 0x7a965b],
  spruce: [0x6e9175, 0x819a75, 0x799672, 0x70987d, 0x66846c],
  birch: [0x809d56, 0xa1aa62, 0x71965b, 0x8fa768, 0x7f9e71],
  hazel: [0x7b944c, 0x988d51, 0x86a05b, 0x789452, 0x97aa66],
  bracken: [0x9a9858, 0x9fa364, 0x7a8c47, 0x829b59, 0x6e8a4d],
  scree: [0x827f76, 0x81837e, 0x8a8b7a, 0x767069, 0x838169],
};

function preserveView({ points, id }: Track, x: number, z: number) {
  const origin = points[0]!;
  const dx = x - origin.x,
    dz = z - origin.z;
  const s = dx * origin.rz - dz * origin.rx,
    r = Math.abs(dx * origin.rx + dz * origin.rz);
  if (id === 'haruna') {
    // Leave the summit meadow and the terraced valley below the last bends open.
    const meadow = s < 1320 && r < 52 + 27 * Math.sin(s * 0.008) + 13 * Math.cos(s * 0.027);
    return meadow || (x > 1120 && z < -825 && z > -1170);
  }
  if (id === 'south') return s > -143 && s < 264 && r < 41;
  if (id === 'north') return Math.abs(s) < 80 && r < 45;
  return s > -180 && s < 530 && r < 78;
}

export function grove(track: Track, field: ReturnType<typeof relief>) {
  const { points, id } = track;
  const stands: Record<Species, Plant[]> = {
    fir: [],
    beech: [],
    spruce: [],
    birch: [],
    hazel: [],
    scree: [],
    bracken: [],
  };
  const rng = new SeededRng(36829);
  function plant(
    kind: Species,
    x: number,
    y: number,
    z: number,
    h: number,
    w: number,
    source = rng,
  ) {
    const palette = palettes[kind];
    let tint = palette[Math.floor(source.next() * palette.length)]!;
    if (id === 'haruna') {
      if (kind === 'spruce' || kind === 'fir') {
        w *= 0.78;
        h *= 1.13;
      } else if (kind === 'birch' || kind === 'beech') {
        const crown = Math.cos(0.041 * x + 0.031 * z) + Math.sin(0.066 * z - 0.052 * x);
        if (crown > 1.25) tint = crown > 1.67 ? 0xb95530 : 0xd29438;
      }
    }
    let grade: Plant['grade'];
    if (kind === 'bracken') {
      // Lay the clump on the local slope, keeping the fronds upright.
      const r = w * 0.26;
      const dx = (field.ground(x + r, z) - field.ground(x - r, z)) / (2 * r);
      const dz = (field.ground(x, z + r) - field.ground(x, z - r)) / (2 * r);
      if (Number.isFinite(dx + dz)) grade = [dx, dz];
    }
    stands[kind].push({
      ...(grade ? { grade } : {}),
      center: [x, y, z],
      size: [w, h, w],
      yaw: source.next() * Math.PI * 2,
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
      // Mipmaps drop thin trunks on distant peaks. Seat the first opaque
      // branches of the coarse Haruna forest against the ridge.
      (fine ? y : v.getY(i)) - (id === 'haruna' && !fine ? height * (large ? 0.31 : 0.19) : 1.2),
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
        const wood = id === 'haruna' && p.s > 1170 && p.s < 8310;
        place(
          leafy ? 'birch' : 'spruce',
          wood ? rng.range(8.6, 16) : rng.range(11.4, 21),
          h,
          h * rng.range(0.78, 1.08),
        );
        if (wood && band > 0.48)
          place('spruce', rng.range(7.3, 10.6), rng.range(13, 22), rng.range(6, 10));
      }
      if (full && rng.next() > 0.13 + (open ? 0.36 : 0)) {
        const h = rng.range(1.8, 5.9) + band * 0.62;
        place('hazel', rng.range(5.9, 10.1), h, Math.min(h * 2.12, rng.range(4.9, 8.9)));
        if (id !== 'gp' && band > 0.58)
          place(
            'hazel',
            rng.range(7, 11.8),
            h + 0.94,
            Math.min((h + 0.94) * 2.1, rng.range(7, 10.4)),
          );
      }
      if (id !== 'gp' && Math.cos(p.s * 0.037 + side * 0.69) > 0.72)
        place('scree', rng.range(4.95, 7.5), rng.range(1, 3.3), rng.range(3, 5.75));
    }
  }
  // Broken drifts of wild grass fill wet hollows and taper off at the
  // drier sides of a cutting. A separate seed keeps the upper stand intact.
  const tuft = new SeededRng(124103);
  for (const p of points) {
    for (const side of [-1, 1]) {
      const shadow = Math.cos(p.s * 0.125 + side) + Math.sin(p.s * 0.039 + 0.8 * side);
      if (tuft.next() < (id === 'gp' ? 0.66 : 0.27) + 0.16 * shadow) continue;
      const n = shadow < 0.21 ? 3 : 1;
      for (let j = 0; j < n; j++) {
        const w = tuft.range(3.8, 7.8);
        const away = 0.46 * w + 2.62 + tuft.range(0.41, 4.37) + j * 4.8;
        const r = edge(p, side * 4) + away * side;
        const u = tuft.range(-2, 2);
        const x = p.x + r * p.rx + p.rz * u,
          z = p.z + r * p.rz - p.rx * u;
        if (preserveView(track, x, z) || field.closest(x, z).d < 0.46 * w + 2.3) continue;
        const y = field.ground(x, z);
        if (!Number.isFinite(y) || Math.abs(y - p.y - p.bank * r) > 10) continue;
        const h = tuft.range(0.71, id === 'south' ? 2.61 : 2.1);
        plant('bracken', x, y, z, h, w, tuft);
      }
    }
  }
  if (id === 'south') {
    // Clear the approaches to the three historic crossings, without
    // changing the deterministic distribution elsewhere on the course.
    const crossings = historicSpans.map((i) => points[i]!);
    for (const kind of woodland)
      stands[kind] = stands[kind].filter((tree) => {
        const [x, , z] = tree.center;
        const radius = 0.46 * tree.size[0];
        return crossings.every((p) => {
          const dx = x - p.x,
            dz = z - p.z;
          return (
            Math.abs(dx * p.rx + dz * p.rz) > 43 + radius ||
            Math.abs(dx * p.rz - dz * p.rx) > 4 + radius
          );
        });
      });
  }
  return stands;
}
