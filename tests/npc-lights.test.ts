import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { MINI_CITY_GRAPH } from '../src/data/mini-city';
import { CurbMarker } from '../src/renderer/curb-marker';
import { CityOverlays } from '../src/renderer/city-overlays';
import { createNpcRenderBuffer, NPC_ARCHETYPE_CODES, NPC_BLINKER_CODES } from '../src/shared';
import { NPC_ARCHETYPES } from '../src/traffic';

// Skip canvas creation for the shadow and road maps. Intersect the actual instanced geometry.
vi.mock('../src/renderer/textures', () => ({
  createStopIcon: () => new THREE.Texture(),
  createStopPad: () => new THREE.Texture(),
  createBlobShadowTexture: () => new THREE.Texture(),
  createRoadMaps: () => ({ map: new THREE.Texture(), roughnessMap: new THREE.Texture() }),
}));

it('exposes both hazard lights to a following driver, including on a turning bus', () => {
  const city = new CityOverlays(MINI_CITY_GRAPH);
  const zone = { active: false, purpose: null, x: 0, z: 0, yawRad: 0, widthM: 0, lengthM: 0 };
  const car = createNpcRenderBuffer(1);
  car.count = 1;
  car.blinkerCode[0] = NPC_BLINKER_CODES.hazard;
  // Isolate the car from the street geometry.
  car.posX[0] = 500;
  car.posZ[0] = 500;
  const amber = 0xf59e0b;
  try {
    for (const spec of Object.values(NPC_ARCHETYPES)) {
      car.archetypeCode[0] = NPC_ARCHETYPE_CODES[spec.archetype];
      car.lengthM[0] = spec.lengthM;
      car.heightM[0] = spec.heightM;
      car.widthM[0] = spec.widthM;
      car.posY[0] = spec.heightM * 0.5;
      for (const yaw of [0, Math.PI / 3]) {
        car.yawRad[0] = yaw;
        const rearColor = (side: number) => {
          const origin = new THREE.Vector3(side * spec.widthM * 0.44, spec.heightM * 0.4, 15);
          origin
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
            .add(new THREE.Vector3(500, 0, 500));
          const direction = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
          // Billboards face the camera, even when tested offscreen.
          const camera = new THREE.PerspectiveCamera();
          camera.position.copy(origin);
          camera.lookAt(origin.clone().add(direction));
          camera.updateMatrixWorld();
          const ray = new THREE.Raycaster();
          ray.setFromCamera(new THREE.Vector2(), camera);
          const visible = ray
            .intersectObject(city.group)
            .find(({ object }) => object.visible)?.object;
          expect(visible).toBeInstanceOf(THREE.Mesh);
          if (visible instanceof THREE.Mesh && visible.material instanceof THREE.MeshBasicMaterial)
            return visible.material.color.getHex();
          return null;
        };
        city.update(500, 500, 0, car, [], false, zone, []);
        city.group.updateMatrixWorld();
        // Three caches the bounding spheres used by raycasts across rotations.
        city.group.traverse((node) => {
          if (node instanceof THREE.InstancedMesh) node.computeBoundingSphere();
        });
        expect([rearColor(-1), rearColor(1)], spec.archetype + ' yaw ' + yaw).toEqual([
          amber,
          amber,
        ]);
        city.update(500, 500, 0.25, car, [], false, zone, []);
        expect(rearColor(-1)).not.toBe(amber);
        expect(rearColor(1)).not.toBe(amber);
      }
    }
  } finally {
    city.dispose();
  }
});

it('marks the full stop without stretching the passenger sign along a long curb', () => {
  const group = new THREE.Group();
  const stop = new CurbMarker(group);
  const zone = {
    active: true,
    purpose: 'pickup' as const,
    x: 10,
    z: -20,
    yawRad: 1.16,
    widthM: 3.8,
    lengthM: 12,
  };
  try {
    stop.update(zone, 10, 0, 0);
    const sign = group.children.find((o): o is THREE.Sprite => o instanceof THREE.Sprite)!;
    const pad = group.children.find((o) => o instanceof THREE.Mesh)!;
    const pickup = sign.material.map;
    const size = sign.scale.clone();
    expect(sign.visible).toBe(true);
    expect(pad.rotation.y).toBe(zone.yawRad);
    stop.update({ ...zone, lengthM: 24, purpose: 'dropoff' }, 10, 0, 1);
    expect(pad.scale.toArray()).toEqual([3.8, 1, 24]);
    expect(sign.scale).toEqual(size);
    expect(sign.material.map).not.toBe(pickup);
    stop.update({ ...zone, active: false }, 10, 0, 1);
    expect(group.children.some((o) => o.visible)).toBe(false);
  } finally {
    stop.dispose();
  }
});
