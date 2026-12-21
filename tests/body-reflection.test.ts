import { expect, it } from 'vitest';
import { PHILLY_WORLD_LAYOUT as city } from '../src/data/philly-city';
import { BodyReflections } from '../src/renderer/body-reflection';

it('drops the actual lamp at breakage and restores it even while stationary', () => {
  const probe = new BodyReflections(city);
  const lamp = city.street!.lamps[0]!;
  const x = lamp.center[0] - 3.27 * Math.cos(lamp.yaw);
  const z = lamp.center[2] + 3.27 * Math.sin(lamp.yaw);
  const visible = () =>
    probe['lamps'].some((l) => l.w === 1 && l.x === x && l.y === 7.38 && l.z === z);
  probe.update(x, z, 1);
  expect(visible()).toBe(true);
  const info = { hitAt: 1, impulse: 1, revision: 1 };
  probe.update(x, z, 1, {
    ...info,
    fallen: [{ id: lamp.poleId!, at: 1, dirX: 1, dirZ: 0 }],
  });
  expect(visible()).toBe(false);
  probe.update(x, z, 1, { ...info, revision: 2, fallen: [] });
  expect(visible()).toBe(true);
  probe.update(x + 80, z, 1);
  expect(visible()).toBe(false);
});

it('has enough uniform slots for every overlapping influence in the city including the fade margins', () => {
  const probe = new BodyReflections(city);
  // Round a viewer to the closest point of a 2 m grid. Expanding each
  // radius by the half diagonal covers every position between samples.
  function bound(items: number[][], r: number) {
    const cells = new Uint8Array(1024 * 1024);
    let peak = 0;
    for (const [x, z, w, l] of items as [number, number, number, number][]) {
      const limit = r + Math.SQRT2;
      const bx = Math.min(511, (x + w + limit) / 2);
      const bz = Math.min(511, (z + l + limit) / 2);
      for (let i = Math.max(-512, Math.ceil((x - w - limit) / 2)); i <= bx; i++) {
        const dx = Math.max(0, Math.abs(x - i * 2) - w);
        for (let j = Math.max(-512, Math.ceil((z - l - limit) / 2)); j <= bz; j++) {
          const dz = Math.max(0, Math.abs(z - j * 2) - l);
          if (dx ** 2 + dz ** 2 <= limit ** 2)
            peak = Math.max(peak, ++cells[(j + 512) * 1024 + i + 512]!);
        }
      }
    }
    return peak;
  }
  const walls = probe['walls'].map((w) => [w.centerX, w.centerZ, w.halfWidthX, w.halfLengthZ]);
  const lights = probe['lights'].map((l) => [l.x, l.z, 0, 0]);
  expect(walls).toHaveLength(city.buildings!.length);
  expect(bound(walls, 70)).toBeLessThanOrEqual(probe['boxes'].length);
  expect(bound(lights, 25)).toBeLessThanOrEqual(probe['lamps'].length);
});
