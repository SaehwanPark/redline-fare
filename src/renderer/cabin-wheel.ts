import * as T from 'three';
import { MeshBatch } from './mesh-batch';
import type { CabinLayout } from './cabin-layout';

const leather = 0x232932;
const recess = 0x0c1119;
const alloy = 0xa7b4bc;
const trim = 0x57636d;

export function steeringWheel({ rim: r, accent, sign, style }: CabinLayout) {
  const b = new MeshBatch();
  const circle = (
    radius: number,
    tube: number,
    color: number,
    z = 0,
    start = 0,
    arc = Math.PI * 2,
  ) => {
    const shape = new T.TorusGeometry(radius, tube, 12, Math.ceil((88 * arc) / (Math.PI * 2)), arc);
    b.add(shape.rotateZ(start).translate(0, 0, z), color);
  };
  const cap = (radius: number, depth: number, color: number, x: number, y: number, z: number) => {
    b.add(
      new T.CylinderGeometry(radius, radius, depth, 32).rotateX(Math.PI / 2).translate(x, y, z),
      color,
    );
  };
  if (style === 'classic') {
    circle(r, 0.014, 0x45251b);
    circle(r, 0.0127, 0x914727, 0.002);
    circle(r - 0.011, 0.0025, 0xf7c892, 0.008);
    for (const a of [-0.185, Math.PI + 0.185, -Math.PI / 2]) {
      b.add(
        new T.BoxGeometry(r - 0.011, 0.035, 0.013).translate(r * 0.5, 0, -0.002).rotateZ(a),
        alloy,
      );
      for (let i = 1; i < 4; i++)
        cap(
          0.009 - 0.00093 * i,
          0.001,
          recess,
          (0.048 + 0.031 * i) * Math.cos(a),
          (0.048 + 0.031 * i) * Math.sin(a),
          0.005,
        );
    }
    cap(0.059, 0.034, 0x27292b, 0, 0, 0.004);
    circle(0.052, 0.004, alloy, 0.02);
    cap(0.044, 0.015, leather, 0, 0, 0.024);
    circle(0.031, 0.0017, accent, 0.033);
    cap(0.014, 0.004, alloy, 0, 0, 0.032);
    return b.build();
  }
  if (style === 'prototype') {
    // Two sculpted grips around a low rectangular control panel.
    b.box(recess, [0.274, 0.121, 0.042], [0, -0.004, 0], 0.019);
    b.box(trim, [0.188, 0.1, 0.013], [0, 0, 0.019], 0.006);
    b.box(leather, [0.181, 0.094, 0.012], [0, 0, 0.023], 0.005);
    for (const side of [-1, 1]) {
      b.box(0x17191d, [0.049, 0.216, 0.046], [side * (r - 0.014), 0, 0], 0.023);
      b.box(0x313945, [0.04, 0.117, 0.045], [side * (r - 0.017), -0.007, 0.003], 0.018);
      b.box(recess, [0.066, 0.046, 0.038], [side * (r - 0.035), 0.079, 0.002], 0.016);
      b.box(accent, [0.021, 0.006, 0.039], [side * (r - 0.033), 0.101, 0.003], 0.003);
      cap(0.022, 0.021, alloy, side * 0.052, -0.014, 0.031);
      cap(0.019, 0.01, recess, side * 0.052, -0.014, 0.043);
      b.box(accent, [0.004, 0.012, 0.003], [side * 0.052, -0.003, 0.049]);
      for (const [i, color] of [0xff5c46, accent, 0x54c7fa, 0x8cec71].entries()) {
        const x = side * (0.102 - 0.022 * i);
        cap(0.0105, 0.014, recess, x, 0.037, 0.028);
        cap(0.0083, 0.017, color, x, 0.037, 0.033);
      }
    }
    b.box(accent, [0.037, 0.005, 0.002], [0, -0.018, 0.031]);
    return b.build();
  }
  circle(r, 0.017, leather);
  for (const a of [Math.PI, 0]) {
    circle(r - 0.003, 0.018, 0x1c212a, 0, a - 0.49, 0.98);
    for (const y of [-0.49, 0.49]) circle(r - 0.003, 0.0186, trim, 0, a + y, 0.024);
  }
  circle(r, 0.0175, accent, 0, Math.PI / 2 - 0.054, 0.108);
  for (let i = 0; i < 96; i++) {
    const a = ((i + 0.15) * Math.PI) / 48;
    b.add(
      new T.BoxGeometry(0.005, 0.00135, 0.0014).translate(0, r - 0.011, 0.0132).rotateZ(a),
      0x877b76,
    );
  }
  // Two thumb rests, metallic bezels, wheel switches and a split bottom spoke.
  for (const side of [-1, 1]) {
    const x = side * 0.112;
    const y = -0.019;
    b.box(leather, [0.119, 0.048, 0.035], [x, y, -0.007], 0.014);
    b.box(trim, [0.096, 0.034, 0.009], [x, y, 0.011], 0.004);
    b.box(recess, [0.083, 0.029, 0.01], [x, y + 0.001, 0.013], 0.004);
    b.box(alloy, [0.073, 0.0025, 0.003], [x, y + 0.016, 0.016]);
    for (let j = -1; j <= 1; j++) {
      const cx = x + 0.025 * j;
      b.box(leather, [0.021, 0.021, 0.004], [cx, y, 0.02], 0.002);
      b.box(0xcad7df, [0.007, 0.0014, 0.001], [cx, y, 0.0222]);
      if (j === side) b.box(0xcad7df, [0.0014, 0.007, 0.001], [cx, y, 0.0222]);
    }
    b.add(
      new T.BoxGeometry(0.024, 0.133, 0.024)
        .rotateZ(-side * 0.19)
        .translate(side * 0.028, -0.107, -0.006),
      leather,
    );
    b.add(
      new T.BoxGeometry(0.014, 0.105, 0.005)
        .rotateZ(-side * 0.19)
        .translate(side * 0.028, -0.107, 0.008),
      trim,
    );
    b.add(
      new T.SphereGeometry(0.023, 16, 10)
        .scale(1, 1.55, 0.82)
        .translate(side * (r - 0.015), 0.048, 0),
      leather,
    );
  }
  cap(0.069, 0.035, 0x141922, 0, 0, -0.009);
  circle(0.065, 0.006, trim, 0.012);
  cap(0.065, 0.016, leather, 0, 0, 0.015);
  if (sign > 0) {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      cap(0.004, 0.004, alloy, 0.051 * Math.cos(a), 0.051 * Math.sin(a), 0.023);
    }
  }
  cap(0.034, 0.004, recess, 0, 0, 0.025);
  circle(0.033, 0.001, alloy, 0.027);
  for (let i = -1; i <= 1; i++)
    b.add(
      new T.BoxGeometry(0.007, 0.025, 0.001).rotateZ(-0.47).translate(i * 0.011, 0, 0.028),
      i === 1 ? accent : alloy,
    );
  if (style === 'performance') {
    b.shape((x, y, z) => [x, y < -0.12 ? -0.12 + (y + 0.12) * 0.38 : y, z]);
  }
  return b.build();
}
