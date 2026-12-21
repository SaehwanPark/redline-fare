import { expect, it } from 'vitest';
import { PHILLY_WORLD_LAYOUT as city } from '../src/data/philly-city';
import { landmarkParts } from '../src/shared/landmark-parts';
import { riverPlane } from '../src/renderer/quay';
import { reflectionProfile } from '../src/renderer/river-profile';
import { clubGable, roomLit, sashOffset } from '../src/renderer/boathouses';

const water = city.waterZones![0]!;
const { cells, walls } = city.street!.rivers[0]!;

it('finds the first actual wall in every direction from every water triangle, including the I-676 cuts', () => {
  const g = riverPlane(water, cells);
  const p = g.getAttribute('position'),
    ends = g.getAttribute('bridgeEnds'),
    ramp = g.getAttribute('rampPlane');
  const index = g.getIndex()!;
  let tested = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    const x = water.x + (water.halfWidthX * 2 * (p.getX(a) + p.getX(b) + p.getX(c))) / 3;
    const z = water.z + (water.halfLengthZ * 2 * (p.getZ(a) + p.getZ(b) + p.getZ(c))) / 3;
    const perpendicular = (ramp.getZ(a) + ramp.getZ(b) + ramp.getZ(c)) / 3;
    for (let k = 0; k < 32; k++) {
      const dx = Math.sin((Math.PI * k) / 16),
        dz = Math.cos((Math.PI * k) / 16);
      const across = (water.x + water.halfWidthX * Math.sign(dx) - x) / dx;
      const along = ((dz < 0 ? ends.getX(a) : ends.getY(a)) - z) / dz;
      const dot = ramp.getX(a) * dx + ramp.getY(a) * dz;
      const estimate = Math.min(
        Math.abs(dx) < 1e-6 ? Infinity : across,
        Math.abs(dz) < 1e-6 ? Infinity : along,
        dot > 0 ? perpendicular / dot : Infinity,
      );
      let hit = Infinity;
      // Independently intersect the original solid centre lines. Their
      // positions and lengths do not come from the interpolated attributes.
      for (const w of walls) {
        const nx = Math.cos(w.yawRad),
          nz = -Math.sin(w.yawRad);
        const den = dx * nx + dz * nz;
        if (den <= 1e-6) continue;
        const t = ((w.centerX - x) * nx + (w.centerZ - z) * nz) / den;
        if (t < 0) continue;
        const u = (x + dx * t - w.centerX) * -nz + (z + dz * t - w.centerZ) * nx;
        if (Math.abs(u) <= w.halfLengthZ + 1e-5) hit = Math.min(t, hit);
      }
      expect(Math.abs(hit - estimate), i + '/' + k).toBeLessThan(0.001);
      tested++;
    }
  }
  expect(tested).toBe(704);
  g.dispose();
});

it('reflects all six rooflines, individual lit rooms and clear gaps beside the river', () => {
  const tex = reflectionProfile(city, water);
  const { width, height, data } = tex.image;
  if (!data) throw Error('Missing river profile');
  expect(data.byteLength).toBeLessThan(300_000);
  const sample = (z: number, row: number, channel: number) => {
    const x = Math.floor(((z - water.z) / water.halfLengthZ + 1) * 0.5 * width);
    return data[4 * (row * width + x) + channel]!;
  };
  const club = city.landmarks!.find((m) => m.kind === 'boathouse_row')!;
  for (const [i, h] of landmarkParts(club).entries()) {
    const z = club.z + h.z;
    const { pair, rise } = clubGable(i);
    for (const k of pair ? [-1, 1] : [0]) {
      const top = z + (k * h.length) / 4;
      expect(Math.abs(sample(top, 1, 0) / 4 - h.height - rise)).toBeLessThan(0.31);
      expect(sample(top, 1, 2)).toBe(255);
    }
    for (let k = 0; k < 6; k++) {
      const u = z + sashOffset(h.length, k);
      expect(sample(u, 1, 3) > 0).toBe(roomLit(i, k, -1));
      expect(sample(u, 0, 3)).toBe(0);
    }
    for (const offset of [-13, 13]) {
      expect(sample(z + offset, 1, 2)).toBe(0);
      expect(sample(z + offset, 1, 0)).toBe(0);
    }
  }
  let crowns = 0;
  for (let row = 0; row < height; row++)
    for (let i = 0; i < width; i++) {
      const offset = 4 * (width * row + i);
      if (data[offset + 1]! > 0) {
        expect(data[offset]! / 4).toBeGreaterThanOrEqual(data[offset + 1]! / 16 - 0.16);
        crowns++;
      }
    }
  expect(crowns).toBeGreaterThan(200);
  tex.dispose();
});
