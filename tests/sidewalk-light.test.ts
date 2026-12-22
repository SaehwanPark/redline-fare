import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { StreetRange, streetRanges } from '../src/renderer/street-range';
import { buildLamps } from '../src/renderer/light-pools';
import type { Disposable } from '../src/renderer/mesh-batch';
import { sidewalkLight } from '../src/renderer/sidewalk-light';
import type { BuildingBlockDef } from '../src/shared/road-graph';
import type { StreetLamp } from '../src/shared/street-layout';
import type { CurbDef } from '../src/shared/world-layout';

const lamp: StreetLamp = {
  center: [0, 0, 0],
  yaw: 0,
  size: [1, 1, 1],
  color: 0xffffff,
  district: 'old_city',
};
const curb: CurbDef = {
  id: 'kerb',
  centerX: -0.986,
  centerZ: 0,
  halfWidthX: 0.17,
  halfLengthZ: 6,
  heightM: 0.164,
  yawRad: 0,
};
const shop: BuildingBlockDef = {
  id: 'store',
  centerX: 20.7,
  centerZ: 0,
  halfWidthX: 5,
  halfLengthZ: 15,
  heightM: 25,
  colorHex: 0x777777,
  trimColorHex: 0x333333,
};

it('limits spill to the kerb length and the nearest facing shop, below the sign', () => {
  const geometry = sidewalkLight([lamp], [curb], [{ ...shop, centerX: 23 }, shop]);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  expect(box.min.x).toBeCloseTo(-1.16, 1);
  expect(box.max.x).toBeCloseTo(15.7, 1);
  expect(box.max.y).toBeGreaterThan(2);
  expect(box.max.y).toBeLessThan(3.2);
  expect([box.min.z, box.max.z]).toEqual([-6, 6]);
  geometry.dispose();
  const path = sidewalkLight(
    [lamp],
    [curb],
    [
      { ...shop, centerX: 27 },
      { ...shop, centerZ: 21 },
      { ...shop, yawRad: 0.5 },
    ],
  );
  path.computeBoundingBox();
  expect(path.boundingBox!.max.x).toBeLessThan(3);
  expect(path.boundingBox!.max.y).toBeLessThan(0.2);
  path.dispose();
});

it('uses the road lamp mask for the whole block and switches the spill off in daylight', () => {
  const scene = new THREE.Group();
  const resources: Disposable[] = [];
  const lights = buildLamps(
    [lamp, { ...lamp, center: [0, 0, 4] }],
    [curb],
    [shop],
    scene,
    resources,
  );
  const spill = scene.children.find(
    (object) => object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh),
  );
  if (!(spill instanceof THREE.Mesh) || !(spill.material instanceof THREE.MeshBasicMaterial))
    throw Error('No sidewalk light');
  expect(scene.children.some((object) => object instanceof THREE.Light)).toBe(false);
  expect(
    scene.children.filter((o) => o instanceof THREE.Mesh && o.material.map === spill.material.map),
  ).toHaveLength(2);
  lights.update(1);
  expect(spill.visible).toBe(true);
  const full = spill.material.opacity;
  expect(full).toBeGreaterThan(0);
  lights.update(0.5);
  expect(spill.material.opacity).toBeCloseTo(full / 4);
  lights.update(0);
  expect(spill.visible).toBe(false);
  expect(spill.material.opacity).toBe(0);
  for (const item of resources) item.dispose();
});

it('fades the spill over the same distance as the road beneath each lamp', () => {
  const scene = new THREE.Group();
  const resources: Disposable[] = [];
  const range = new StreetRange(true);
  const light = vi.spyOn(range, 'light');
  try {
    const lamps = buildLamps([lamp], [curb], [shop], scene, resources, undefined, range);
    lamps.update(1);
    const spill = scene.children.find(
      (object) => object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh),
    );
    if (!(spill instanceof THREE.Mesh)) throw Error('Missing pavement illumination');
    const road = lamps.layers[1]!.mesh;
    const batch = light.mock.results.flatMap((result, i) =>
      result.type === 'return' && light.mock.calls[i]?.[0] === streetRanges.pool
        ? [result.value]
        : [],
    );
    expect(batch).toHaveLength(1);
    expect(batch[0]).toBe(spill.material);
    expect(spill.material.maskNode).toBeTruthy();
    expect(spill.material.opacityNode).toBeTruthy();
    expect(road.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    for (const material of [spill.material, road.material]) {
      expect(material.transparent).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(material.blending).toBe(THREE.AdditiveBlending);
      expect(material.map).toBe(spill.material.map);
    }
    const { full, end } = streetRanges.pool;
    expect(end).toBeLessThan(streetRanges.lamp.end);
    // The spill weights individual vertices. The road weights the
    // complete pool from the point directly below the lamp head.
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      range.center.set(-3.27, full + (end - full) * t);
      lamps.layers[1]!.update(range.center.x, range.center.y);
      expect(road.count).toBe(1);
      const intensity = 1 - THREE.MathUtils.smoothstep(t, 0, 1);
      expect(Array.from(road.instanceColor!.array)).toEqual([intensity, intensity, intensity]);
    }
  } finally {
    light.mockRestore();
    for (const item of resources) item.dispose();
  }
});
