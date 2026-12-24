import { raisedLens } from './vehicle-finish';
import { wheelOpening } from './vehicle-arches';
import * as THREE from 'three';
import type { VehicleId, VehiclePreset } from '../shared/presets';
import type { MeshBatch } from './mesh-batch';

// Circuit trim shares the existing paint, glass and signal batches. Each
// lamp remains wired to the same brake/reverse signal as the road car.
const graphite = 0x171e28;
const silver = 0xbac7d7;
const lens = 0xffffff;

export const rims: Record<VehicleId, readonly [number, number, number]> = {
  ff_compact: [10, 0.031, 0xd6e0ec],
  ff_exec: [14, 0.035, 0x929eac],
  fr_coupe: [5, 0.061, 0x8b96a5],
  fr_grand: [7, 0.043, 0x414b60],
  awd_hatch: [6, 0.054, 0x374452],
  awd_rally: [12, 0.028, 0xe0a044],
  rr_targa: [9, 0.034, 0x8b9bac],
  rr_classic: [5, 0.076, 0x1e2633],
};

export function circuitTrim(
  p: VehiclePreset,
  paint: MeshBatch,
  trim: MeshBatch,
  roof: number,
  lip: number,
) {
  const w = p.halfWidthM,
    l = p.halfLengthM;
  for (const side of [-1, 1]) {
    // Dark liners close the gap behind the arch without changing tyre travel.
    for (const z of [-p.frontAxleZM, p.rearAxleZM]) {
      const { radius, y } = wheelOpening(p);
      trim.add(
        new THREE.CylinderGeometry(radius, radius, 0.022, 14, 1, false, 0, Math.PI)
          .rotateZ(Math.PI / 2)
          .translate(side * (p.halfTrackM - 0.214), y, z),
        0x090e15,
      );
      if (p.id === 'awd_hatch' || p.id === 'awd_rally') {
        trim.box(
          p.id === 'awd_rally' ? 0x962435 : graphite,
          [0.208, 0.128, 0.032],
          [side * (w - 0.102), -0.743, z + radius - 0.008],
        );
      }
    }
    if (p.id === 'ff_exec') {
      trim.box(silver, [0.028, 0.021, l * 1.77], [side * (w - 0.006), -0.271, 0]);
    }
    if (p.id === 'fr_coupe' || p.id === 'fr_grand') {
      for (let i = 0; i < 3; i++)
        trim.box(
          graphite,
          [0.018, 0.025, 0.19 - i * 0.029],
          [side * w, -0.162 - i * 0.041, -p.frontAxleZM + 0.32],
        );
    }
    if (!p.mountain && p.id === 'awd_rally') {
      paint.box(lens, [0.065, 0.22, 0.265], [side * w * 0.93, 0.055, l - 0.15], 0.022);
      trim.box(graphite, [0.014, 0.064, 0.18], [side * (w * 0.93 + 0.032), 0.082, l - 0.16]);
    }
    if (p.id === 'awd_hatch') {
      trim.box(graphite, [0.064, 0.06, 0.19], [side * w * 0.65, roof - 0.013, lip - 0.083]);
    }
  }
  if (p.id === 'awd_hatch') {
    trim.box(graphite, [w * 1.57, 0.046, 0.18], [0, roof + 0.006, lip - 0.037], 0.018);
  }
  if (!p.mountain && (p.id === 'fr_grand' || p.id === 'fr_coupe' || p.id === 'rr_classic')) {
    const classic = p.id === 'rr_classic';
    const width = w * (classic ? 1.76 : 1.83);
    const height = classic ? 0.052 : 0.014;
    const depth = classic ? 0.185 : 0.11;
    paint.box(
      lens,
      [width - 0.06, height + 0.06, depth],
      [0, height * 0.5 - 0.034, l - 0.112],
      0.025,
    );
    trim.box(graphite, [width, 0.044, depth + 0.035], [0, height + 0.004, l - 0.108], 0.018);
  }
}

