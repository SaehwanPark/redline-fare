import type { Station, Track } from './track';

export function edge(p: Station, band: number) {
  const side = band < 0 ? -1 : 1;
  const width = side < 0 ? p.left : p.right;
  switch (Math.abs(band)) {
    case 0:
      return 0;
    case 1:
      return side * width;
    case 2:
      return side * (width + 0.4);
    case 3:
      return side * (width + 0.85);
    default:
      return side * (width + p.runoff);
  }
}
export function rise(p: Station, band: number) {
  return (
    p.bank * edge(p, band) +
    (Math.abs(band) === 2 && p.kerb ? 0.045 : Math.abs(band) === 5 ? 1.18 : 0)
  );
}
export interface Strip {
  xyz: number[];
  indices: number[];
  segments: number[];
}
function strip(): Strip {
  return { xyz: [], indices: [], segments: [] };
}
function connect(out: Strip, a: Station, b: Station, i: number, first: number, last: number) {
  const start = out.xyz.length / 3;
  out.segments.push(i);
  for (let j = first; j <= last; j++) {
    for (const p of [a, b]) {
      const r = edge(p, j);
      out.xyz.push(p.x + r * p.rx, p.y + rise(p, j), p.z + r * p.rz);
    }
    if (j === first) continue;
    const k = start + (j - first) * 2;
    out.indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  }
}
export function circuitTiles({ points, closed }: Track) {
  const tiles = new Map<number, { x: number; z: number; floor: Strip; wall: Strip }>();
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    const x = Math.floor(a.x / 200),
      z = Math.floor(a.z / 200),
      key = x * 1024 + z;
    let tile = tiles.get(key);
    if (!tile) {
      tile = { x, z, floor: strip(), wall: strip() };
      tiles.set(key, tile);
    }
    connect(tile.floor, a, b, i, -4, 4);
    connect(tile.wall, a, b, i, -5, -4);
    connect(tile.wall, a, b, i, 4, 5);
  }
  return Array.from(tiles.values());
}
