import * as THREE from 'three';
import { MeshBatch, type Point } from './mesh-batch';
import { lowerFlank, trackBodyY } from './vehicle-arches';
import { buildCabin, buildShoulder, bumper } from './vehicle-panels';
import type { VehiclePreset } from '../shared/presets';

const carbon = 0x181e26,
  voidBlack = 0x080d11,
  edge = 0x414c59,
  white = 0xffffff;

export function panels() {
  return {
    paint: new MeshBatch(),
    trim: new MeshBatch(),
    glass: new MeshBatch(),
    brakes: new MeshBatch(),
    heads: new MeshBatch(),
    hazards: new MeshBatch(),
    reverse: new MeshBatch(),
  };
}
export type Body = ReturnType<typeof panels>;
export function strut(
  batch: MeshBatch,
  color: number,
  a: Point,
  b: Point,
  width: number,
  depth: number,
) {
  const angle = Math.atan2(b[2] - a[2], b[1] - a[1]);
  batch.add(
    new THREE.BoxGeometry(width, Math.hypot(b[1] - a[1], b[2] - a[2]), depth)
      .rotateX(angle)
      .translate(a[0], (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
    color,
  );
}

// Carry the bonnet, splitter and light housings around the same curved
// nose. Leave the lip of both wheel arches and their mounting planes fixed.
function coupe(x: number, y: number, z: number): Point {
  const nose = Math.min(1, Math.max(0, (-z - 1.45) / 0.8));
  const end = Math.max(0, Math.abs(z) - 1.72) / 0.56;
  const deck = Math.max(0, Math.min(1, (y + 0.7) / 0.6));
  const crown = Math.exp(-(((Math.abs(x) - 0.708) / 0.177) ** 2 + ((z + 1.44) / 0.64) ** 2));
  const ridge = 0.115 * crown * Math.min(1, Math.max(0, (y + 0.166) / 0.13));
  const fall = (0.198 * nose ** 2 + 0.034 * nose) * (1 - 0.22 * x * x) * deck;
  const roof = Math.min(1, Math.max(0, (y + 0.022) / 0.25));
  return [
    x * (1 - 0.047 * end ** 2),
    y +
      ridge -
      fall +
      0.025 * roof * (1 - ((z - 0.12) / 0.94) ** 2) * Math.max(0, 1 - Math.abs(z - 0.12) / 1.2),
    z - Math.sign(z) * 0.136 * x * x * end ** 2,
  ];
}

function wing(body: Body, rs: boolean, l: number) {
  const { trim, paint } = body;
  const y = rs ? 0.19 : 0.135,
    z = l - 0.26,
    w = rs ? 0.93 : 0.865;
  const foil = (h: number, depth: number, angle: number, pos: number) => {
    trim.add(new THREE.BoxGeometry(2 * w, 0.03, depth).rotateX(angle).translate(0, h, pos), carbon);
    trim.box(
      edge,
      [2 * w, 0.022, 0.014],
      [0, h + 0.013 + (Math.sin(-angle) * depth) / 2, pos + depth / 2],
    );
  };
  foil(y, 0.247, -0.12, z);
  if (rs) {
    foil(y + 0.062, 0.106, -0.336, z + 0.18);
    // A thin central spine smoothly tapers into the engine cover.
    for (const s of [-1, 1]) {
      const x = s * 0.012;
      const a: Point = [x, 0.274, 0.55],
        b: Point = [x, 0.214, 1.48],
        c: Point = [x, 0.012, 1.86],
        d: Point = [x, -0.04, 1.05];
      if (s > 0) trim.quad(carbon, a, d, c, b);
      else trim.quad(carbon, b, c, d, a);
    }
    trim.box(edge, [0.024, 0.012, 0.8], [0, 0.244, 1.01]);
  }
  for (const s of [-1, 1]) {
    const x = s * (rs ? 0.43 : 0.49);
    const top: Point = [x, y + (rs ? 0.085 : -0.008), z - 0.05];
    const nose: Point = [x, y + (rs ? 0.04 : -0.011), z - (rs ? 0.24 : 0.05)];
    strut(trim, carbon, [x, -0.09, z - 0.32], nose, 0.048, 0.106);
    if (rs) {
      strut(trim, carbon, nose, top, 0.047, 0.048);
      strut(trim, edge, top, [x, y, z], 0.047, 0.044);
    }
    trim.box(
      carbon,
      [0.027, rs ? 0.249 : 0.162, rs ? 0.431 : 0.334],
      [s * w, y + 0.013, z + (rs ? 0.041 : 0)],
      0.012,
    );
    paint.box(
      white,
      [0.031, 0.022, rs ? 0.393 : 0.296],
      [s * w, y + (rs ? 0.116 : 0.077), z + (rs ? 0.041 : 0)],
    );
  }
}

export function trackBody(p: VehiclePreset) {
  const body = panels(),
    { paint, trim, glass, brakes, heads, reverse, hazards } = body;
  const rs = p.track?.model === 'gt3',
    w = p.halfWidthM - 0.014,
    l = p.halfLengthM - 0.027;
  const roof = rs ? 0.272 : 0.246;
  buildShoulder(paint, w, l, -0.94, 1.68);
  buildCabin(paint, glass, trim, w - 0.045, roof, -0.94, 1.68, -0.24, 0.495, 0.582, false, true);
  for (const sign of [-1, 1]) bumper(paint, w, l, sign);
  const flank = { ...p, halfWidthM: w, halfLengthM: l };
  trim.box(voidBlack, [1.13, 0.57, 2 * l - 0.124], [0, -0.51, 0], 0.065);
  trim.box(carbon, [w * 1.95, 0.045, 0.449], [0, -0.812, -l + 0.204], 0.021);
  // Thin, individually curved grille strips follow the bumper around the corners.
  for (let n = -9; n <= 9; n++) {
    const x = 0.085 * n;
    trim.box(voidBlack, [0.086, 0.223, 0.038], [x, -0.538, -l - 0.009 + 0.02 * x * x], 0.004);
    trim.box(carbon, [0.086, 0.214, 0.04], [x, -0.287, l + 0.002 - 0.019 * x * x], 0.004);
  }
  trim.box(voidBlack, [1.68, 0.204, 0.423], [0, -0.72, l - 0.205], 0.046);
  for (let i = -4; i <= 4; i++) {
    trim.add(
      new THREE.BoxGeometry(0.022, 0.148, 0.45).rotateX(0.23).translate(i * 0.181, -0.77, l - 0.22),
      carbon,
    );
  }
  // Low central deck and arched fenders flank the cooling outlets.
  const bonnet = rs ? paint : trim;
  bonnet.add(
    new THREE.BoxGeometry(1.07, 0.041, 1.131, 10, 1, 16)
      .rotateX(-0.017)
      .translate(0, -0.031, -1.54),
    rs ? white : carbon,
  );
  for (let i = 0; i < 7; i++)
    trim.box(carbon, [0.955, 0.016, 0.019], [0, -0.021 - i * 0.004, 1.74 + i * 0.045]);
  for (const side of [-1, 1]) {
    const x = side * w;
    lowerFlank(flank, side, paint, trim);
    // Side intakes, mirror shells, handles and a contrasting rocker.
    trim.box(carbon, [0.085, 0.08, 1.585], [x * 0.976, -0.738, 0], 0.021);
    trim.box(voidBlack, [0.035, 0.267, 0.31], [x - 0.02 * side, -0.452, 0.549], 0.017);
    strut(paint, white, [x, -0.604, 0.48], [x, -0.28, 0.69], 0.047, 0.035);
    trim.box(edge, [0.035, 0.024, 0.165], [x, -0.185, 0.192], 0.012);
    trim.box(carbon, [0.185, 0.034, 0.061], [x * 0.946, 0.011, -0.548]);
    paint.box(white, [0.19, 0.097, 0.147], [x * 1.058, 0.059, -0.526], 0.046);
    trim.box(0x526474, [0.15, 0.068, 0.024], [x * 1.058, 0.059, -0.452], 0.012);
    // Swept front lenses and two rows of cooling fins.
    paint.add(
      new THREE.SphereGeometry(1, 28, 16)
        .scale(0.204, 0.215, 0.602)
        .translate(x * 0.735, -0.201, -1.57),
      white,
    );
    const lamp = new THREE.SphereGeometry(0.15, 24, 14)
      .scale(1, 0.43, 1.41)
      .rotateX(-0.16)
      .translate(x * 0.735, -0.062, -l + 0.262);
    trim.add(lamp, voidBlack);
    heads.add(
      new THREE.TorusGeometry(0.119, 0.012, 6, 32)
        .scale(1, 1.32, 1)
        .rotateX(1.41)
        .translate(x * 0.735, -0.017, -l + 0.262),
      white,
    );
    for (let i = 0; i < 3; i++)
      heads.box(white, [0.038, 0.012, 0.022], [x * 0.735 + 0.041 * (i - 1), 0.005, -l + 0.245]);
    for (let i = 0; i < 4; i++)
      trim.box(edge, [0.386, 0.009, 0.035], [x * 0.67, -0.607 + i * 0.054, -l - 0.014]);
    paint.box(white, [0.058, 0.296, 0.071], [x * 0.485, -0.54, -l + 0.015], 0.022);
    for (let i = 0; i < 2; i++)
      trim.add(
        new THREE.BoxGeometry(0.189, 0.022, 0.302)
          .rotateX(0.26)
          .translate(x * 0.918, -0.671 + 0.108 * i, -l + 0.168),
        carbon,
      );
    if (rs) {
      // Open louvers over the front wheel and twin extraction banks.
      for (let i = 0; i < 7; i++)
        trim.add(
          new THREE.BoxGeometry(0.163, 0.033, 0.047)
            .rotateX(0.28)
            .translate(x * 0.796, -0.012, -1.47 + i * 0.063),
          carbon,
        );
      for (let i = 0; i < 4; i++)
        trim.add(
          new THREE.BoxGeometry(0.316, 0.034, 0.074)
            .rotateX(0.3)
            .translate(x * 0.32, -0.017, -1.64 + i * 0.093),
          voidBlack,
        );
    } else {
      trim.add(
        new THREE.BoxGeometry(0.142, 0.025, 0.245)
          .rotateX(-0.08)
          .translate(x * 0.334, -0.006, -1.36),
        voidBlack,
      );
      trim.box(edge, [0.015, 0.012, 1.057], [x * 0.11, -0.003, -1.548]);
    }
    // Distinct continuous and split rear light guides, exhaust tips and reverse lenses.
    const span = rs ? 0.84 : 0.565,
      origin = rs ? 0.421 : 0.558;
    brakes.box(white, [span, 0.033, 0.027], [side * origin, -0.202, l + 0.017], 0.011);
    brakes.box(white, [0.264, 0.018, 0.03], [side * 0.681, -0.269, l + 0.015], 0.007);
    hazards.box(white, [0.132, 0.021, 0.018], [side * 0.747, -0.305, l + 0.017], 0.007);
    reverse.box(white, [0.139, 0.022, 0.03], [side * 0.53, -0.367, l + 0.014]);
    for (let i = 0; i < 6; i++)
      trim.box(edge, [0.236, 0.014, 0.032], [side * 0.67, -0.59 + i * 0.028, l - 0.006]);
    const pipe = side * (rs ? 0.118 : 0.332);
    trim.add(
      new THREE.CylinderGeometry(0.076, 0.076, 0.159, 24)
        .rotateX(Math.PI / 2)
        .translate(pipe, -0.681, l - 0.058),
      0x949fa9,
    );
    trim.add(new THREE.CircleGeometry(0.061, 24).translate(pipe, -0.681, l + 0.022), voidBlack);
  }
  wing(body, rs, l);
  for (const part of Object.values(body)) {
    part.shape(coupe);
    part.translateY(trackBodyY);
  }
  return body;
}
