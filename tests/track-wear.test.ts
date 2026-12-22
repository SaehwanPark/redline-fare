import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { parseTrack } from '../src/shared/circuit/track';
import { circuitTiles } from '../src/shared/circuit/ribbon';
import { rubberLine } from '../src/renderer/circuit-rubber';
import { grassRoots, tuft } from '../src/renderer/track-grass';
import { simpleGridUV } from '../src/renderer/circuit-grid';
import measured from '../src/renderer/tyre-lines.json';

function course(id: 'gp' | 'north' | 'south') {
  return parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
}

it.each(['gp', 'north', 'south'] as const)(
  'loads wheel lines for each %s station and seals the lap',
  (id) => {
    const track = course(id);
    const roughness = rubberLine(track);
    const n = track.points.length;
    const data = Buffer.from(measured[id].data, 'base64');
    expect(data.length).toBe(n * 6);
    expect(measured[id].version).toBe(track.version);
    expect(roughness).toHaveLength(n);
    const ok = roughness.every((row, i) => {
      const prev = roughness[(i + n - 1) % n]!;
      const p = track.points[i]!;
      return (
        row.lateral === data.readInt16LE(i * 6) / 100 &&
        row.half > 0.54 &&
        row.half < 1.14 &&
        row.scatter >= 0 &&
        row.work >= 0 &&
        row.braking >= 0 &&
        row.braking <= 1 &&
        row.lateral + row.half <= p.right + 0.08 &&
        row.lateral - row.half >= -p.left - 0.08 &&
        Math.abs(row.lateral - prev.lateral) < 0.2
      );
    });
    expect(ok).toBe(true);
    expect(roughness.some((p) => p.braking > 0.28)).toBe(true);
    expect(roughness.some((p) => p.braking === 0)).toBe(true);
    // Use the lateral travel and largest step measured in each of the
    // three sets of 24 clean runs, including the last-to-first seam.
    const extrema = { gp: [-0.6, 0.72, 17], north: [-0.99, 0.87, 15], south: [-0.66, 0.73, 15] };
    const x = roughness.map((p) => p.lateral);
    const step = x.map((v, i) => Math.round(100 * Math.abs(v - x[(i + n - 1) % n]!)));
    expect([Math.min(...x), Math.max(...x), Math.max(...step)]).toEqual(extrema[id]);
    expect(rubberLine({ ...track, version: -1 }).every((p) => p.braking === 0)).toBe(true);
  },
);

it('leaves both sides of the timing line on their own asphalt triangles', () => {
  const gp = course('gp');
  for (const index of [0, gp.points.length - 1, gp.points.length - 57]) {
    for (const band of [-1, 0]) {
      const uv: number[] = [];
      expect(simpleGridUV(gp, index, band, uv)).toBe(true);
      expect(uv).toHaveLength(12);
      expect(uv.every((v) => v >= 0 && v <= 1)).toBe(true);
      expect(uv[1]).toBeLessThan(uv[5]!);
      expect(uv[1]).toEqual(uv[3]);
      expect(uv[5]).toEqual(uv[11]);
    }
  }
  const front: number[] = [],
    back: number[] = [];
  simpleGridUV(gp, 0, -1, front);
  simpleGridUV(gp, gp.points.length - 1, -1, back);
  expect(back[5]).toBe(front[1]);
  expect(simpleGridUV(gp, 1, 0, [])).toBe(false);
});

it('preserves the same short verge plants across reloads and clearances', () => {
  const track = course('south');
  const tiles = circuitTiles(track).slice(0, 2);
  const first = grassRoots(track, tiles),
    repeat = grassRoots(track, tiles);
  expect(first.length).toBeGreaterThan(0);
  expect(repeat.slice(0, 24)).toEqual(first.slice(0, 24));
  const geo = tuft(),
    position = geo.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    expect(Math.hypot(position.getX(i), position.getZ(i))).toBeLessThan(0.35);
  }
  expect(first.every((p) => p.size[1] < 0.23 && p.grade?.every(Number.isFinite))).toBe(true);
  geo.dispose();
});
