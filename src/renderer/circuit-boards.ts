import type { Station, Track } from '../shared/circuit/track';

interface Board {
  p: Station;
  side: number;
  h: number;
  index: number;
}

// Keep the braking cue on its original side at its original station.
// Secondary signs can use the opposite verge or a higher support.
export function boardPositions(track: Track) {
  const { points, length } = track;
  const n = points.length;
  const brakes: Board[] = [],
    names: Board[] = [],
    distances: Board[] = [],
    sectors: Board[] = [];
  const assigned: Board[] = [];
  let last = -200;
  for (let i = 0; i < n; i++) {
    const a = points[i]!,
      b = points[(i + 4) % n]!;
    if (a.s - last < 215 || Math.hypot(a.rx - b.rx, a.rz - b.rz) < 0.18) continue;
    last = a.s;
    const side = a.rx * b.rz - a.rz * b.rx > 0 ? -1 : 1;
    for (let k = 0; k < 3; k++) {
      const board = {
        p: points[(i + n - 47 + 16 * k) % n]!,
        side,
        index: k,
        h: track.id === 'south' ? 1.54 : 3,
      };
      brakes.push(board);
      assigned.push(board);
    }
  }
  function gap(p: Station, side: number) {
    let nearest = length;
    for (const posted of assigned) {
      if (posted.side !== side) continue;
      const delta = Math.abs(p.s - posted.p.s);
      nearest = Math.min(nearest, delta, length - delta);
    }
    return nearest;
  }
  function add(list: Board[], p: Station, index: number, usual: number) {
    const same = gap(p, usual);
    const side = same < 55 && gap(p, -usual) > same ? -usual : usual;
    const board = { p, side, index, h: gap(p, side) < 38 ? 4.92 : 2.98 };
    assigned.push(board);
    list.push(board);
  }
  for (const [i, [, station]] of track.landmarks.entries()) {
    if (i && i <= 27) add(names, points[Math.max(0, station - 7)]!, i, 1);
  }
  for (let km = 1; km * 1000 < length; km++) {
    const p = points.find((p) => p.s >= km * 1000);
    if (p) add(distances, p, km, -1);
  }
  for (const [index, i] of track.sectors.entries()) {
    const p = points[i]!;
    for (const side of [-1, 1])
      sectors.push({ p, index, side, h: gap(p, side) < 48 ? 5.14 : 2.75 });
  }
  return { brakes, names, distances, sectors };
}
