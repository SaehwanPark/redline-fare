import { expect, it } from 'vitest';
import { InterleavedBufferAttribute } from 'three';
import { buildFacades } from '../src/renderer/facades';
import { designBlocks } from '../src/renderer/block-design';
import type { BuildingBlockDef } from '../src/shared/road-graph';
import { oppositeWalls, reflectedWalls } from '../src/renderer/opposite-wall';
import { PHILLY_GRAPH } from '../src/data/philly-city';

const wall: BuildingBlockDef = {
  id: 'front',
  centerX: 12,
  centerZ: 30,
  halfWidthX: 12,
  halfLengthZ: 6,
  heightM: 38,
  colorHex: 0x444444,
  trimColorHex: 0x666666,
};
const none = [0, 0, 0, 0];

it('projects opposing elevations in world metres, excluding the host and its rear neighbours', () => {
  const block = {
    ...wall,
    id: 'block',
    centerX: 17,
    centerZ: 62,
    halfWidthX: 7,
    halfLengthZ: 3,
    heightM: 43,
  };
  const street = [wall, block, { ...wall, id: 'rear', centerZ: -8 }];
  expect(oppositeWalls(street, wall, 1, 0, 12, 6)).toEqual([[10, 24, 23, 43], none, none]);
  expect(oppositeWalls(street, wall, 0, 1, 6, 12)).toEqual([none, none, none]);
  const turned = { ...block, yawRad: Math.PI / 2 };
  const [span] = oppositeWalls([wall, turned], wall, 1, 0, 12, 6);
  expect(span![0]).toBeCloseTo(14);
  expect(span![1]).toBeCloseTo(20);
  expect(span![2]).toBeCloseTo(19);
  expect(span![3]).toBe(43);
});

it('keeps the reflection coordinates and roof depth consistent on all four sides', () => {
  const blocks = PHILLY_GRAPH.buildings;
  let count = 0,
    faces = 0;
  for (const b of blocks)
    for (let i = 0; i < 4; i++) {
      const yaw = (b.yawRad ?? 0) + (i * Math.PI) / 2;
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      const half = i % 2 ? b.halfLengthZ : b.halfWidthX;
      const setback = i % 2 ? b.halfWidthX : b.halfLengthZ;
      const spans = oppositeWalls(blocks, b, c, -s, half, setback);
      const valid = spans.filter((v) => v[2] > 0);
      if (valid.length) faces++;
      for (const [lo, hi, depth, height] of valid) {
        expect(hi).toBeGreaterThan(lo);
        expect(depth).toBeGreaterThanOrEqual(1);
        expect(depth).toBeLessThanOrEqual(184);
        expect(height).toBeGreaterThan(0);
        count++;
      }
    }
  expect(faces).toBeGreaterThan(0.6 * 4 * blocks.length);
  expect(count).toBeGreaterThan(faces * 2);
});

it('keeps the three opposing spans in one vertex buffer on the wall and shadow passes', () => {
  const blocks = designBlocks(PHILLY_GRAPH);
  const facade = buildFacades(blocks, true, true);
  try {
    const { geometry } = facade.walls;
    const attributes = Object.values(geometry.attributes);
    const buffers = new Set(
      attributes.map((a) => (a instanceof InterleavedBufferAttribute ? a.data : a)),
    );
    expect(buffers.size).toBeLessThanOrEqual(8);
    const spans = reflectedWalls.map((name) => geometry.getAttribute(name));
    const first = spans[0];
    if (!(first instanceof InterleavedBufferAttribute)) throw Error('Projection buffer');
    expect(first.data.stride).toBe(12);
    for (const [i, a] of spans.entries()) {
      if (!(a instanceof InterleavedBufferAttribute)) throw Error('Projection buffer');
      expect(a.data).toBe(first.data);
      expect(a.offset).toBe(i * 4);
      expect(a.count).toEqual(blocks.length * 16);
    }
  } finally {
    facade.dispose();
  }
});
