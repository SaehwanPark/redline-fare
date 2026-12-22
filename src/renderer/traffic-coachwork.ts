import * as THREE from 'three';
import { MeshBatch, type Point } from './mesh-batch';
import { loft } from './traffic-panels';
import { raisedLens } from './vehicle-finish';

const glass = 0x182b3e,
  seal = 0x131b23,
  alloy = 0xbdc7cf;
type Body = 'saloon' | 'hatch' | 'bus';

// Coordinates are fractions of each traffic collider. Only the wheel nodes
// use metres so a tall bus and a compact car both have round tyres.
export function trafficBody(body: Body) {
  const shell = new MeshBatch(),
    glazing = new MeshBatch(),
    plate = new MeshBatch(),
    trim = new MeshBatch();
  if (body === 'bus') {
    shell.box(0xffffff, [1, 0.64, 0.994], [0, 0.13, 0], 0.028);
    shell.box(0xc7d1de, [0.815, 0.2, 0.985], [0, -0.273, 0]);
    for (const [z, l] of [
      [-0.436, 0.118],
      [-0.006, 0.49],
      [0.43, 0.13],
    ] as const)
      shell.box(0xf3f6fc, [0.998, 0.213, l], [0, -0.263, z]);
    trim.box(0x99b6c2, [0.8, 0.045, 0.41], [0, 0.468, 0.035]);
    glazing.box(glass, [0.94, 0.37, 0.998], [0, 0.172, 0]);
    trim.box(0x26303f, [0.83, 0.074, 1.003], [0, 0.393, 0]);
    // Keep the passenger windows separate from the split windscreen.
    trim.box(seal, [0.019, 0.347, 0.004], [0, 0.172, -0.5]);
    trim.box(0x293541, [0.94, 0.018, 1.001], [0, -0.008, 0]);
    for (let j = 0; j < 13; j++)
      trim.box(0xf5ac3f, [0.025, j % 3 === 0 ? 0.021 : 0.014, 1.006], [0.036 * (j - 6), 0.392, 0]);
    for (const side of [-1, 1]) {
      trim.box(seal, [0.383, 0.01, 0.003], [0.228 * side, 0.019, -0.501]);
      trim.box(0x9eaabc, [0.058, 0.036, 0.004], [0.408 * side, 0.411, -0.5]);
      trim.box(0x222a32, [0.029, 0.292, 0.003], [side * 0.346, 0.154, 0.5]);
      trim.box(0x566a79, [0.101, 0.022, 1.001], [side * 0.389, -0.213, 0]);
      trim.box(0x9c2419, [0.097, 0.014, 0.007], [side * 0.389, -0.263, 0.497]);
    }
    trim.box(0x283443, [0.481, 0.105, 0.006], [0, -0.145, -0.497]);
    for (let j = 0; j < 4; j++)
      trim.box(0x889ba8, [0.454, 0.008, 0.004], [0, -0.178 + j * 0.022, -0.5]);
    trim.box(0x234d80, [0.979, 0.043, 1.002], [0, -0.069, 0]);
    for (let i = 0; i < 8; i++)
      glazing.box(glass, [1.002, 0.335, 0.103], [0, 0.17, -0.421 + i * 0.12]);
    for (const [y, col] of [
      [-0.064, 0x2569a2],
      [-0.129, 0xdb5e40],
    ] as const)
      trim.box(col, [1.003, 0.053, 0.99], [0, y, 0]);
    for (let j = 0; j < 5; j++)
      trim.box(0x394557, [0.46, 0.014, 0.005], [0, -0.141 + 0.026 * j, 0.498]);
    for (const s of [-1, 1]) {
      trim.box(seal, [0.083, 0.04, 0.224], [0.466 * s, 0.34, -0.37]);
      trim.box(0xf3ac52, [0.06, 0.015, 0.011], [s * 0.415, 0.417, 0.494]);
    }
    trim.box(seal, [0.956, 0.056, 1.002], [0, -0.315, 0]);
    plate.box(0xeeedef, [0.162, 0.052, 0.007], [0, -0.254, 0.498]);
  } else {
    const hatch = body === 'hatch',
      base = hatch ? 0.446 : 0.33,
      rear = hatch ? 0.326 : 0.164;
    loft(
      shell,
      0xffffff,
      [-0.147, 0.409, -0.483, 0.486, 0.042],
      [-0.118, 0.478, -0.495, 0.494, 0.057],
      [-0.056, 0.49, -0.497, 0.493, 0.05],
      [0.048, 0.49, -0.468, 0.477, 0.061],
      [0.087, 0.46, -0.409, 0.466, 0.051],
      [0.113, 0.429, -0.325, base + 0.012, 0.06],
    );
    // Gently crown the roof and recess the rear glazing.
    loft(
      glazing,
      glass,
      [0.108, 0.435, -0.313, base, 0.047],
      [0.254, 0.403, -0.248, base * 0.64 + rear * 0.36, 0.052],
      [0.422, 0.354, -0.123, rear, 0.045],
    );
    loft(
      shell,
      0xffffff,
      [0.407, 0.361, -0.132, rear + 0.007, 0.045],
      [0.449, 0.349, -0.121, rear + 0.001, 0.048],
      [0.488, 0.287, -0.08, rear - 0.05, 0.059],
    );
    if (hatch) trim.box(seal, [0.678, 0.019, 0.066], [0, 0.429, rear]);
    trim.box(seal, [0.247, 0.036, 0.064], [0, 0.406, rear - 0.004]);
    trim.box(0x871b27, [0.24, 0.021, 0.005], [0, 0.406, rear + 0.027]);
    for (const s of [-1, 1]) {
      const surface = (y: number, z: number, x: number): Point => [s * x, y, z];
      const side = (b: MeshBatch, color: number, a: Point, c: Point, d: Point, e: Point) => {
        if (s > 0) b.quad(color, a, c, d, e);
        else b.quad(color, e, d, c, a);
      };
      // Pressed doors and radiused arches; the dark chassis is inset.
      const outline: Point[] = [surface(-0.336, -0.452, 0.45)];
      for (const axle of [-0.312, 0.3]) {
        for (let i = 0; i <= 8; i++) {
          const a = (Math.PI * i) / 8;
          outline.push(surface(-0.283 + 0.248 * Math.sin(a), axle - 0.095 * Math.cos(a), 0.499));
        }
      }
      outline.push(surface(-0.336, 0.45, 0.45));
      for (let j = 1; j < outline.length; j++) {
        const a = outline[j - 1]!,
          b = outline[j]!;
        side(shell, 0xd0d8e8, a, surface(0.021, a[2], 0.493), surface(0.021, b[2], 0.493), b);
      }
      side(
        trim,
        seal,
        surface(0.094, 0.004, 0.446),
        surface(0.439, 0.017, 0.367),
        surface(0.439, 0.039, 0.367),
        surface(0.094, 0.032, 0.446),
      );
      side(
        shell,
        0xffffff,
        surface(0.104, base - 0.075, 0.443),
        surface(0.429, rear - 0.066, 0.362),
        surface(0.429, rear - 0.022, 0.354),
        surface(0.104, base - 0.013, 0.409),
      );
      trim.box(0x8493a1, [0.012, 0.012, base + 0.211], [s * 0.447, 0.102, (base - 0.324) / 2]);
      trim.box(seal, [0.025, 0.042, 0.395], [s * 0.48, -0.286, -0.006]);
      trim.box(0x566272, [0.013, 0.017, 0.046], [s * 0.493, 0.003, -0.012]);
      trim.box(0x566272, [0.013, 0.017, 0.046], [s * 0.493, 0.003, 0.186]);
      trim.box(seal, [0.083, 0.043, 0.032], [s * 0.462, 0.147, -0.23]);
    }
    trim.box(seal, [0.72, 0.296, 0.959], [0, -0.221, 0]);
    for (const end of [-1, 1]) {
      loft(
        shell,
        0xd6dde9,
        [-0.323, 0.423, end * 0.431 - 0.048, end * 0.431 + 0.048, 0.03],
        [-0.226, 0.478, end * 0.433 - 0.064, end * 0.433 + 0.064, 0.043],
        [-0.104, 0.475, end * 0.433 - 0.058, end * 0.433 + 0.058, 0.043],
      );
      trim.box(seal, [0.861, 0.055, 0.096], [0, -0.323, end * 0.434]);
    }
    trim.box(seal, [0.419, 0.102, 0.009], [0, -0.174, -0.497]);
    trim.box(seal, [0.439, 0.059, 0.011], [0, -0.041, -0.496]);
    trim.box(0x8294a4, [0.453, 0.009, 0.009], [0, -0.008, -0.499]);
    for (let row = 0; row < 3; row++)
      trim.box(0x495260, [0.386, 0.009, 0.006], [0, -0.203 + row * 0.028, -0.5008]);
    for (const side of [-1, 1]) {
      trim.box(0x13181e, [0.117, 0.052, 0.013], [side * 0.329, -0.211, -0.48]);
      trim.box(0x8b9dab, [0.106, 0.009, 0.011], [side * 0.329, -0.23, -0.485]);
    }
    trim.box(0xd4deea, [0.046, 0.015, 0.009], [0, -0.037, -0.4992]);
    trim.box(0x172131, [0.874, 0.116, 0.021], [0, -0.06, 0.489]);
    trim.box(alloy, [0.711, 0.009, 0.014], [0, 0.003, 0.49]);
    trim.box(alloy, [0.053, 0.022, 0.006], [0, -0.048, 0.501]);
    // The rear plate, bumper insert and side reflectors share the trim
    // buffer. Leave the lights above the insert on their existing mounts.
    trim.box(0x171e29, [0.269, 0.108, 0.008], [0, -0.19, 0.496]);
    plate.box(0xf9f2dc, [0.213, 0.082, 0.005], [0, -0.19, 0.5005]);
    trim.box(0x39547f, [0.212, 0.013, 0.003], [0, -0.156, 0.5042]);
    trim.box(0xd6a747, [0.212, 0.009, 0.003], [0, -0.226, 0.5042]);
    for (const side of [-1, 1]) {
      trim.box(0x971928, [0.091, 0.015, 0.006], [side * 0.359, -0.278, 0.491]);
      trim.box(0x17202a, [0.013, 0.044, 0.008], [side * 0.327, -0.314, 0.483]);
      trim.box(0x8e9da7, [0.094, 0.008, 0.007], [side * 0.331, -0.252, 0.496]);
    }
    trim.box(0x131b23, [0.37, 0.046, 0.009], [0, -0.319, 0.482]);
    trim.box(0x788997, [0.285, 0.011, 0.01], [0, -0.336, 0.487]);
    trim.box(0x212a34, [0.069, 0.022, 0.01], [0, -0.05, 0.498]);
    if (hatch) {
      // Lower pivot and parked blade follow the slope of the rear glass.
      trim.box(seal, [0.041, 0.029, 0.024], [0, 0.127, 0.443]);
      trim.box(0x0c1017, [0.277, 0.013, 0.01], [0.117, 0.136, 0.441]);
      trim.box(0x111823, [0.193, 0.009, 0.009], [0.2, 0.15, 0.435]);
    }
  }
  return {
    shell: shell.build(),
    glazing: glazing.build(),
    details: trim.build(),
    plate: plate.build(),
  };
}

