import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { vergeScan } from './verge-scan';
import { Vector3 } from 'three';
import { circuitTiles, edge, rise } from '../../src/shared/circuit/ribbon';
import { parseTrack, TrackPosition, type Track } from '../../src/shared/circuit/track';
import { grassRoots, tuft } from '../../src/renderer/track-grass';
import { offset } from '../../src/renderer/circuit-location';
import { sourceRevision } from '../headless/revision';

const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/rubber';
mkdirSync(dir, { recursive: true });
const cell = 8;
const index = (x: number) => Math.floor(x / cell);
const key = (x: number, z: number) => x * 65536 + z;
type Tiles = ReturnType<typeof circuitTiles>;
type Face = { p: Vector3; u: Vector3; v: Vector3; normal: Vector3; station: number };

// Project vertically onto the closest physical triangle, including the
// adjoining station and without folding a bridge onto the lower roadway.
function deck(tiles: Tiles) {
  const table = new Map<number, Face[]>();
  for (const { floor } of tiles) {
    const vertex = (k: number) => new Vector3().fromArray(floor.xyz, 3 * floor.indices[k]!);
    for (let i = 0; i < floor.indices.length; i += 3) {
      const p = vertex(i),
        b = vertex(i + 1),
        c = vertex(i + 2);
      const u = b.clone().sub(p),
        v = c.clone().sub(p);
      const normal = new Vector3().crossVectors(u, v).normalize();
      const face = { p, u, v, normal, station: floor.segments[Math.floor(i / 48)]! };
      for (let z = index(Math.min(p.z, b.z, c.z)); z <= index(Math.max(p.z, b.z, c.z)); z++)
        for (let x = index(Math.min(p.x, b.x, c.x)); x <= index(Math.max(p.x, b.x, c.x)); x++) {
          const id = key(x, z);
          let bin = table.get(id);
          if (!bin) table.set(id, (bin = []));
          bin.push(face);
        }
    }
  }
  return (sample: Vector3) => {
    let gap = Infinity,
      station = -1;
    for (const { p, u, v, normal, station: k } of table.get(
      key(index(sample.x), index(sample.z)),
    ) ?? []) {
      const det = u.x * v.z - u.z * v.x;
      const x = sample.x - p.x,
        z = sample.z - p.z;
      const a = (x * v.z - z * v.x) / det,
        b = (z * u.x - x * u.z) / det;
      if (a < -1e-5 || b < -1e-5 || a + b > 1.00001) continue;
      const distance = Math.abs(x * normal.x + (sample.y - p.y) * normal.y + z * normal.z);
      if (distance < gap) {
        gap = distance;
        station = k;
      }
    }
    assert(station >= 0, 'No floor for ' + sample.toArray());
    return { gap, station };
  };
}

