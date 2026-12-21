import { Vector3, Triangle } from 'three';
import type { Track, Station } from '../../src/shared/circuit/track';
import type { Vec3 } from '../../src/shared/types';
import { edge, rise } from '../../src/shared/circuit/ribbon';
function roadPoint(p: Station, band: number) {
  const r = edge(p, band);
  return new Vector3(p.x + r * p.rx, p.y + rise(p, band), p.z + r * p.rz);
}
export function railError(track: Track, index: number, side: number, contact: Vec3) {
  const target = new Vector3().copy(contact),
    closest = new Vector3();
  let min = Infinity;
  for (let i = index - 6; i <= index + 6; i++) {
    const a = track.points[(i + track.points.length) % track.points.length]!,
      b = track.points[(i + 1 + track.points.length) % track.points.length]!;
    const low = side < 0 ? -5 : 4;
    const l = roadPoint(a, low),
      r = roadPoint(a, low + 1),
      u = roadPoint(b, low + 1),
      v = roadPoint(b, low);
    for (const tri of [new Triangle(l, r, u), new Triangle(l, u, v)])
      min = Math.min(min, tri.closestPointToPoint(target, closest).distanceTo(target));
  }
  return min;
}
