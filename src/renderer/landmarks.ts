import { landmarkParts } from '../shared/landmark-parts';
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
    const parts = landmarkParts(lm);
    const gap = parts[1]!.x;
    for (const { x, width, height, length } of parts) {
      wall.add(
        new THREE.CylinderGeometry(0.67, 0.791, h * 0.721, 10).translate(x, h * 0.36, 0),
        main,
      );
      wall.box(0x746d61, [width, height, length], [x, height / 2, 0]);
      wall.box(0x9f9280, [width + 0.001, 0.142, length + 0.001], [x, height - 0.124, 0]);
      wall.box(accent, [1.85, 0.54, 1.72], [x, h * 0.57, 0]);
    }
    wall.box(0x134f64, [2 * gap + 1.96, 1.484, l * 1.83], [0, h * 0.651, 0]);
    wall.box(main, [2 * gap + 3, 0.365, l * 2.189], [0, h * 0.727, 0]);
    for (let i = -4; i <= 4; i++) {
      wall.box(accent, [2.24, 0.921, l * 2.68], [i * 2.215, h * 0.79 + i * i * 0.052, 0]);
      wall.box(0x337375, [1.711, 0.467, l * 2.21], [i * 1.708, h * 0.862 + i * i * 0.048, 0]);
      glow.box(0xffca6b, [0.86, 0.74, l * 1.92], [i * 1.433, h * 0.65, 0]);
    }
  } else if (lm.kind === 'boathouse_row') {
    const step = l / 3;
    for (const [i, { z, width, length, height: base }] of landmarkParts(lm).entries()) {
      wall.box(i % 2 === 0 ? main : 0x986658, [width, base, length], [0, base * 0.5, z]);
      wall.add(
        new THREE.ConeGeometry(0.76, 0.36 * h, 4)
          .rotateY(Math.PI / 4)
          .scale(w * 1.615, 1, step * 0.84)
          .translate(0, base + 0.17 * h, z),
        accent,
      );
      glow.box(0xffe5ad, [1.744 * w, 0.31, 0.924 * step], [0, base, z]);
      for (let j = -1; j <= 1; j++)
        wall.box(
          shadow,
          [width + 0.002, h * 0.332, step * 0.145],
          [0, base * 0.38, z + j * step * 0.217],
        );
    }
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

export function buildLandmarks(landmarks: readonly LandmarkDef[]) {
  const group = new THREE.Group();
  const resources: Disposable[] = [];
  const masonry = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  resources.push(masonry, lamps);
  for (const lm of landmarks) {
    const wall = new MeshBatch(),
      glow = new MeshBatch();
    landmark(lm, wall, glow);
    const solid = new THREE.Mesh(wall.build(), masonry);
    solid.castShadow = solid.receiveShadow = true;
    const light = new THREE.Mesh(glow.build(), lamps);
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
      lamps.color.setScalar(0.68 + value * 1.816);
    },
    dispose() {
      for (const item of resources) item.dispose();
    },
  };
}

export type BuiltLandmarks = ReturnType<typeof buildLandmarks>;
