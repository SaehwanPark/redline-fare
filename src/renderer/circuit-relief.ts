import * as THREE from 'three';
import { clamp, clamp01 } from '../shared/math';
import type { Station, Track } from '../shared/circuit/track';
import { edge } from '../shared/circuit/ribbon';

const step = 32,
  fine = 8,
  stride = 65536;
const key = (x: number, z: number) => x * stride + z;
type Sample = { y: number; d: number; next: number };

// Sample the centreline on a coarse lattice beyond the maximum daylight
// fog range. Diffusion across the watershed prevents cliffs where the
// nearest arm of a valley changes by hundreds of metres in elevation.
function uplands({ points, id }: Track) {
  const land = new Map<number, Sample>();
  for (let i = 0; i < points.length; i += 8) {
    const p = points[i]!,
      cx = Math.round(p.x / step),
      cz = Math.round(p.z / step);
    for (let x = cx - 26; x <= cx + 26; x++)
      for (let z = cz - 26; z <= cz + 26; z++) {
        const k = key(x, z),
          h = land.get(k);
        const d2 = (p.x - x * step) ** 2 + (p.z - z * step) ** 2;
        if (!h) land.set(k, { d: d2, y: p.y, next: 0 });
        else if (d2 < h.d) {
          h.d = d2;
          h.y = p.y;
        }
      }
  }
  for (const h of land.values()) h.d = Math.sqrt(h.d);
  for (let i = 0; i < 12; i++) {
    for (const [k, h] of land) {
      const average =
        ((land.get(k - 1)?.y ?? h.y) +
          (land.get(k + 1)?.y ?? h.y) +
          (land.get(k - stride)?.y ?? h.y) +
          (land.get(k + stride)?.y ?? h.y)) /
        4;
      h.next = h.y + (average - h.y) * clamp((h.d - 8) / 95, 0.03, 0.8);
    }
    for (const h of land.values()) h.y = h.next;
  }
  for (const [k, h] of land) {
    const gx = Math.round(k / stride),
      x = gx * step,
      z = (k - gx * stride) * step;
    // Broad rolling ridges beyond the forest. The GP paddock sits on
    // flatter ground, with distant spurs of the surrounding uplands.
    const ridge =
      0.117 +
      Math.cos(0.008 * x + 0.007 * z) * 0.056 +
      Math.sin(0.011 * z - 0.003 * x) * 0.071 +
      Math.sin(0.022 * x + 0.018 * z) * 0.014;
    const extent = 332 * Math.tanh(h.d / 332);
    h.y += extent * ridge * (id === 'gp' ? 0.49 : id === 'south' ? 1.1 : 0.91);
    if (id === 'haruna') {
      // A distant game silhouette beyond the measured strip. Keep the near
      // lattice and the surveyed profile unchanged under the wheel path.
      const ridgeLine =
        Math.cos(x * 0.024 - z * 0.013) * 0.084 + Math.sin(z * 0.045 + x * 0.016) * 0.049;
      const cone = Math.max(0, 1 - Math.hypot(x + 1360, z - 1700) / 292);
      h.y += clamp((h.d - 76) / 220, 0, 1) * (extent * (0.14 + ridgeLine) + cone ** 1.28 * 183);
    }
  }
  return land;
}

// A conservative distance from the whole swept road, including the other
// arm of a hairpin. max(radius) bounds both ends of each wall segment.
function corridor({ points }: Track) {
  const cells = new Map<number, Station[]>();
  for (const p of points) {
    const cx = Math.floor(p.x / step),
      cz = Math.floor(p.z / step);
    for (let x = cx - 2; x <= cx + 2; x++)
      for (let z = cz - 2; z <= cz + 2; z++) {
        const k = key(x, z),
          group = cells.get(k);
        if (group) group.push(p);
        else cells.set(k, [p]);
      }
  }
  return (x: number, z: number) => {
    let d = 64,
      y = Infinity;
    const near = cells.get(key(Math.floor(x / step), Math.floor(z / step)));
    if (near)
      for (const p of near) {
        const dx = x - p.x,
          dz = z - p.z,
          side = dx * p.rx + dz * p.rz;
        const r = edge(p, side < 0 ? -4 : 4);
        const gap = Math.sqrt(dx * dx + dz * dz) - Math.abs(r);
        d = Math.min(d, gap);
        if (gap > 48) continue;
        const shoulder = p.y + p.bank * r;
        y = Math.min(y, shoulder - 1.65 + Math.max(gap - 6, 0) * 0.51);
      }
    return { d, y };
  };
}

