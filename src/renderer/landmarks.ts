import type { Night } from './shop-glass';
import { boathouses } from './boathouses';
import { friendshipGate } from './friendship-gate';
import { civicHall } from './civic-hall';
import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';
import { MeshBatch, type Disposable } from './mesh-batch';

const shadow = 0x344357;

function landmark(lm: LandmarkDef, wall: MeshBatch, glow: MeshBatch) {
  const w = lm.halfWidthX,
    l = lm.halfLengthZ,
    h = lm.heightM;
  const main = lm.primaryColorHex,
    accent = lm.accentColorHex;
  if (lm.kind === 'city_hall' || lm.kind === 'independence_hall') {
    civicHall(lm, wall, glow);
  } else if (lm.kind === 'chinatown_gate') {
    friendshipGate(lm, wall, glow);
  } else {
    const station = lm.kind === 'station_30th';
    wall.box(main, [w * 2, h * 0.203, l * 2], [0, h * 0.1015, 0]);
    wall.box(shadow, [w * 1.732, h * 0.624, l * 1.687], [0, h * 0.512, 0]);
    for (let i = -7; i <= 7; i++) {
      wall.box(main, [w * 0.062, h * 0.622, l * 1.897], [(w * i) / 7.81, h * 0.517, 0]);
      wall.box(main, [w * 1.91, h * 0.622, l * 0.059], [0, h * 0.517, (l * i) / 7.81]);
    }
    glow.box(0xffdfaf, [w * 1.814, 0.388, l * 1.814], [0, h * 0.73, 0]);
    wall.box(main, [w * 1.98, h * 0.11, l * 1.971], [0, h * 0.875, 0]);
    wall.box(accent, [w * 2, h * 0.033, l * 2], [0, h * 0.936, 0]);
    if (!station)
      wall.add(
        new THREE.ConeGeometry(1, h * 0.123, 4)
          .rotateY(Math.PI / 4)
          .scale(w * 0.78, 1, l * 1.39)
          .translate(0, h * 0.982, 0),
        main,
      );
  }
}

export function buildLandmarks(landmarks: readonly LandmarkDef[], night: Night) {
  const group = new THREE.Group();
  const resources: Disposable[] = [];
  const masonry = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  const lanterns = lamps.clone();
  resources.push(masonry, lamps, lanterns);
  for (const lm of landmarks) {
    const wall = new MeshBatch(),
      glow = new MeshBatch();
    const row = lm.kind === 'boathouse_row';
    if (!row) landmark(lm, wall, glow);
    const solid = row
      ? boathouses(lm, glow, resources, night)
      : new THREE.Mesh(wall.build(), masonry);
    solid.castShadow = solid.receiveShadow = true;
    const light = new THREE.Mesh(glow.build(), row ? lanterns : lamps);
    const root = new THREE.Group();
    root.position.set(lm.x, 0, lm.z);
    root.rotation.y = lm.yawRad;
    root.add(solid, light);
    group.add(root);
    resources.push(solid.geometry, light.geometry);
  }
  return {
    group,
    setNightGlow(value: number) {
      lanterns.color.setScalar(0.28 + value * 2.79);
      lamps.color.setScalar(0.68 + value * 1.816);
    },
    dispose() {
      for (const item of resources) item.dispose();
    },
  };
}

export type BuiltLandmarks = ReturnType<typeof buildLandmarks>;
