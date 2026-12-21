import type { Station } from '../shared/circuit/track';
import type { Point } from './mesh-batch';

export function offset(p: Station, r: number, h: number, along = 0): Point {
  return [
    p.x + p.rx * r + p.rz * along,
    p.y + h + p.bank * r + p.grade * along,
    p.z + p.rz * r - p.rx * along,
  ];
}

// The two masonry spans and the timber footbridge share their approach
// profile with the embankment mesh. Keep the same clearing in the forest.
export const historicSpans = [235, 1931, 1961] as const;
export const spanRadius = (index: number) => (index === 1961 ? 1.38 : 3.15);
export const spanHeight = (t: number) => 7.11 - 0.1 * t - 0.003 * t * t;
