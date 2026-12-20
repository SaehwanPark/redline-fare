import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';
import { MeshBatch, type Disposable } from './mesh-batch';

const shadow = 0x344357,
  limestone = 0xdcd8c8,
  slate = 0x41475a;

// Both historic halls have a stepped tower. The four clock faces must be
// readable from either direction of the avenue, including in silhouette.
function clockTower(wall: MeshBatch, glow: MeshBatch, h: number, cap: number) {
  const r = h * 0.071;
  const y = h * 0.705;
  wall.box(limestone, [2 * r, h * 0.47, 2 * r], [0, h * 0.527, 0]);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      wall.box(0xf1ebd8, [r * 0.27, h * 0.38, r * 0.27], [s * r, h * 0.562, t * r]);
    }
  for (const yRatio of [0.407, 0.55, 0.593, 0.641, 0.771]) {
    wall.box(limestone, [2.45 * r, h * 0.017, 2.45 * r], [0, h * yRatio, 0]);
    wall.box(0xb0ac9e, [2.32 * r, h * 0.009, 2.32 * r], [0, h * (yRatio - 0.012), 0]);
  }
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const face = (radius: number, depth: number) =>
      new THREE.CylinderGeometry(radius, radius, 0.15, 24)
        .rotateX(Math.PI / 2)
        .translate(0, y, r + depth)
        .rotateY(angle);
    wall.add(face(r * 0.84, 0.035), shadow);
    glow.add(face(r * 0.726, 0.13), 0xfff7de);
    for (let n = 0; n < 12; n++) {
      wall.add(
        new THREE.BoxGeometry(r * 0.05, r * 0.128, 0.071)
          .translate(0, r * 0.625, 0)
          .rotateZ((n * Math.PI) / 6)
          .translate(0, y, r + 0.244)
          .rotateY(angle),
        slate,
      );
    }
    for (const [a, len] of [
      [-0.94, r * 0.552],
      [1.2, r * 0.418],
    ] as const) {
      wall.add(
        new THREE.BoxGeometry(r * 0.084, len, 0.08)
          .translate(0, len / 2, 0)
          .rotateZ(a)
          .translate(0, y, r + 0.249)
          .rotateY(angle),
        shadow,
      );
    }
    for (let x = -1; x <= 1; x++)
      wall.add(
        new THREE.BoxGeometry(r * 0.265, h * 0.087, 0.17)
          .translate(x * r * 0.48, h * 0.49, r)
          .rotateY(angle),
        shadow,
      );
  }
  for (const [top, bottom, height, mid, color] of [
    [0.94, 1.34, 0.047, 0.797, cap],
    [0.92, 0.92, 0.068, 0.846, limestone],
    [0.37, 1.11, 0.064, 0.905, cap],
    [0.45, 0.56, 0.028, 0.948, limestone],
    [0.084, 0.268, 0.051, 0.976, 0x54665f],
  ] as const) {
    wall.add(
      new THREE.CylinderGeometry(top * r, bottom * r, height * h, 8)
        .rotateY(Math.PI / 8)
        .translate(0, h * mid, 0),
      color,
    );
  }
}