// Match the old quad corners and their centre. Interpolate the new
// graphic from metre coordinates on the Float32 triangles used by Chrome.
function paintStudy(track: Track, surface: ReturnType<typeof deck>) {
  const n = track.points.length;
  let previous = 0,
    current = 0,
    shift = 0;
  const rows: {
    i: number;
    x: number;
    along: number;
    width: number;
    length: number;
    points: number[][];
  }[] = [];
  function patch(i: number, x: number, along: number, width: number, length: number) {
    const base = track.points[i]!;
    const points = [];
    for (const [across, d] of [
      [0, 0.5],
      [-0.5, 0],
      [-0.5, 1],
      [0.5, 0],
      [0.5, 1],
    ] as const) {
      const u = x + width * across,
        s = along + d * length;
      const old = new Vector3(...offset(base, u, i ? 0.032 : 0.036, s));
      const direction = s >= 0 ? 1 : -1;
      const k = (i + direction + n) % n;
      const p = track.points[k]!;
      // In the GP atlas the grid is centred on every other station.
      const pitch = i ? track.length / n : p.s;
      const t = Math.abs(s) / pitch;
      const left = s < 0 ? p : base,
        right = s < 0 ? base : p;
      // Solve the two affine UV maps separately. The road narrows
      // immediately after the northern finish and its outer corners can
      // project into the adjacent band. A bilinear quad does not match it.
      const time = s >= 0 ? t : 1 - t;
      const coord = (p: typeof base, j: number) => Math.fround(edge(p, j));
      const edgeAt = (j: number) => coord(left, j) * (1 - time) + coord(right, j) * time;
      let l = -4;
      while (l < 3 && u > edgeAt(l + 1)) l++;
      const r = l + 1;
      const corner = (pt: typeof base, j: number) => {
        const lat = edge(pt, j);
        return new Vector3(
          Math.fround(pt.x + pt.rx * lat),
          Math.fround(pt.y + rise(pt, j)),
          Math.fround(pt.z + pt.rz * lat),
        );
      };
      const diagonal = coord(left, l) * (1 - time) + coord(right, r) * time;
      const before = u <= diagonal;
      const w = before
        ? (u - edgeAt(l)) / (coord(right, r) - coord(right, l))
        : (u - diagonal) / (coord(left, r) - coord(left, l));
      const wa = before ? 1 - time : 1 - time - w;
      const wb = before ? w : time;
      assert(Math.min(wa, wb, 1 - wa - wb) > -1e-6);
      const position = corner(left, l)
        .multiplyScalar(wa)
        .addScaledVector(corner(right, r), wb)
        .addScaledVector(before ? corner(right, l) : corner(left, r), 1 - wa - wb);
      const a = surface(old).gap,
        b = surface(position).gap;
      const lateral = Math.hypot(position.x - old.x, position.z - old.z);
      previous = Math.max(previous, a);
      current = Math.max(current, b);
      shift = Math.max(shift, lateral);
      points.push([a, b, lateral]);
    }
    rows.push({ i, x, along, width, length, points });
  }
  const half = track.points[0]!.left;
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 2; j++) patch(0, ((i - 19.5) * half) / 20, j * 0.32, half / 20, 0.32);
  if (track.id === 'gp')
    for (let j = 0; j < 28; j++) {
      const i = n - 3 - j * 2,
        x = j % 2 ? 3.8 : -3.8;
      patch(i, x, 0, 2.6, 0.15);
      patch(i, x, -0.48, 0.6, 0.15);
      for (const sign of [-1, 1]) patch(i, x + sign * 1.23, -1.1, 0.14, 1.1);
    }
  assert(previous > 0.03 && current <= 0.002);
  return { previous, current, shift, rows };
}

function vegetation(track: Track, tiles: Tiles, surface: ReturnType<typeof deck>) {
  const geometry = tuft(),
    vertices = geometry.getAttribute('position');
  let radius = 0,
    tip = 0;
  for (let i = 0; i < vertices.count; i++) {
    radius = Math.max(radius, Math.hypot(vertices.getX(i), vertices.getZ(i)));
    tip = Math.max(tip, vertices.getY(i));
  }
  geometry.dispose();
  const probe = new TrackPosition(track, 0);
  const roots = grassRoots(track, tiles);
  let road = Infinity,
    rail = Infinity,
    max = 0,
    height = 0;
  for (const root of roots) {
    const p = new Vector3(...root.center);
    const { gap, station } = surface(
      new Vector3(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z)),
    );
    const loc = probe.update(p, station);
    const outer = radius * Math.max(root.size[0], root.size[2]);
    const beyond = Math.abs(loc.lateral) - loc.width;
    road = Math.min(road, beyond - outer);
    const i = loc.index,
      a = track.points[i]!,
      b = track.points[(i + 1) % track.points.length]!;
    const t = (loc.s - a.s) / ((b.s || track.length) - a.s);
    const room = a.runoff + (b.runoff - a.runoff) * t;
    rail = Math.min(rail, room - beyond - outer);
    max = Math.max(gap, max);
    height = Math.max(height, tip * root.size[1]);
  }
  assert(roots.length && max < 0.002 && road > 0 && rail > 0, JSON.stringify({ road, rail, max }));
  return { count: roots.length, max, height, radius, road, rail, scan: vergeScan(track, roots) };
}

const records = [];
for (const id of ['gp', 'north', 'south'] as const) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const tiles = circuitTiles(track),
    floor = deck(tiles);
  const paint = paintStudy(track, floor);
  const verge = vegetation(track, tiles, floor);
  console.log(id, paint.previous, paint.current, paint.shift, verge.scan.rows[0]);
  records.push({ id, paint, verge });
}
writeFileSync(join(dir, 'seams.json'), JSON.stringify({ revision: sourceRevision(), records }));
