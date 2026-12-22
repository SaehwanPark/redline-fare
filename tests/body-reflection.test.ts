import { expect, it } from 'vitest';
import { PHILLY_WORLD_LAYOUT as city, PHILLY_GRAPH } from '../src/data/philly-city';
import {
  BodyReflections,
  facadeRadius,
  facadeFadeEnd,
  lampRadius,
  lampFadeEnd,
  refreshDistance,
} from '../src/renderer/body-reflection';
import { buildCoachwork } from '../src/renderer/vehicle-coachwork';
import { VEHICLE_PRESETS } from '../src/shared/presets';
import { designBlocks, shopHeight } from '../src/renderer/block-design';
import { buildFacades } from '../src/renderer/facades';
const blocks = designBlocks(PHILLY_GRAPH);

it('drops the actual lamp at breakage and restores it even while stationary', () => {
  const probe = new BodyReflections(city, blocks);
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
  const probe = new BodyReflections(city, blocks);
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
  expect(bound(walls, facadeRadius)).toBeLessThanOrEqual(probe['boxes'].length);
  expect(bound(lights, lampRadius)).toBeLessThanOrEqual(probe['lamps'].length);
});

it('keeps every reflected light and facade in range through the last metre before refresh', () => {
  // Rotation and suspension tilt preserve the distance to the chassis origin.
  // For a triangle, a vertex is at least as far out as any point in its interior.
  for (const preset of Object.values(VEHICLE_PRESETS)) {
    const components = buildCoachwork(preset);
    for (const panel of ['paint', 'glass'] as const) {
      const geo = components[panel].build();
      try {
        const position = geo.getAttribute('position');
        let radius = 0;
        for (let i = 0; i < position.count; i++) {
          radius = Math.max(
            radius,
            Math.hypot(position.getX(i), position.getY(i), position.getZ(i)),
          );
        }
        expect(radius).toBeGreaterThan(0);
        expect(radius + refreshDistance + lampFadeEnd).toBeLessThan(lampRadius);
        expect(radius + refreshDistance + facadeFadeEnd).toBeLessThan(facadeRadius);
      } finally {
        geo.dispose();
      }
    }
  }
});

it('shares slots through changes of sky and clears unused entries on leaving a street', () => {
  const probe = new BodyReflections(city, blocks);
  const lamp = probe['lights'][0]!;
  const uniforms = () => [
    ...probe['lamps'],
    ...probe['colors'],
    ...probe['panes'],
    ...probe['boxes'],
  ];
  const prior = uniforms();
  probe.update(lamp.x, lamp.z, 0);
  const lampCount = () => probe['lamps'].filter((l) => l.w > 0).length;
  expect(lampCount()).toBeGreaterThan(0);
  probe.update(lamp.x + refreshDistance - 0.001, lamp.z, 0.7);
  expect(probe['x']).toBe(lamp.x);
  expect(probe['glow'].value).toBe(0.7);
  probe.update(lamp.x + refreshDistance + 0.001, lamp.z, 1);
  expect(probe['x']).toBeGreaterThan(lamp.x);
  probe.update(2000, 2000, 1);
  expect(lampCount()).toBe(0);
  expect(probe['colors'].every((c) => c.w < 0)).toBe(true);
  probe.update(lamp.x, lamp.z, 0);
  expect(lampCount()).toBeGreaterThan(0);
  uniforms().forEach((u, i) => expect(u).toBe(prior[i]));
});

it('uses the actual window and floor grid on all four reflected faces', () => {
  const facades = buildFacades(blocks, false, true);
  const geo = facades.walls.geometry;
  const uv = geo.getAttribute('uv'),
    tint = geo.getAttribute('color'),
    position = geo.getAttribute('position');
  const style = geo.getAttribute('styleData');
  const probe = new BodyReflections(city, blocks);
  try {
    expect(position.count).toBe(blocks.length * 16);
    for (const [i, b] of blocks.entries()) {
      probe.update(b.centerX, b.centerZ, 1);
      const slot = probe['boxes'].findIndex(
        (q, k) => q.x === b.centerX && q.y === b.centerZ && probe['colors'][k]!.w > 0,
      );
      expect(slot).toBeGreaterThanOrEqual(0);
      const wall = probe['boxes'][slot]!,
        grid = probe['panes'][slot]!,
        color = probe['colors'][slot]!;
      expect(color.w).toBe(b.heightM);
      for (let face = 0; face < 4; face++) {
        const base = i * 16 + face * 4;
        const side = face % 2 === 1;
        const corner = side ? wall.z + wall.w : Math.abs(wall.z - wall.w);
        const seed = Math.floor(Math.fround(grid.w + corner) + 0.5);
        expect(style.getZ(base)).toBe(seed);
        expect(uv.getX(base + 1)).toBeCloseTo(2 * (side ? wall.w * grid.y : wall.z * grid.x), 6);
        expect(uv.getY(base + 2)).toBeCloseTo(1 + (b.heightM - shopHeight) * grid.z, 6);
        expect(position.getY(base)).toBe(Math.fround(shopHeight));
        expect(color.toArray().slice(0, 3).map(Math.fround)).toEqual([
          tint.getX(base),
          tint.getY(base),
          tint.getZ(base),
        ]);
        // Follow the outgoing ray from the centre of the road to this face.
        // East/west and north/south walls have opposite U directions.
        const towardX = face === 1 ? -1 : 1,
          towardZ = face === 0 ? -1 : 1;
        for (let j = 0; j < 4; j++) {
          expect(style.getZ(base + j)).toBe(seed);
          const x = position.getX(base + j) - wall.x,
            z = position.getZ(base + j) - wall.y;
          const u = side ? (wall.w + towardX * z) * grid.y : (wall.z - towardZ * x) * grid.x;
          expect(Math.abs(u - uv.getX(base + j))).toBeLessThan(0.0001);
        }
      }
    }
  } finally {
    facades.dispose();
  }
});
