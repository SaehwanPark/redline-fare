import * as THREE from 'three';
import type { VehiclePreset } from '../shared/presets';
import { MeshBatch, type Point } from './mesh-batch';
import { panels, loft, aerofoil, strut, type Body } from './race-panels';
import { archSegments, rolledLip, trackBodyY, wheelOpening } from './vehicle-arches';

const white = 0xffffff,
  ink = 0x050912,
  carbon = 0x161e2a,
  metal = 0x636e79,
  border = 0xe2e8eb;

// Draw a continuous shoulder from the nose to the rear deck. On each
// axle the inside of the skin follows the full travel of the tyre.
function shoulder(p: VehiclePreset, body: Body, side: number) {
  const { paint, trim } = body,
    w = p.halfWidthM;
  const well = wheelOpening(p),
    r = well.radius,
    cy = well.y + trackBodyY;
  type Section = { z: number; low: number };
  const rows: Section[] = [];
  const add = (z: number, low = -0.413) => rows.push({ z, low });
  let start = -2.262;
  for (const z of [-p.frontAxleZM, p.rearAxleZM]) {
    const n = z < 0 ? 12 : 26;
    for (let j = 0; j <= n; j++) add(start + ((z - r - start) * j) / n);
    for (let j = 0; j <= archSegments; j++) {
      const a = (j * Math.PI) / archSegments;
      add(z - r * Math.cos(a), cy + r * Math.sin(a));
    }
    start = z + r;
  }
  for (let j = 0; j <= 12; j++) add(start + ((2.268 - start) * j) / 12);
  const cross = ({ z, low }: Section): Point[] => {
    const front = Math.min(0, z + 1.36),
      back = Math.max(0, z - 1.46);
    const flare = Math.exp(-(((z - 1.41) / 0.57) ** 2));
    const nose = Math.exp(-(((z + 1.31) / 0.48) ** 2));
    const outside =
      w - 0.036 + 0.035 * Math.max(flare, nose) - 0.098 * front ** 2 - 0.047 * back ** 2;
    const high = 0.196 + 0.138 * flare + 0.128 * nose - 0.335 * front ** 2 - 0.19 * back ** 2;
    const point = (x: number, y: number): Point => [side * x, y, z];
    return [
      point(0.43, low),
      point(0.43, high - 0.118),
      point(0.603, high - 0.065),
      point(0.69, high - 0.021),
      point(0.75, high - 0.005),
      point(0.829, high),
      point(outside - 0.086, high - 0.004),
      point(outside - 0.03, high - 0.031),
      point(outside, Math.max(low + 0.017, high - 0.076)),
      point(outside - 0.012, low),
    ];
  };
  const face = (m: MeshBatch, c: number, a: Point, b: Point, d: Point, e: Point) =>
    side > 0 ? m.quad(c, a, b, d, e) : m.quad(c, e, d, b, a);
  let prev = cross(rows[0]!);
  for (const row of rows.slice(1)) {
    const next = cross(row);
    for (let k = 0; k < 9; k++) face(paint, white, prev[k]!, next[k]!, next[k + 1]!, prev[k + 1]!);
    face(trim, ink, prev[9]!, next[9]!, next[0]!, prev[0]!);
    prev = next;
  }
  for (const z of [-p.frontAxleZM, p.rearAxleZM]) {
    const arc = (j: number, width: number, dr: number): Point => {
      const a = (j * Math.PI) / archSegments;
      return [side * width, cy + (r + dr) * Math.sin(a), z - (r + dr) * Math.cos(a)];
    };
    for (let j = 0; j < archSegments; j++) {
      face(
        trim,
        carbon,
        arc(j, w, -rolledLip),
        arc(j, w - 0.016, 0.013),
        arc(j + 1, w - 0.016, 0.013),
        arc(j + 1, w, -rolledLip),
      );
      face(
        trim,
        ink,
        arc(j, 0.586, -rolledLip),
        arc(j, w, -rolledLip),
        arc(j + 1, w, -rolledLip),
        arc(j + 1, 0.586, -rolledLip),
      );
      const a = arc(j, 0.586, 0.002),
        b = arc(j + 1, 0.586, 0.002);
      face(trim, ink, a, b, [b[0], -0.415, b[2]], [a[0], -0.415, a[2]]);
    }
    for (const d of [-r, r])
      trim.box(carbon, [0.068, 0.235, 0.026], [side * (w - 0.039), -0.299, z + d], 0.011);
  }
}

