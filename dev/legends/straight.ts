import { parseTrack } from '../../src/shared/circuit/track';

// Closed test oval with a 4 km instrumented straight. A shallow vertical
// cosine gives known opposite signs of curvature at the toe and crest.
export function straight(hill = false, step = 4) {
  const points: number[][] = [];
  const length = 1000 * step,
    radius = 120;
  let s = 0;
  for (let i = 0; i <= 2200; i++) {
    const index = i % 2200,
      side = index < 1100 ? 1 : -1,
      u = index % 1100;
    const a = Math.max(0, (u - 1000) / 100) * Math.PI;
    const distance = Math.min(u * step, length);
    const x = -side * radius * Math.cos(a),
      z = side * (length / 2 - distance - radius * Math.sin(a));
    const y =
      hill && side === 1 && distance >= 1600 && distance < 2000
        ? 2.8 * (1 - Math.cos(((distance - 1600) * 2 * Math.PI) / 400))
        : 0;
    const last = points.at(-1);
    if (last) s += Math.hypot(x - last[1]!, y - last[2]!, z - last[3]!);
    points.push([s, x, y, z, 6, 6, 0, 4, 0, 0]);
  }
  const gates = Array.from({ length: 110 }, (_, i) => i * 20);
  return parseTrack(
    {
      id: 'straight',
      version: 1,
      points,
      gates,
      recovery: gates,
      sectors: [700, 1400],
      landmarks: [
        ['Line', 0],
        ['Bend', 1000],
      ],
    },
    'straight',
  );
}