function civicHall(lm: LandmarkDef, wall: MeshBatch, glow: MeshBatch) {
  const w = lm.halfWidthX,
    l = lm.halfLengthZ,
    h = lm.heightM;
  const brick = lm.kind === 'independence_hall';
  const stone = lm.primaryColorHex;
  const roof = brick ? 0x484248 : lm.accentColorHex;
  const trim = brick ? 0xf0e5ca : limestone;
  wall.box(stone, [w * 2, h * 0.269, l * 2], [0, h * 0.1345, 0]);
  for (const ratio of [0.028, 0.132, 0.239, 0.263]) {
    wall.box(trim, [w * 2 + 0.64, h * 0.009, l * 2 + 0.64], [0, h * ratio, 0]);
  }
  wall.add(
    new THREE.CylinderGeometry(0.62, 1, 0.08, 4)
      .rotateY(Math.PI / 4)
      .scale(w * 1.47, h, l * 1.47)
      .translate(0, h * 0.304, 0),
    roof,
  );
  for (const side of [-1, 1]) {
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) <= 1) continue;
      const x = (i * w) / 7;
      wall.box(trim, [w * 0.037, h * 0.254, 0.66], [x - w * 0.062, h * 0.127, side * l]);
      wall.box(trim, [0.66, h * 0.254, l * 0.037], [side * w, h * 0.127, (i * l) / 7 - l * 0.062]);
      for (const floor of [0.079, 0.186]) {
        const y = h * floor;
        wall.box(shadow, [w * 0.067, h * 0.073, 0.336], [x, y, side * l]);
        wall.box(shadow, [0.336, h * 0.073, l * 0.067], [side * w, y, (i * l) / 7]);
        wall.box(trim, [w * 0.086, 0.42, 0.701], [x, y + h * 0.041, side * l]);
      }
      if (!brick) wall.box(shadow, [w * 0.068, h * 0.052, 0.98], [x, h * 0.284, side * l * 0.943]);
    }
    wall.box(trim, [w * 0.48, h * 0.28, 2], [0, h * 0.14, side * l]);
    wall.box(shadow, [w * 0.245, h * 0.119, 2.27], [0, h * 0.0595, side * l]);
    wall.add(
      new THREE.CylinderGeometry(w * 0.122, w * 0.122, 0.55, 22)
        .rotateX(Math.PI / 2)
        .translate(0, h * 0.119, side * (l + 1)),
      shadow,
    );
    wall.box(roof, [w * 0.41, h * 0.094, 1.022], [0, h * 0.219, side * (l + 0.611)]);
    for (let j = -2; j <= 2; j++)
      wall.box(trim, [0.46, h * 0.097, 0.39], [j * w * 0.087, h * 0.217, side * (l + 1.219)]);
    for (const x of [-0.857, 0, 0.857]) {
      wall.box(stone, [w * 0.24, h * 0.281, w * 0.24], [w * x, h * 0.14, side * l * 0.913]);
      wall.add(
        new THREE.CylinderGeometry(w * 0.082, w * 0.237, h * 0.109, 4)
          .rotateY(Math.PI / 4)
          .translate(w * x, h * 0.326, side * l * 0.913),
        roof,
      );
      wall.box(trim, [0.5, h * 0.061, 0.5], [w * x, h * 0.39, side * l * 0.913]);
    }
  }
  clockTower(wall, glow, h, roof);
}

function landmark(lm: LandmarkDef, wall: MeshBatch, glow: MeshBatch) {
  const w = lm.halfWidthX,
    l = lm.halfLengthZ,
    h = lm.heightM;
  const main = lm.primaryColorHex,
    accent = lm.accentColorHex;
  if (lm.kind === 'city_hall' || lm.kind === 'independence_hall') {
    civicHall(lm, wall, glow);
  } else if (lm.kind === 'chinatown_gate') {
    const gap = Math.max(6.2, w * 0.88);
    for (const side of [-1, 1]) {
      wall.add(
        new THREE.CylinderGeometry(0.67, 0.791, h * 0.721, 10).translate(side * gap, h * 0.36, 0),
        main,
      );
      wall.box(0x746d61, [1.89, 1.08, 1.89], [side * gap, 0.54, 0]);
      wall.box(accent, [1.85, 0.54, 1.72], [side * gap, h * 0.57, 0]);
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
    for (let i = 0; i < 6; i++) {
      const z = -l + (i + 0.5) * step,
        base = h * (0.635 + 0.051 * (i % 2));
      wall.box(i % 2 === 0 ? main : 0x986658, [1.61 * w, base, 0.83 * step], [0, base * 0.5, z]);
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
          [1.625 * w, h * 0.332, step * 0.145],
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