function reliefColor(c: THREE.Color, x: number, z: number, d: number, y: number) {
  const heath = Math.cos(0.033 * x + 0.019 * z) + Math.sin(0.082 * z - 0.041 * x);
  const grove = clamp01((d - 7) / 18);
  c.setHex(heath < -0.78 ? 0x998856 : heath > 1.18 ? 0x778549 : 0x808448);
  c.multiplyScalar(
    0.98 - 0.44 * grove + 0.12 * Math.cos(z * 0.029) + 0.07 * Math.cos(y * 0.45 + x),
  );
  const haze = clamp01((d - 38) / 64);
  c.r += 0.016 * haze;
  c.g += 0.036 * haze;
  c.b += 0.041 * haze;
}

// Refine only the ribbon around the track. Coarse triangles touching it
// share every boundary vertex, including the three intermediate samples.
export function relief(track: Track) {
  const land = uplands(track),
    closest = corridor(track);
  const geometry = new THREE.BufferGeometry();
  const position: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const vertices = new Map<number, number>();
  const c = new THREE.Color();
  function vertex(x: number, z: number) {
    const k = key(x, z);
    const old = vertices.get(k);
    if (old !== undefined) return old;
    const i = position.length / 3;
    const gx = Math.floor(x / step),
      gz = Math.floor(z / step);
    const p = key(gx, gz),
      a = land.get(p)!;
    const b = land.get(p + stride) ?? a,
      h = land.get(p + 1) ?? a,
      f = land.get(p + 1 + stride) ?? a;
    const u = x / step - gx,
      v = z / step - gz;
    let y = (a.y * (1 - u) + b.y * u) * (1 - v) + (h.y * (1 - u) + f.y * u) * v;
    let d = a.d;
    if (a.d < 108) {
      const road = closest(x, z);
      d = road.d;
      const wave = Math.sin(x * 0.072 + z * 0.097) * 0.81 + Math.cos(x * 0.168 - z * 0.071) * 0.48;
      const slope = Math.max(0, d - 9);
      if (d < 43) {
        const near = road.y - slope * (0.196 + wave * 0.185);
        y = Math.min(road.y, near + (y - near) * clamp01((d - 15) / 28));
      }
      y += wave * clamp01((d - 10) / 12) * clamp01((60 - d) / 14);
    }
    reliefColor(c, x, z, d, y);
    colors.push(c.r, c.g, c.b);
    position.push(x, y, z);
    vertices.set(k, i);
    return i;
  }
  const detailed = (k: number) => (land.get(k)?.d ?? Infinity) < 160;
  for (const k of land.keys()) {
    if (!land.has(k + 1) || !land.has(k + stride) || !land.has(k + stride + 1)) continue;
    const gx = Math.round(k / stride),
      x = gx * step,
      z = (k - gx * stride) * step;
    const dense = detailed(k);
    const size = dense ? fine : step;
    if (
      !dense &&
      (detailed(k - 1) || detailed(k + 1) || detailed(k - stride) || detailed(k + stride))
    ) {
      const mid = vertex(x + 16, z + 16);
      const fan = (sx: number, sz: number, dx: number, dz: number, n: number) => {
        const inc = detailed(n) ? fine : step;
        for (let i = 0; i < step; i += inc)
          indices.push(
            mid,
            vertex(sx + dx * i, sz + dz * i),
            vertex(sx + dx * (i + inc), sz + dz * (i + inc)),
          );
      };
      fan(x, z, 0, 1, k - stride);
      fan(x, z + step, 1, 0, k + 1);
      fan(x + step, z + step, 0, -1, k + stride);
      fan(x + step, z, -1, 0, k - 1);
      continue;
    }
    for (let j = x; j < x + step; j += size)
      for (let l = z; l < z + step; l += size) {
        const a = vertex(j, l),
          b = vertex(j, l + size),
          c = vertex(j + size, l),
          d = vertex(j + size, l + size);
        indices.push(a, b, c, c, b, d);
      }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Place roots on the same diagonal as the fine terrain triangles. No
  // separate height noise, even for the undergrowth and distant tree line.
  function ground(x: number, z: number) {
    const a = Math.floor(x / fine) * fine,
      b = Math.floor(z / fine) * fine;
    const elevation = (x: number, z: number) => {
      const i = vertices.get(key(x, z));
      return i === undefined ? NaN : position[i * 3 + 1]!;
    };
    const u = (x - a) / fine,
      v = (z - b) / fine;
    const left = elevation(a, b + fine),
      right = elevation(a + fine, b);
    return u + v < 1
      ? elevation(a, b) * (1 - u - v) + u * right + v * left
      : elevation(a + fine, b + fine) * (u + v - 1) + (1 - u) * left + (1 - v) * right;
  }
  return { geometry, closest, ground };
}