export function tailLamps(
  p: VehiclePreset,
  side: number,
  trim: MeshBatch,
  brakes: MeshBatch,
  reverse: MeshBatch,
) {
  const w = p.halfWidthM,
    z = p.halfLengthM + 0.019;
  const x = side * w;
  if (p.mountain?.id === 'nsx') {
    if (side > 0) raisedLens(trim, 0x7f1321, [0, -0.214, z + 0.014], w * 1.61, 0.147, 0.034);
    raisedLens(brakes, lens, [x * 0.551, -0.189, z + 0.036], w * 0.49, 0.067, 0.023);
    raisedLens(reverse, lens, [x * 0.399, -0.25, z + 0.036], w * 0.177, 0.036, 0.023);
    return;
  }
  if (p.mountain?.id === 'ae86') {
    raisedLens(trim, 0x721726, [x * 0.563, -0.201, z + 0.016], w * 0.49, 0.146, 0.035);
    raisedLens(brakes, lens, [x * 0.594, -0.17, z + 0.035], w * 0.407, 0.052, 0.021);
    raisedLens(reverse, lens, [x * 0.436, -0.239, z + 0.035], w * 0.146, 0.044, 0.021);
    raisedLens(brakes, lens, [x * 0.671, -0.239, z + 0.035], w * 0.247, 0.044, 0.021);
    return;
  }
  if (p.mountain?.id === 'evo6') {
    // Wide two-tier lenses follow the trunk seam toward each corner.
    raisedLens(trim, 0x851627, [x * 0.568, -0.209, z + 0.013], w * 0.462, 0.168, 0.035);
    raisedLens(brakes, lens, [x * 0.568, -0.166, z + 0.027], w * 0.436, 0.06, 0.025);
    raisedLens(brakes, lens, [x * 0.667, -0.244, z + 0.027], w * 0.236, 0.065, 0.025);
    raisedLens(reverse, lens, [x * 0.439, -0.244, z + 0.027], w * 0.153, 0.057, 0.025);
    return;
  }
  if (p.id === 'fr_coupe') {
    for (const f of [0.48, 0.68]) {
      trim.add(
        new THREE.CylinderGeometry(0.089, 0.089, 0.03, 20)
          .rotateX(Math.PI / 2)
          .translate(x * f, -0.21, z),
        0x5b0b17,
      );
      brakes.add(
        new THREE.TorusGeometry(0.058, 0.019, 4, 20)
          .scale(1, 1, 0.45)
          .translate(x * f, -0.21, z + 0.019),
        lens,
      );
      if (f === 0.48)
        reverse.add(
          new THREE.CylinderGeometry(0.031, 0.031, 0.026, 14)
            .rotateX(Math.PI / 2)
            .translate(x * f, -0.21, z + 0.014),
          lens,
        );
    }
    return;
  }
  if (p.id === 'fr_grand' || p.id === 'awd_rally') {
    const sport = p.id === 'fr_grand';
    for (let i = 0; i < 3; i++) {
      const h = sport ? 0.14 : 0.085 + 0.023 * i;
      const cx = x * (0.485 + 0.124 * i),
        cy = -0.14 - h / 2;
      raisedLens(trim, 0x721226, [cx, cy, z + 0.015], w * 0.102, h + 0.016, 0.035);
      raisedLens(brakes, lens, [cx, cy, z + 0.028], w * 0.074, h, 0.016);
    }
    raisedLens(reverse, lens, [x * 0.358, -0.245, z + 0.023], w * 0.09, 0.043, 0.046);
    return;
  }
  const hatch = p.id === 'awd_hatch';
  const wide = p.id === 'rr_classic' || p.id === 'rr_targa';
  const metallic = p.id === 'ff_exec';
  const height = metallic ? 0.029 : 0.046;
  brakes.box(
    lens,
    [w * (wide ? 0.793 : 0.428), height, 0.045],
    [x * (wide ? 0.398 : 0.57), -0.158, z],
    0.011,
  );
  if (wide) trim.box(0x932132, [w * 0.789, 0.04, 0.044], [x * 0.398, -0.203, z], 0.008);
  if (metallic) trim.box(silver, [w * 0.779, 0.016, 0.044], [x * 0.39, -0.118, z]);
  if (hatch) brakes.box(lens, [w * 0.087, 0.12, 0.056], [x * 0.748, -0.212, z], 0.013);
  else
    brakes.box(
      lens,
      [w * (wide ? 0.196 : 0.421), height * 0.8, 0.045],
      [x * (wide ? 0.687 : 0.571), -0.252, z],
      0.012,
    );
  raisedLens(
    reverse,
    lens,
    [x * 0.472, metallic ? -0.205 : -0.254, z + 0.0235],
    w * 0.155,
    0.035,
    0.047,
  );
}
