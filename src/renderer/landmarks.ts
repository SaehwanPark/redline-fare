import { portico } from './portico';
import { porticoMaterial } from './portico-atlas';
import type { Night } from './shop-glass';
import { boathouses } from './boathouses';
import { friendshipGate } from './friendship-gate';
import { coatHall, hallMaterial, type HallFinish } from './hall-atlas';
import { civicHall } from './civic-hall';
import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';
import { MeshBatch, type Disposable } from './mesh-batch';

export function buildLandmarks(landmarks: readonly LandmarkDef[], night: Night) {
  const group = new THREE.Group();
  const resources: Disposable[] = [];
  const clocks: ((hour: number) => void)[] = [];
  let previousHour = -1;
  const masonry = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  const lanterns = lamps.clone();
  resources.push(masonry, lamps, lanterns);
  const facing = landmarks.some((lm) => lm.kind === 'station_30th' || lm.kind === 'art_museum')
    ? porticoMaterial(night, resources)
    : masonry;
  const stone =
    night && landmarks.some((lm) => lm.kind === 'city_hall' || lm.kind === 'independence_hall')
      ? hallMaterial(landmarks, night, resources)
      : undefined;
  for (const lm of landmarks) {
    const wall = new MeshBatch(),
      glow = new MeshBatch();
    const row = lm.kind === 'boathouse_row';
    let solid: THREE.Mesh;
    let setTime: ReturnType<typeof civicHall> | undefined;
    if (row) solid = boathouses(lm, glow, resources, night);
    else if (lm.kind === 'station_30th' || lm.kind === 'art_museum')
      solid = new THREE.Mesh(portico(lm, glow), facing);
    else {
      if (lm.kind === 'chinatown_gate') {
        friendshipGate(lm, wall, glow);
        solid = new THREE.Mesh(wall.build(), masonry);
      } else {
        const finish: HallFinish = [];
        setTime = civicHall(lm, wall, glow, finish);
        const geo = wall.build();
        solid = stone
          ? new THREE.Mesh(coatHall(lm, geo, finish), stone)
          : new THREE.Mesh(geo, masonry);
      }
    }
    solid.castShadow = solid.receiveShadow = true;
    const light = new THREE.Mesh(glow.build(), row ? lanterns : lamps);
    if (setTime) {
      const positions = light.geometry.getAttribute('position');
      if (!(positions instanceof THREE.BufferAttribute)) throw Error('Clock needs a packed batch');
      const point = setTime;
      clocks.push((hour) => point(positions, hour));
      light.name = lm.kind + ' clock';
    }
    const root = new THREE.Group();
    root.position.set(lm.x, 0, lm.z);
    root.rotation.y = lm.yawRad;
    root.add(solid, light);
    group.add(root);
    resources.push(solid.geometry, light.geometry);
  }
  return {
    group,
    update(value: number, hour: number) {
      if (hour !== previousHour) {
        for (let i = 0; i < clocks.length; i++) clocks[i]!(hour);
        previousHour = hour;
      }
      lanterns.color.setScalar(0.28 + value * 2.79);
      lamps.color.setScalar(0.68 + value * 1.816);
    },
    dispose() {
      for (const item of resources) item.dispose();
    },
  };
}

export type BuiltLandmarks = ReturnType<typeof buildLandmarks>;
