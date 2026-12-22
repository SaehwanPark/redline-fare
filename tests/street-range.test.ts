import * as THREE from 'three';
import { expect, it } from 'vitest';
import { NearbyInstances, type Placement } from '../src/renderer/nearby-instances';
import { RoadLightPools } from '../src/renderer/road-light-pools';
import { StreetRange, streetRanges } from '../src/renderer/street-range';

function item(x: number, z: number, length: number): Placement {
  return { center: [x, 0, z], size: [1, 1, length], yaw: Math.PI / 2, color: 0xfedabc };
}

it('retains the entire rail footprint from either side of a streaming cell', () => {
  const { paving } = streetRanges;
  const layer = new NearbyInstances(
    [item(506, 0, 132), item(-506, 0, 132), item(450, 450, 1), item(-450, -450, 1)],
    new THREE.BoxGeometry(),
    new StreetRange(true).surface(paving, {}),
    paving,
  );
  try {
    const m = new THREE.Matrix4();
    for (const x of [39.999, 0, -40, 0, 40, -40.001]) {
      layer.update(x, 0);
      const kept = [];
      for (let i = 0; i < layer.mesh.count; i++) {
        layer.mesh.getMatrixAt(i, m);
        kept.push(m.elements[12]);
      }
      expect(kept).toEqual(x >= 40 ? [506] : x < -40 ? [-506] : [506, -506]);
    }
  } finally {
    layer.dispose();
  }
});

it('keeps space for the tip of a falling mast and removes its lights until recovery', () => {
  const entries = [{ ...item(413, 0, 1), poleId: 'one' }];
  const pole = new NearbyInstances(
    entries,
    new THREE.BoxGeometry(0.25, 8, 0.25).translate(0, 4, 0),
    new THREE.MeshBasicMaterial(),
    streetRanges.lamp,
    true,
  );
  const light = new NearbyInstances(
    entries,
    new THREE.BoxGeometry(0.25, 0.1, 0.25),
    new THREE.MeshBasicMaterial(),
    streetRanges.lamp,
  );
  const fallen = {
    revision: 1,
    hitAt: 0,
    impulse: 3000,
    fallen: [{ id: 'one', at: 0, dirX: -1, dirZ: 0 }],
  };
  try {
    pole.update(0, 0);
    light.update(0, 0);
    expect(pole.mesh.count).toBe(1);
    expect(light.mesh.count).toBe(0);
    for (const t of [0.12, 0.34, 0.68]) {
      pole.update(80, 0, t, fallen);
      light.update(80, 0, t, fallen);
      expect(pole.mesh.count).toBe(1);
      expect(light.mesh.count).toBe(0);
    }
    pole.update(80, 0, 1);
    light.update(80, 0, 1);
    expect(light.mesh.count).toBe(1);
    const restored = new THREE.Matrix4();
    pole.mesh.getMatrixAt(0, restored);
    expect(restored.elements[5]).toBe(1);
  } finally {
    pole.dispose();
    light.dispose();
  }
});

it('uses multisample coverage on solid fixtures and preserves additive light opacity', () => {
  const range = new StreetRange(true);
  const solid = range.surface(streetRanges.trim, { roughness: 0.78 });
  const glass = range.light(streetRanges.lamp, { color: 0xffefd7 });
  const glow = range.light(streetRanges.lamp, {
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.52,
  });
  try {
    for (const mat of [solid, glass, glow]) {
      expect('maskNode' in mat && mat.maskNode).toBeTruthy();
      expect('opacityNode' in mat && mat.opacityNode).toBeTruthy();
    }
    expect(solid.alphaToCoverage && glass.alphaToCoverage).toBe(true);
    expect(glow.alphaToCoverage || glow.depthWrite).toBe(false);
    expect(glow.blending).toBe(THREE.AdditiveBlending);
    expect(glow.opacity).toBe(0.52);
  } finally {
    solid.dispose();
    glass.dispose();
    glow.dispose();
  }
});

it('fades the pool from the lamp head and restores the exact original tint on approach', () => {
  const focus = new THREE.Vector2(0, 3.27);
  const entry = { ...item(0, 0, 1), district: 'old_city' as const, poleId: 'one' };
  const layer = new RoadLightPools([entry], new THREE.MeshBasicMaterial(), focus);
  try {
    const tint = layer.mesh.instanceColor!;
    const sample = (metres: number) => {
      focus.y = metres + 3.27;
      layer.update(focus.x, focus.y);
      expect(layer.mesh.count).toBe(1);
      return Array.from(tint.array);
    };
    const near = sample(0);
    expect(near).toEqual(Array.from(new Float32Array(new THREE.Color(entry.color).toArray())));
    expect(sample(171)).toEqual(near);
    const half = near.map((v) => v * 0.5);
    expect(sample(226)).toEqual(half);
    const version = tint.version;
    expect(sample(226)).toEqual(half);
    expect(tint.version).toBe(version);
    expect(sample(227)[0]).toBeLessThan(half[0]!);
    expect(sample(226)).toEqual(half);
    expect(sample(281)).toEqual([0, 0, 0]);
    expect(sample(282)).toEqual([0, 0, 0]);
    expect(sample(226)).toEqual(half);
    expect(sample(171)).toEqual(near);
  } finally {
    layer.dispose();
  }
});

it('rebinds road light colours after a broken pole, a cell change and recovery', () => {
  const entries = [0, 226].map((x, i) => ({
    ...item(x, 0, 1),
    district: 'center_city' as const,
    poleId: String(i),
    color: i ? 0x00ff00 : 0xff0000,
  }));
  const layer = new RoadLightPools(
    entries,
    new THREE.MeshBasicMaterial(),
    new THREE.Vector2(0, 3.27),
  );
  const tint = () => Array.from(layer.mesh.instanceColor!.array.slice(0, 3 * layer.mesh.count));
  const hit = {
    revision: 1,
    hitAt: 0,
    impulse: 3000,
    fallen: [{ id: '0', at: 0, dirX: -1, dirZ: 0 }],
  };
  try {
    layer.update(0, 0);
    expect(tint()).toEqual([1, 0, 0, 0, 0.5, 0]);
    layer.update(0, 0, 0.1, hit);
    expect(tint()).toEqual([0, 0.5, 0]);
    layer.update(400, 0, 0.2, hit);
    expect(tint()).toEqual([0, 0.5, 0]);
    layer.update(0, 0, 1);
    expect(tint()).toEqual([1, 0, 0, 0, 0.5, 0]);
  } finally {
    layer.dispose();
  }
});

it('fades opposite facing lamps independently without accumulating colour error', () => {
  const focus = new THREE.Vector2();
  const lamps = [-1, 1].map((sign, i) => ({
    ...item(226, 0, 1),
    district: 'old_city' as const,
    poleId: String(i),
    yaw: sign < 0 ? Math.PI : 0,
  }));
  const layer = new RoadLightPools(lamps, new THREE.MeshBasicMaterial(), focus);
  const colour = new THREE.Color(lamps[0]!.color).toArray();
  try {
    for (const x of [0, 60, -60, 14, 0]) {
      focus.x = x;
      layer.update(x, 0);
      const expected = [229.27, 222.73].flatMap((centre) => {
        const t = THREE.MathUtils.clamp((281 - (centre - x)) / 110, 0, 1);
        return colour.map((channel) => Math.fround(channel * t * t * (3 - 2 * t)));
      });
      const tint = layer.mesh.instanceColor!;
      expect(layer.mesh.count).toBe(2);
      for (const [k, value] of expected.entries()) expect(tint.array[k]).toBeCloseTo(value, 6);
    }
  } finally {
    layer.dispose();
  }
});