export function hybridBody(p: VehiclePreset) {
  const body = panels(),
    { paint, trim, glass, heads, brakes, hazards, reverse } = body;
  loft(paint, white, [
    [-2.364, 0.364, -0.263, -0.155],
    [-2.223, 0.59, -0.307, -0.074],
    [-1.62, 0.535, -0.38, 0.064],
    [-1.05, 0.529, -0.396, 0.137],
    [-0.896, 0.547, -0.405, 0.156],
    [-0.62, 0.783, -0.41, 0.186],
    [0.36, 0.803, -0.405, 0.172],
    [0.93, 0.575, -0.392, 0.24],
    [1.49, 0.531, -0.301, 0.26],
    [1.883, 0.56, -0.32, 0.191],
    [2.05, 0.668, -0.282, 0.169],
    [2.292, 0.638, -0.236, 0.129],
  ]);
  loft(
    glass,
    white,
    [
      [-1.071, 0.271, 0.01, 0.133],
      [-0.914, 0.576, 0.032, 0.232],
      [-0.436, 0.68, 0.025, 0.459],
      [-0.038, 0.697, 0.066, 0.562],
      [0.357, 0.675, 0.076, 0.572],
      [0.782, 0.577, 0.069, 0.502],
      [1.295, 0.329, 0.086, 0.311],
    ],
    0.82,
  );
  loft(paint, white, [
    [-0.19, 0.369, 0.409, 0.526],
    [-0.062, 0.458, 0.454, 0.571],
    [0.322, 0.527, 0.384, 0.584],
    [0.602, 0.543, 0.301, 0.561],
    [0.97, 0.64, 0.163, 0.444],
    [1.524, 0.521, 0.149, 0.319],
    [1.957, 0.379, 0.1, 0.22],
  ]);
  // Roof intake and fine central stabiliser, kept below the unfolded wing's wake.
  loft(trim, carbon, [
    [0.025, 0.14, 0.552, 0.653],
    [0.206, 0.148, 0.537, 0.664],
    [0.525, 0.105, 0.443, 0.612],
    [1.02, 0.065, 0.353, 0.477],
    [1.463, 0.028, 0.246, 0.332],
  ]);
  trim.box(ink, [0.238, 0.072, 0.016], [0, 0.609, 0.018], 0.008);
  trim.box(metal, [0.019, 0.071, 0.019], [0, 0.609, 0.012]);
  const wing = aerofoil(0.859, [0, 0.363, 2.278], 0.182);
  trim.add(
    new THREE.BoxGeometry(1.71, 0.03, 0.184).rotateX(-0.085).translate(0, 0.316, 2.091),
    carbon,
  );
  trim.box(ink, [1.05, 0.337, 3.79], [0, -0.247, -0.037], 0.112);
  trim.box(carbon, [1.838, 0.044, 0.423], [0, -0.441, -2.166], 0.021);
  trim.box(ink, [1.756, 0.3, 0.243], [0, -0.255, -2.164], 0.072);
  trim.box(ink, [1.797, 0.344, 0.14], [0, -0.058, 2.242], 0.065);
  trim.box(carbon, [1.814, 0.085, 0.46], [0, -0.361, 2.104], 0.038);
  for (let i = -4; i <= 4; i++) {
    trim.add(
      new THREE.BoxGeometry(0.022, 0.174, 0.61).rotateX(-0.127).translate(0.207 * i, -0.343, 2.06),
      carbon,
    );
    trim.box(metal, [0.01, 0.138, 0.019], [i * 0.098, -0.325, -2.284]);
  }
  // Paired blades share each hinge axis. Five draw calls for ten louvres.
  const vents = Array.from({ length: 5 }, (_, j) => {
    const panel = new MeshBatch();
    for (const s of [-1, 1]) {
      panel.box(carbon, [0.221, 0.018, 0.074], [s * 0.803, 0, 0], 0.008);
      panel.box(metal, [0.215, 0.006, 0.009], [s * 0.803, 0.009, 0.031]);
    }
    const pivot: Point = [0, 0.348, -1.46 + 0.074 * j];
    return { panel, pivot };
  });
  for (const side of [-1, 1]) {
    shoulder(p, body, side);
    const x = side * 0.012;
    const a: Point = [x, 0.602, 0.589],
      b: Point = [x, 0.376, 1.954],
      c: Point = [x, 0.162, 1.98],
      d: Point = [x, 0.353, 0.6];
    if (side > 0) trim.quad(carbon, a, b, c, d);
    else trim.quad(carbon, d, c, b, a);
    strut(trim, metal, a, b, 0.022, 0.011);
    trim.box(ink, [0.252, 0.043, 0.408], [side * 0.803, 0.313, -1.311], 0.02);
    const lamp = side * 0.702;
    trim.add(
      new THREE.BoxGeometry(0.421, 0.119, 0.122)
        .rotateY(-0.16 * side)
        .translate(lamp, -0.113, -2.242),
      carbon,
    );
    for (let j = 0; j < 3; j++)
      heads.add(
        new THREE.BoxGeometry(0.098, 0.03, 0.03)
          .rotateY(-0.16 * side)
          .translate(lamp + (j - 1) * side * 0.114, -0.097 - 0.013 * j, -2.302 + 0.02 * (j - 1)),
        white,
      );
    hazards.box(white, [0.039, 0.023, 0.025], [side * 0.892, -0.15, -2.287]);
    for (let j = 0; j < 3; j++)
      trim.box(metal, [0.349, 0.014, 0.061], [lamp, -0.36 + 0.047 * j, -2.29]);
    paint.add(
      new THREE.BoxGeometry(0.045, 0.237, 0.096)
        .rotateZ(side * 0.19)
        .translate(side * 0.455, -0.307, -2.286),
      white,
    );
    trim.box(ink, [0.224, 0.046, 0.346], [side * 0.357, 0.073, -1.41], 0.019);
    for (let j = 0; j < 4; j++)
      trim.add(
        new THREE.BoxGeometry(0.19, 0.018, 0.055)
          .rotateX(-0.164)
          .translate(side * 0.357, 0.09 + j * 0.011, -1.54 + j * 0.076),
        metal,
      );
    strut(paint, white, [side * 0.609, 0.174, -0.833], [side * 0.411, 0.502, -0.021], 0.051, 0.064);
    strut(trim, carbon, [side * 0.592, 0.135, -0.604], [side * 0.911, 0.372, -0.533], 0.026, 0.044);
    trim.box(carbon, [0.214, 0.094, 0.131], [side * 0.978, 0.381, -0.536], 0.044);
    glass.box(white, [0.173, 0.064, 0.013], [side * 0.976, 0.381, -0.469], 0.006);
    trim.box(carbon, [0.305, 0.079, 1.78], [side * 0.834, -0.416, 0.028], 0.039);
    trim.box(border, [0.012, 0.016, 1.457], [side * 0.988, -0.416, -0.021]);
    const lip = (z: number, y: number, width = 0.979): Point => [side * width, y, z];
    const contour = (tone: number, a: Point, b: Point, c: Point, d: Point) => {
      if (side > 0) trim.quad(tone, a, b, c, d);
      else trim.quad(tone, d, c, b, a);
    };
    contour(
      ink,
      lip(-0.287, -0.315),
      lip(0.483, 0.014),
      lip(0.729, 0.016, 0.997),
      lip(0.54, -0.312, 0.995),
    );
    contour(
      carbon,
      lip(-0.692, -0.353),
      lip(-0.261, -0.312),
      lip(0.546, -0.166, 0.998),
      lip(0.525, -0.312, 0.999),
    );
    contour(
      metal,
      lip(-0.463, -0.336, 0.986),
      lip(-0.223, -0.28, 0.987),
      lip(0.602, -0.125, 1.0),
      lip(0.554, -0.165, 1.0),
    );
    for (let j = 0; j < 3; j++)
      strut(
        trim,
        metal,
        lip(0.456 + j * 0.059, -0.126, 0.994),
        lip(0.533 + j * 0.059, -0.017, 0.994),
        0.014,
        0.016,
      );
    strut(trim, carbon, lip(-0.716, -0.332, 0.964), lip(-0.673, 0.134, 0.971), 0.013, 0.009);
    strut(trim, carbon, lip(-0.673, 0.134, 0.971), lip(0.251, 0.125, 0.971), 0.013, 0.008);
    strut(trim, carbon, lip(0.251, 0.125, 0.971), lip(0.368, -0.031), 0.013, 0.009);
    trim.box(ink, [0.027, 0.02, 0.154], [side * 0.958, 0.048, 0.189], 0.009);
    for (let j = 0; j < 7; j++) {
      trim.add(
        new THREE.BoxGeometry(0.314, 0.026, 0.076)
          .rotateX(0.22)
          .translate(side * 0.286, 0.376 - j * 0.019, 1.168 + j * 0.085),
        carbon,
      );
    }
    strut(trim, carbon, [side * 0.44, 0.102, 1.96], [side * 0.44, 0.306, 2.125], 0.036, 0.081);
    trim.box(carbon, [0.027, 0.127, 0.328], [side * 0.868, 0.337, 2.186], 0.013);
    trim.box(ink, [0.666, 0.17, 0.105], [side * 0.582, 0.055, 2.278], 0.051);
    for (let j = 0; j < 3; j++) {
      const led = side * (0.403 + j * 0.184);
      brakes.box(white, [0.152, 0.034, 0.033], [led, 0.091, 2.329], 0.014);
      brakes.box(white, [0.046, 0.044, 0.033], [led + side * 0.056, 0.062, 2.33], 0.014);
    }
    hazards.box(white, [0.137, 0.017, 0.018], [side * 0.785, -0.003, 2.334]);
    reverse.box(white, [0.084, 0.024, 0.023], [side * 0.356, -0.024, 2.334]);
    for (let i = 0; i < 5; i++)
      trim.box(metal, [0.389, 0.011, 0.034], [side * 0.625, -0.226 + 0.038 * i, 2.314]);
  }
  for (const k of [-1, 0, 1]) {
    const r = k === 0 ? 0.103 : 0.053;
    trim.add(
      new THREE.CylinderGeometry(r, r, 0.188, 28)
        .rotateX(Math.PI / 2)
        .translate(k * 0.165, -0.142, 2.276),
      metal,
    );
    trim.add(new THREE.CircleGeometry(r - 0.011, 28).translate(k * 0.165, -0.142, 2.373), ink);
  }
  return { ...body, wing, vents };
}