export function runningLights() {
  const b = new MeshBatch();
  for (const side of [-1, 1]) {
    // Seat each indicator below its lamp cluster. The amber face
    // stays inside the bumper even on the shortest hatchback.
    for (const end of [-1, 1]) {
      b.box(0x1c2229, [0.157, 0.084, 0.014], [side * 0.338, -0.149, end * 0.494]);
      b.box(0x4a3a2d, [0.128, 0.036, 0.004], [side * 0.338, -0.149, end * 0.5]);
    }
    raisedLens(b, 0x760f21, [side * 0.32, -0.059, 0.501], 0.214, 0.087, 0.024);
    // Keep the face of the running lights behind the independently
    // instanced brake face (z = 0.506).
    b.box(0xb41823, [0.177, 0.029, 0.004], [side * 0.318, -0.035, 0.502]);
    b.box(0x921321, [0.034, 0.063, 0.004], [side * 0.393, -0.055, 0.5025]);
    b.box(0x8c9aa6, [0.072, 0.015, 0.004], [side * 0.264, -0.076, 0.502]);
    raisedLens(b, 0x485862, [side * 0.324, -0.039, -0.5005], 0.201, 0.055, -0.015);
    b.box(0xfff6dd, [0.189, 0.013, 0.005], [side * 0.324, -0.022, -0.5004]);
    b.box(0xc7dcf1, [0.016, 0.031, 0.005], [side * 0.41, -0.043, -0.5004]);
    for (const x of [0.27, 0.354]) {
      b.add(
        new THREE.CircleGeometry(1, 10)
          .scale(0.03, 0.016, 1)
          .rotateY(Math.PI)
          .translate(side * x, -0.045, -0.5028),
        0xfff5d7,
      );
    }
  }
  return b.build();
}

