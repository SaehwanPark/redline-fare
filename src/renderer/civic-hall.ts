import { bays, floors, hallProfile } from './hall-profile';
import type { HallFinish } from './hall-atlas';
import { addClockHands } from './tower-clock';
import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';
import { type MeshBatch } from './mesh-batch';

const baseHeight = 2.72;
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
    wall.add(face(r * 0.936, 0.035), shadow);
    wall.add(
      new THREE.TorusGeometry(r * 0.85, 0.024 * r, 4, 32).translate(0, y, r + 0.111).rotateY(angle),
      0xd7b768,
    );
    for (let j = -2; j <= 2; j++) {
      const x = j * r * 0.335;
      wall.add(
        new THREE.BoxGeometry(r * 0.18, h * 0.034, 0.29).translate(x, h * 0.614, r).rotateY(angle),
        shadow,
      );
    }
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
    glow.add(face(r * 0.083, 0.285), 0xba8e40);
    for (let x = -1; x <= 1; x++)
      wall.add(
        new THREE.BoxGeometry(r * 0.265, h * 0.087, 0.17)
          .translate(x * r * 0.48, h * 0.49, r)
          .rotateY(angle),
        shadow,
      );
  }
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const x = i * 1.035 * r,
        z = j * 1.035 * r;
      wall.add(
        new THREE.CylinderGeometry(0.118 * r, 0.143 * r, h * 0.153, 6).translate(x, h * 0.701, z),
        0xfff1d2,
      );
      wall.add(new THREE.ConeGeometry(0.121 * r, h * 0.066, 6).translate(x, h * 0.81, z), 0x4a5a60);
      for (const v of [0.632, 0.761, 0.784])
        wall.box(0xcebf9c, [0.379 * r, 0.011 * h, 0.379 * r], [x, h * v, z]);
    }
  for (const y of [0.371, 0.473, 0.564, 0.638, 0.782])
    wall.box(0x817970, [2.372 * r, 0.005 * h, 2.372 * r], [0, h * y, 0]);
  for (let i = 0; i < 8; i++) {
    const yaw = (i * Math.PI) / 4;
    wall.add(
      new THREE.BoxGeometry(r * 0.27, h * 0.058, r * 0.12)
        .translate(0, h * 0.847, r * 0.848)
        .rotateY(yaw),
      shadow,
    );
    wall.add(
      new THREE.CylinderGeometry(0.061 * r, 0.085 * r, h * 0.067, 6)
        .translate(r * 0.323, h * 0.851, r * 0.885)
        .rotateY(yaw),
      limestone,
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

// Decorative stonework at car height is inset into the box. The sill,
// voussoirs and upper colonnade can project above the driver's head.
function elevation(lm: LandmarkDef, wall: MeshBatch, side: number, finish: HallFinish) {
  const { brick, w, d, h, radius, spring, paneWidth, paneHeight } = hallProfile(lm, side % 2 === 1);
  const yaw = (side * Math.PI) / 2;
  const trim = brick ? 0xf7e9d0 : 0xe4dac6;
  const grey = brick ? 0xcdbfa5 : 0xaa9f8c;
  const sash = brick ? 0xbfb39c : 0x746a59;
  const ink = 0x233347;
  const gate = brick ? 0x663124 : 0x1c2d41;
  const face = (
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    depth: number,
    tint: number,
    paint = false,
  ) => {
    const start = wall.vertexCount;
    wall.add(geo.translate(x, y, d + depth).rotateY(yaw), tint);
    if (paint) finish.push([start, wall.vertexCount]);
  };
  const block = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    tint: number,
    paint = false,
  ) => face(new THREE.BoxGeometry(width, height, depth), x, y, z, tint, paint);
  const panel = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    tint: number,
    paint = false,
  ) => {
    const bottom = Math.max(baseHeight, y - height / 2);
    const top = y + height / 2;
    if (top > bottom)
      face(new THREE.PlaneGeometry(width, top - bottom), x, (top + bottom) / 2, z, tint, paint);
  };

  // Tessellate the base course directly on the collision box. A recess
  // or a projecting step here would mislead a driver parking at the gate.
  const base = (from: number, to: number, tint: number) =>
    face(
      new THREE.PlaneGeometry(to - from, baseHeight),
      (to + from) / 2,
      baseHeight / 2,
      0,
      tint,
      tint !== trim,
    );
  const jamb = radius * 1.32;
  base(-w, -jamb, lm.primaryColorHex);
  base(-jamb, -radius, trim);
  base(-radius, radius, gate);
  base(radius, jamb, trim);
  base(jamb, w, lm.primaryColorHex);
  for (const s of [-1, 1]) {
    const x = (s * (w + jamb)) / 2;
    block(x, h * 0.124, 0.042, w - jamb, h * 0.004, 0.419, 0x7a7267);
    block(x, h * 0.132, 0.108, w - jamb, h * 0.011, 0.667, trim);
  }
  panel(0, spring * 0.5, -0.059, radius * 2, spring, gate, true);
  face(new THREE.CircleGeometry(radius, 18, 0, Math.PI), 0, spring, -0.056, gate, true);
  face(new THREE.RingGeometry(radius, radius * 1.28, 20, 1, 0, Math.PI), 0, spring, 0.158, trim);
  for (let i = 0; i < 13; i++) {
    const a = (i * Math.PI) / 13;
    face(
      new THREE.RingGeometry(radius * 1.06, radius * 1.261, 3, 1, a, Math.PI / 13 - 0.019),
      0,
      spring,
      0.21,
      i % 2 ? grey : trim,
    );
  }
  block(0, spring + radius * 1.21, 0.225, 0.77, 1.27, 0.369, trim);
  for (const i of [-1, 0, 1]) {
    panel(i * radius * 0.667, spring * 0.442, -0.03, radius * 0.602, spring * 0.69, 0x344454, true);
    panel(i * radius * 0.667, spring * 0.414, -0.01, radius * 0.54, spring * 0.6, gate, true);
  }
  for (const s of [-1, 1]) {
    panel(s * radius * 1.16, spring * 0.5, 0, radius * 0.32, spring, trim);
    block(s * radius * 1.16, spring, 0.106, radius * 0.59, 0.642, 0.684, trim);
  }
  for (let j = 1; j < 8; j++) {
    face(
      new THREE.BoxGeometry(0.086, radius, 0.079)
        .translate(0, radius / 2, 0)
        .rotateZ((Math.PI * j) / 8 - Math.PI / 2),
      0,
      spring,
      0.011,
      sash,
    );
  }
  const middle = 0.216 * h;
  block(0, middle, 0.19, w * 0.496, h * 0.094, 0.56, ink, true);
  for (let j = -3; j <= 3; j++)
    block(j * w * 0.078, middle, 0.45, w * 0.023, h * 0.11, 0.694, trim);
  block(0, middle - 0.048 * h, 0.224, 0.593 * w, h * 0.009, 0.77, grey);
  block(0, middle + 0.055 * h, 0.297, 0.621 * w, h * 0.008, 0.81, trim);
  if (brick) {
    face(
      new THREE.ConeGeometry(1, h * 0.122, 4).rotateY(Math.PI / 4).scale(w * 0.51, 1, w * 0.12),
      0,
      h * 0.337,
      -w * 0.069,
      trim,
    );
    block(0, h * 0.279, 0.47, w * 0.721, 0.242, 0.338, grey);
    // A vent recessed between the raking cornices of the pediment.
    const iris = Math.min(h * 0.032, w * 0.053);
    face(new THREE.CircleGeometry(iris, 24), 0, h * 0.318, 0.191, shadow);
    face(new THREE.TorusGeometry(iris, 0.142, 6, 24), 0, h * 0.318, 0.211, grey);
    for (const row of [-2, -1, 0, 1, 2]) {
      const inset = row * 0.307;
      block(
        0,
        h * 0.318 + iris * inset,
        0.237,
        1.79 * iris * Math.sqrt(1 - inset * inset),
        0.094,
        0.116,
        sash,
      );
    }
    for (const sign of [-1, 1]) {
      const run = w * 0.337,
        rise = h * 0.111;
      face(
        new THREE.BoxGeometry(Math.hypot(run, rise), 0.147, w * 0.096).rotateZ(
          -sign * Math.atan2(rise, run),
        ),
        sign * run * 0.5,
        h * 0.338,
        -w * 0.023,
        grey,
      );
    }
    for (let i = -14; i <= 14; i++)
      block(i * w * 0.023, h * 0.274, 0.492, w * 0.011, 0.241, 0.294, trim);
    for (const i of [-6, -5, -4, -3, 3, 4, 5, 6]) {
      const x = (w * i) / 7;
      block(x, h * 0.285, -w * 0.041, w * 0.069, h * 0.071, w * 0.081, trim);
      block(x, h * 0.286, 0, w * 0.046, h * 0.049, 0.18, ink);
      block(x, h * 0.286, 0.118, 0.11, h * 0.049, 0.082, sash);
      for (const y of [0.276, 0.292]) block(x, h * y, 0.119, w * 0.046, 0.09, 0.081, sash);
      block(x, h * 0.26, 0.164, w * 0.062, 0.232, 0.32, grey);
      face(
        new THREE.ConeGeometry(1, 0.92, 4).rotateY(Math.PI / 4).scale(w * 0.066, 1, w * 0.075),
        x,
        h * 0.331,
        -w * 0.039,
        0x484248,
      );
    }
  } else {
    face(
      new THREE.CylinderGeometry(w * 0.164, w * 0.342, h * 0.104, 4).rotateY(Math.PI / 4),
      0,
      h * 0.323,
      -w * 0.145,
      lm.accentColorHex,
    );
    block(0, h * 0.378, -w * 0.143, w * 0.262, h * 0.008, w * 0.273, trim);
    face(new THREE.ConeGeometry(0.522, h * 0.056, 6), 0, h * 0.407, -w * 0.143, slate);
  }
  for (const i of bays) {
    const x = (i * w) / 7;
    const width = paneWidth;
    for (const floor of floors) {
      const y = h * floor,
        height = paneHeight;
      panel(x, y, -0.054, width, height, ink, true);
      panel(x, y, -0.024, 0.121, height, sash);
      panel(x, y + height * 0.144, -0.017, width, 0.138, grey);
      block(x, y + height * 0.543, 0.09, width * 1.353, 0.337, 0.758, trim);
      block(x, y + height * 0.607, 0.107, width * 1.464, 0.166, 0.833, grey);
      if (floor === 0.186 || !brick)
        block(x, y - height * 0.519, 0.091, width * 1.286, 0.238, 0.567, trim);
    }
    const edge = x + Math.sign(x) * w * 0.069;
    // Finish on the upper belt course instead of leaving a cut
    // end where a long pilaster would meet the collider below.
    panel(edge, h * 0.186, 0, w * 0.019, h * 0.102, trim);
    if (!brick) {
      block(edge, h * 0.193, 0.094, w * 0.041, h * 0.123, 0.615, trim);
      block(edge, h * 0.246, 0.162, w * 0.063, 0.679, 0.937, grey);
      block(x, h * 0.283, -w * 0.033, w * 0.074, h * 0.061, w * 0.095, slate);
      block(x, h * 0.281, w * 0.016, w * 0.045, h * 0.038, 0.21, ink);
      block(x, h * 0.312, -w * 0.018, w * 0.086, 0.28, w * 0.091, trim);
    }
  }
}

