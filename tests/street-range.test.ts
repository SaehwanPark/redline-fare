import * as THREE from 'three';
import { expect, it } from 'vitest';
import { NearbyInstances, type Placement } from '../src/renderer/nearby-instances';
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
