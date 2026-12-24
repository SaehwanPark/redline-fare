import { parseTrack } from '../../src/shared/circuit/track';

// A flat 180° arc at 19.1 m radius, with tangential straights either side.
// This fixture has no stations from the mountain or its reserved turns.
export function hairpin(sign: number) {
  const points: number[][] = [];
  const radius = 60 / Math.PI;
  for (let i = 0; i <= 400; i++) {
    const a = Math.max(0, Math.min(60, i - 120)) / radius;
    const x = sign * radius * (Math.cos(a) - 1);
    const z = Math.max(0, 120 - i) - radius * Math.sin(a) + Math.max(0, i - 180);
    points.push([i, x, 0, z, 12, 12, 0, 1, 0, 0]);
  }
  return parseTrack(
    {
      id: 'bend',
      closed: false,
      version: 1,
      points,
      gates: [20, 60, 110, 150, 210, 270, 330, 380],
      recovery: [0, 50, 100, 150, 200, 250, 300, 350, 400],
      sectors: [100, 200],
      landmarks: [['apex', 150]],
    },
    'bend',
  );
}