export function civicHall(
  lm: LandmarkDef,
  wall: MeshBatch,
  glow: MeshBatch,
  finish: HallFinish = [],
) {
  const w = lm.halfWidthX,
    l = lm.halfLengthZ,
    h = lm.heightM;
  const brick = lm.kind === 'independence_hall';
  const roof = brick ? 0x484248 : lm.accentColorHex;
  const trim = brick ? 0xf0e5ca : limestone;
  const body = wall.vertexCount;
  wall.box(
    lm.primaryColorHex,
    [2 * w - 0.17, h * 0.269 - baseHeight + 0.04, 2 * l - 0.17],
    [0, h * 0.1345 + baseHeight / 2 - 0.02, 0],
  );
  finish.push([body, wall.vertexCount]);
  for (const ratio of [0.238, 0.262]) {
    wall.box(0x7a7267, [2 * w + 0.48, h * 0.004, 2 * l + 0.48], [0, h * (ratio - 0.008), 0]);
    wall.box(trim, [2 * w + 0.88, h * 0.011, 2 * l + 0.88], [0, h * ratio, 0]);
  }
  wall.add(
    new THREE.CylinderGeometry(0.62, 1, 0.08, 4)
      .rotateY(Math.PI / 4)
      .scale(w * 1.47, h, l * 1.47)
      .translate(0, h * 0.304, 0),
    roof,
  );
  for (let i = 0; i < 4; i++) elevation(lm, wall, i, finish);
  if (brick) {
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const x = i * (w - 2.51),
          z = j * (l - 5.84);
        wall.box(lm.primaryColorHex, [2.63, 6.83, 3.42], [x, h * 0.347, z]);
        wall.box(trim, [2.88, 0.376, 3.67], [x, h * 0.347 + 3.07, z]);
        for (const s of [-1, 1])
          wall.box(0x8f5333, [0.836, 1.214, 0.872], [x, h * 0.347 + 3.92, z + s]);
      }
  } else
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const x = i * w * 0.861,
          z = j * l * 0.861;
        wall.box(trim, [w * 0.26, h * 0.051, l * 0.26], [x, h * 0.259, z]);
        wall.box(0xa09990, [w * 0.284, h * 0.012, l * 0.284], [x, h * 0.286, z]);
        wall.add(
          new THREE.CylinderGeometry(w * 0.081, w * 0.218, h * 0.097, 4)
            .rotateY(Math.PI / 4)
            .translate(x, h * 0.34, z),
          roof,
        );
        wall.box(trim, [w * 0.142, h * 0.009, l * 0.142], [x, h * 0.39, z]);
        wall.add(
          new THREE.ConeGeometry(w * 0.019, h * 0.054, 6).translate(x, h * 0.421, z),
          0x3a5052,
        );
      }
  clockTower(wall, glow, h, roof);
  return addClockHands(glow, h);
}
