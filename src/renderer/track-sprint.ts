import * as THREE from 'three';
import type { VehiclePreset } from '../shared/presets';
import { MeshBatch, type Point } from './mesh-batch';
import { loft, panels, strut } from './race-panels';
import { pod } from './track-prototype';

const white = 0xffffff,
  ceramic = 0xeaf0ed,
  ink = 0x060c14,
  carbon = 0x19232e,
  alloy = 0x748997,
  amber = 0xffbd56;

// Slim cockpit inside the wheel pods. The tunnels lead from the open
// front splitter around the footbox to the side radiators.
export function sprintBody(p: VehiclePreset) {
  const body = panels();
  const { paint, trim, glass, heads, brakes, hazards, reverse } = body;
  const l = p.halfLengthM;
  loft(
    paint,
    white,
    [
      [-l + 0.045, 0.176, -0.388, -0.249],
      [-2.272, 0.253, -0.383, -0.152],
      [-1.731, 0.319, -0.338, -0.052],
      [-1.17, 0.378, -0.361, 0.054],
      [-0.621, 0.474, -0.427, 0.086],
      [0.041, 0.568, -0.459, 0.098],
      [0.851, 0.467, -0.382, 0.09],
      [1.58, 0.448, -0.306, 0.048],
      [2.232, 0.472, -0.162, -0.013],
      [2.437, 0.523, -0.13, -0.043],
    ],
    0.61,
  );
  loft(
    glass,
    white,
    [
      [-1.154, 0.186, -0.017, 0.062],
      [-0.91, 0.294, -0.033, 0.185],
      [-0.532, 0.351, -0.045, 0.354],
      [-0.156, 0.378, -0.035, 0.447],
      [0.142, 0.389, 0.01, 0.448],
      [0.341, 0.368, -0.039, 0.379],
      [0.644, 0.304, -0.042, 0.199],
    ],
    0.86,
  );
  loft(
    paint,
    white,
    [
      [-0.252, 0.214, 0.326, 0.436],
      [-0.041, 0.287, 0.344, 0.477],
      [0.235, 0.32, 0.27, 0.449],
      [0.488, 0.419, -0.073, 0.383],
      [0.754, 0.46, -0.072, 0.263],
      [1.393, 0.396, -0.014, 0.161],
      [2.353, 0.112, -0.086, 0.006],
    ],
    0.72,
  );
  // Raised intake and stabiliser. The aft edge continues above the
  // long engine cover but stays clear of the rotating wing.
  loft(
    trim,
    carbon,
    [
      [-0.188, 0.125, 0.419, 0.502],
      [0.01, 0.12, 0.433, 0.511],
      [0.464, 0.166, 0.264, 0.441],
      [0.95, 0.162, 0.142, 0.278],
      [1.975, 0.024, 0.01, 0.072],
    ],
    0.75,
  );
  trim.box(ink, [0.197, 0.042, 0.018], [0, 0.474, -0.196], 0.009);
  trim.box(alloy, [0.01, 0.041, 0.023], [0, 0.474, -0.2]);
  const fin = new THREE.Shape();
  fin.moveTo(0.1, 0.361);
  fin.lineTo(0.16, 0.498);
  fin.lineTo(1.944, 0.445);
  fin.lineTo(2.05, 0.37);
  fin.lineTo(2.037, -0.031);
  fin.lineTo(0.828, 0.075);
  fin.closePath();
  trim.add(
    new THREE.ExtrudeGeometry(fin, { depth: 0.026, bevelEnabled: false })
      .translate(0, 0, -0.013)
      .rotateY(-Math.PI / 2),
    carbon,
  );
  strut(trim, ceramic, [0, 0.5, 0.16], [0, 0.446, 1.944], 0.032, 0.011);
  trim.box(carbon, [1.036, 0.042, 3.24], [0, -0.45, -0.304], 0.02);
  trim.box(ink, [1.898, 0.039, 0.427], [0, -0.476, -l + 0.2135], 0.018);
  trim.box(amber, [0.493, 0.014, 0.037], [0, -0.451, -l + 0.025]);
  // Each actuator owns a local mesh with its origin on the hinge.
  const flap = new MeshBatch();
  for (const side of [-1, 1]) {
    flap.box(carbon, [0.396, 0.022, 0.302], [side * 0.383, 0, 0.151], 0.01);
    flap.box(alloy, [0.388, 0.008, 0.018], [side * 0.383, 0.009, 0.291]);
  }
  const vents = [{ panel: flap, pivot: [0, -0.397, -2.112] as Point }];
  const wing = { panel: new MeshBatch(), pivot: [0, 0.357, l - 0.208] as Point };
  wing.panel.box(carbon, [1.828, 0.037, 0.211], [0, 0, 0.097], 0.017);
  wing.panel.box(ceramic, [1.824, 0.012, 0.024], [0, 0.018, 0.19]);
  trim.add(
    new THREE.BoxGeometry(1.826, 0.036, 0.298).rotateX(-0.12).translate(0, 0.307, 2.198),
    ink,
  );
  for (const side of [-1, 1]) {
    pod(body, p, side, true);
    pod(body, p, side, false);
    const f = side * 0.713;
    // Recessed banks of lights on the two outer noses, leaving the centre open.
    trim.box(ink, [0.316, 0.231, 0.078], [f, -0.22, -2.385], 0.038);
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const x = f + side * (i - 0.5) * 0.117;
        const y = -0.206 + j * 0.075;
        trim.box(alloy, [0.098, 0.054, 0.019], [x, y, -2.426], 0.009);
        heads.box(white, [0.076, 0.036, 0.017], [x, y, -2.435], 0.008);
      }
    heads.box(white, [0.257, 0.013, 0.016], [f, -0.281, -2.426]);
    hazards.box(white, [0.055, 0.021, 0.011], [f + side * 0.102, -0.307, -2.426]);
    trim.box(ink, [0.326, 0.118, 0.032], [f, -0.401, -2.399]);
    for (let i = 0; i < 3; i++)
      trim.box(alloy, [0.277, 0.011, 0.034], [f, -0.43 + i * 0.034, -2.403]);
    strut(
      trim,
      carbon,
      [side * 0.89, -0.454, -2.507],
      [side * 0.925, -0.247, -2.127],
      0.026,
      0.103,
    );
    strut(
      trim,
      ceramic,
      [side * 0.309, -0.108, -1.338],
      [side * 0.557, -0.042, -1.324],
      0.048,
      0.095,
    );
    // Deep cooling cuts, with the floor and side sill running under them.
    trim.box(carbon, [0.611, 0.038, 1.848], [side * 0.642, -0.467, 0.036], 0.017);
    paint.box(white, [0.46, 0.34, 1.349], [side * 0.653, -0.232, 0.04], 0.121);
    trim.box(ink, [0.069, 0.194, 0.821], [side * 0.852, -0.239, 0.057], 0.032);
    for (let i = 0; i < 9; i++) {
      trim.add(
        new THREE.BoxGeometry(0.039, 0.157, 0.013)
          .rotateX(0.38)
          .translate(side * 0.88, -0.242, -0.241 + i * 0.07),
        alloy,
      );
    }
    strut(trim, ceramic, [side * 0.88, -0.412, -0.862], [side * 0.88, -0.322, 0.64], 0.047, 0.041);
    strut(trim, carbon, [side * 0.418, 0.024, -0.352], [side * 0.586, 0.241, -0.527], 0.032, 0.043);
    trim.box(amber, [0.171, 0.068, 0.125], [side * 0.599, 0.244, -0.531], 0.033);
    glass.box(white, [0.14, 0.044, 0.013], [side * 0.6, 0.245, -0.466], 0.006);
    strut(trim, carbon, [side * 0.235, 0.417, 0.1], [side * 0.379, 0.061, 0.336], 0.032, 0.044);
    // A dark shelf closes the hot-air duct between the pod and rear deck.
    trim.box(ink, [0.151, 0.09, 1.632], [side * 0.474, -0.044, 1.51], 0.024);
    for (let j = 0; j < 6; j++)
      trim.add(
        new THREE.BoxGeometry(0.122, 0.014, 0.044)
          .rotateX(0.21)
          .translate(side * 0.456, 0.002, 1.49 + j * 0.073),
        alloy,
      );
    strut(trim, amber, [side * 0.016, 0.334, 1.635], [side * 0.016, 0.212, 2.016], 0.01, 0.044);
    strut(trim, ceramic, [side * 0.016, 0.412, 1.517], [side * 0.016, 0.255, 2.016], 0.01, 0.027);
    // Rear uprights and end plates flank the full-width carbon wing.
    const post = side * 0.346;
    strut(trim, ink, [post, -0.117, 1.977], [post, 0.315, 2.207], 0.042, 0.088);
    strut(trim, ink, [post, -0.098, 2.393], [post, 0.305, 2.239], 0.032, 0.066);
    trim.box(ink, [0.029, 0.283, 0.505], [side * 0.932, 0.324, 2.274], 0.013);
    trim.box(amber, [0.034, 0.018, 0.389], [side * 0.932, 0.45, 2.266]);
    trim.box(ink, [0.359, 0.222, 0.041], [side * 0.735, -0.278, 2.49], 0.02);
    brakes.box(white, [0.323, 0.025, 0.026], [side * 0.735, -0.187, 2.515], 0.012);
    brakes.box(white, [0.024, 0.138, 0.021], [side * 0.884, -0.25, 2.516], 0.01);
    hazards.box(white, [0.088, 0.015, 0.02], [side * 0.793, -0.232, 2.516]);
    reverse.box(white, [0.085, 0.014, 0.022], [side * 0.644, -0.232, 2.516]);
    trim.add(
      new THREE.CylinderGeometry(0.048, 0.056, 0.201, 16)
        .rotateX(Math.PI / 2)
        .translate(side * 0.382, -0.074, 2.39),
      alloy,
    );
    trim.add(
      new THREE.CylinderGeometry(0.04, 0.04, 0.024, 16)
        .rotateX(Math.PI / 2)
        .translate(side * 0.382, -0.074, 2.488),
      ink,
    );
  }
  trim.add(
    new THREE.BoxGeometry(1.214, 0.031, 0.814).rotateX(-0.31).translate(0, -0.291, 2.074),
    carbon,
  );
  for (let i = -4; i <= 4; i++) {
    trim.add(
      new THREE.BoxGeometry(0.018, 0.251, 0.708)
        .rotateX(-0.195)
        .translate(i * 0.161, -0.306, 2.147),
      carbon,
    );
  }
  trim.box(ink, [1.094, 0.149, 0.166], [0, -0.181, 2.372], 0.053);
  brakes.box(white, [0.154, 0.024, 0.036], [0, -0.13, 2.456]);
  return { ...body, wing, vents };
}