export function trafficWheel() {
  const b = new MeshBatch();
  const ring = (outer: number, inner: number, x: number, col: number) =>
    b.add(new THREE.RingGeometry(inner, outer, 16).rotateY(Math.PI / 2).translate(x, 0, 0), col);
  b.add(new THREE.CylinderGeometry(1, 1, 0.62, 16, 1, true).rotateZ(Math.PI / 2), 0x10141b);
  ring(1, 0.658, 0.31, seal);
  ring(0.658, 0.571, 0.31, alloy);
  ring(0.215, 0.099, 0.333, 0x9cacbd);
  b.add(new THREE.CircleGeometry(0.571, 16).rotateY(Math.PI / 2).translate(0.31, 0, 0), 0x262932);
  b.add(new THREE.CircleGeometry(0.099, 12).rotateY(Math.PI / 2).translate(0.333, 0, 0), 0x374553);
  for (let i = 0; i < 6; i++) {
    const p = (r: number, z: number): Point => [
      0.327,
      r * Math.cos((i * Math.PI) / 3) - z * Math.sin((i * Math.PI) / 3),
      r * Math.sin((i * Math.PI) / 3) + z * Math.cos((i * Math.PI) / 3),
    ];
    b.quad(0x8f9ca9, p(0.13, -0.064), p(0.612, -0.09), p(0.612, -0.043), p(0.13, 0.008));
    b.quad(alloy, p(0.13, 0.008), p(0.612, -0.043), p(0.612, 0.064), p(0.13, 0.056));
  }
  return b.build();
}

// Normalised coordinates share the running-light transform, including
// body roll. One indicator covers both the forward and rearward lenses.
export function trafficSignal(turn: boolean) {
  const b = new MeshBatch();
  if (turn) {
    for (const end of [-1, 1]) {
      // The outer return remains visible at the standard following
      // driver's sight line, 44% of the full width off centre.
      b.box(0xffffff, [0.028, 0.075, 0.011], [0.096, 0.021, end * 0.4945]);
      b.box(0xffdaaa, [0.023, 0.028, 0.01], [0.076, -0.003, end * 0.496]);
      raisedLens(b, 0xffd4ab, [0, 0, end * 0.505], 0.14, 0.064, end * 0.014);
      b.box(0xffffff, [0.116, 0.016, 0.003], [0, 0.01, end * 0.5055]);
      for (let i = -2; i <= 2; i++)
        b.box(0xfff8c3, [0.014, 0.017, 0.003], [0.022 * i, -0.012, end * 0.5055]);
    }
  } else {
    raisedLens(b, 0xff5140, [0, 0, 0.506], 0.173, 0.038, 0.012);
    raisedLens(b, 0xff2114, [0, -0.044, 0.506], 0.126, 0.019, 0.012);
  }
  return b.build();
}
