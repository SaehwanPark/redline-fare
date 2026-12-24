import { parseTrack } from '../../src/shared/circuit/track';

export function slope() {
  const points: number[][] = [];
  let s = 0;
  for (let i = 0; i <= 300; i++) {
    const x = 14 * Math.sin(i / 24),
      y = 38 - i * 0.14,
      z = 450 - i * 3;
    if (i) s += Math.hypot(x - points[i - 1]![1]!, 0.14, 3);
    points.push([s, x, y, z, 3.2, 3.6, 0.018, 1, 0, 0]);
  }
  return parseTrack(
    {
      id: 'slope',
      version: 1,
      closed: false,
      points,
      gates: [40, 80, 130, 170, 220, 260],
      recovery: [0, 20, 100, 160, 215, 280, 300],
      sectors: [110, 190],
      landmarks: [
        ['A', 90],
        ['B', 210],
      ],
    },
    'slope',
  );
}
