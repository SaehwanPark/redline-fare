import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseTrack } from '../src/shared/circuit/track';
import { boardPositions } from '../src/renderer/circuit-boards';

for (const [id, count] of [
  ['gp', 33],
  ['north', 93],
  ['south', 24],
] as const) {
  const track = parseTrack(JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')), id);
  const { brakes, names, distances, sectors } = boardPositions(track);

  it(id + ' keeps the 150, 100 and 50 m markers together on the outside of each bend', () => {
    expect(brakes).toHaveLength(count);
    for (let i = 0; i < count; i += 3) {
      const first = brakes[i]!;
      const index = track.points.indexOf(first.p),
        n = track.points.length;
      const a = track.points[(index + 47) % n]!,
        b = track.points[(index + 51) % n]!;
      const side = a.rx * b.rz - a.rz * b.rx > 0 ? -1 : 1;
      for (let j = 0; j < 3; j++) {
        const board = brakes[i + j]!;
        expect(board.index).toBe(j);
        expect(board.p).toBe(track.points[(index + 16 * j) % n]);
        expect(board.side).toBe(side);
        expect(board.h).toBe(id === 'south' ? 1.54 : 3);
      }
    }
  });

  it(id + ' gives braking markers priority over names, distance and sector boards', () => {
    expect(names).toHaveLength(Math.min(27, track.landmarks.length - 1));
    expect(distances).toHaveLength(Math.floor(track.length / 1000));
    expect(sectors).toHaveLength(track.sectors.length * 2);
    const seen = [...brakes];
    for (const board of [...names, ...distances, ...sectors]) {
      for (const other of seen) {
        if (board.side !== other.side) continue;
        const d = Math.abs(board.p.s - other.p.s);
        if (Math.min(d, track.length - d) < (sectors.includes(board) ? 48 : 38))
          expect(board.h).toBeGreaterThanOrEqual(4.9);
      }
      seen.push(board);
    }
    if (id === 'north') {
      const turn = names.find((b) => track.landmarks[b.index]![0] === 'Wippermann')!;
      expect(turn.side).toBe(-1);
      expect(
        brakes.some((b) => b.side === 1 && b.index === 0 && Math.abs(b.p.s - turn.p.s) < 55),
      ).toBe(true);
    }
  });
}
