import * as THREE from 'three';
import type { VehiclePreset } from '../shared/presets';
import { MeshBatch, type Point } from './mesh-batch';

const rubber = 0x151a24;
const alloy = 0xc3cbd2;
const white = 0xffffff;

// Cross sections in metres. The cab tapers towards the roof and the outer
// edges of the windows meet the pillars instead of intersecting a box.
type Section = readonly [y: number, halfWidth: number, front: number, rear: number, bevel: number];

function ring([y, w, a, b, r]: Section): Point[] {
  return [
    [-w + r, y, a],
    [w - r, y, a],
    [w, y, a + r],
    [w, y, b - r],
    [w - r, y, b],
    [-w + r, y, b],
    [-w, y, b - r],
    [-w, y, a + r],
  ];
}

export function loft(batch: MeshBatch, tint: number, ...sections: Section[]) {
  let bottom = ring(sections[0]!);
  for (let j = 1; j < sections.length; j++) {
    const top = ring(sections[j]!);
    for (let i = 0; i < top.length; i++) {
      const next = (i + 1) % top.length;
      batch.quad(tint, bottom[i]!, top[i]!, top[next]!, bottom[next]!);
    }
    bottom = top;
  }
  batch.quad(tint, bottom[0]!, bottom[5]!, bottom[4]!, bottom[1]!);
  batch.quad(tint, bottom[0]!, bottom[7]!, bottom[6]!, bottom[5]!);
  batch.quad(tint, bottom[1]!, bottom[4]!, bottom[3]!, bottom[2]!);
}

function beam(batch: MeshBatch, tint: number, p: Point, q: Point, thickness: number) {
  const start = new THREE.Vector3(...p);
  const axis = new THREE.Vector3(...q).sub(start);
  const geo = new THREE.BoxGeometry(thickness, axis.length(), thickness);
  const rotation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    axis.normalize(),
  );
  geo.applyQuaternion(rotation);
  batch.add(geo.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), tint);
}

// Keep the body above the tyre at the axles. A short flared lip follows
// each opening, with dark inner wells behind the articulated wheels.
function sill(paint: MeshBatch, trim: MeshBatch, p: VehiclePreset, side: number) {
  const w = p.halfWidthM,
    l = p.halfLengthM;
  const r = p.wheelRadiusM + 0.068;
  const low = -0.77,
    belt = -0.28;
  const outline: [number, number][] = [[-l + 0.16, low]];
  for (const z of [-p.frontAxleZM, p.rearAxleZM]) {
    for (let i = 0; i <= 12; i++) {
      const t = (i * Math.PI) / 12;
      outline.push([z - r * Math.cos(t), -0.706 + r * Math.sin(t)]);
    }
  }
  outline.push([l - 0.16, low]);
  const face = (s: number, y: number, z: number): Point => [s * side, y, z];
  for (let i = 1; i < outline.length; i++) {
    const [za, ya] = outline[i - 1]!,
      [zb, yb] = outline[i]!;
    const x = w - 0.03;
    const bottomA = face(x, ya, za),
      bottomB = face(x, yb, zb);
    const topA = face(w, belt, za),
      topB = face(w, belt, zb);
    if (side > 0) paint.quad(0xe4e8f4, bottomA, topA, topB, bottomB);
    else paint.quad(0xe4e8f4, bottomB, topB, topA, bottomA);
    if (zb - za < 0.2) beam(trim, rubber, face(w - 0.014, ya, za), face(w - 0.014, yb, zb), 0.043);
  }
  trim.box(
    rubber,
    [0.095, 0.088, p.frontAxleZM + p.rearAxleZM - 2 * r],
    [side * (w - 0.054), low + 0.02, (p.rearAxleZM - p.frontAxleZM) / 2],
  );
}

export function buildCoachwork(p: VehiclePreset) {
  const paint = new MeshBatch(),
    glass = new MeshBatch(),
    trim = new MeshBatch();
  const heads = new MeshBatch(),
    brakes = new MeshBatch(),
    hazards = new MeshBatch(),
    reverse = new MeshBatch();
  const w = p.halfWidthM,
    l = p.halfLengthM;
  const hatch = p.id === 'ff_compact' || p.id === 'awd_hatch';
  const rally = p.id === 'awd_rally';
  const sport = p.id.startsWith('rr_') || p.id.startsWith('fr_');
  const roof = p.halfHeightM + (sport ? -0.09 : 0.056);
  const baseFront = -l * (sport ? 0.4 : 0.48);
  const baseRear = l * (hatch ? 0.935 : sport ? 0.72 : 0.68);
  const topFront = baseFront + 0.61,
    topRear = baseRear - (hatch ? 0.32 : sport ? 0.7 : 0.5);
  const lip = topRear + (hatch ? 0.19 : 0.036);

  loft(
    paint,
    white,
    [-0.285, w, -l + 0.015, l - 0.01, 0.16],
    [-0.164, w, -l, l, 0.145],
    [-0.074, w - 0.026, -l + 0.055, l - 0.015, 0.14],
    [-0.021, w - 0.081, baseFront - 0.06, baseRear + 0.05, 0.12],
  );
  trim.box(rubber, [2 * w - 0.42, 0.49, 2 * l - 0.17], [0, -0.53, 0], 0.07);
  // Lower valances and inset tail panel.
  for (const end of [-1, 1]) {
    const z = end * (l - 0.26);
    paint.box(0xd6ddea, [2 * w - 0.034, 0.37, 0.54], [0, -0.485, z], 0.088);
    trim.box(rubber, [2 * w - 0.052, 0.145, 0.53], [0, -0.728, z], 0.056);
    trim.box(0x10151e, [w * 1.87, 0.195, 0.085], [0, -0.215, end * (l - 0.029)], 0.04);
  }
  loft(
    glass,
    white,
    [-0.026, w - 0.075, baseFront, baseRear, 0.13],
    [roof - 0.03, w - 0.222, topFront, topRear, 0.105],
  );
  loft(
    paint,
    white,
    [roof - 0.039, w - 0.205, topFront - 0.012, lip, 0.09],
    [roof + 0.02, w - 0.25, topFront + 0.072, lip - 0.035, 0.095],
  );
  for (const side of [-1, 1]) {
    sill(paint, trim, p, side);
    for (const [z, zTop, depth] of [
      [baseFront + 0.106, topFront + 0.092, 0.072],
      [baseRear - 0.109, topRear - 0.09, 0.135],
    ] as const) {
      beam(
        paint,
        white,
        [side * (w - 0.098), -0.025, z],
        [side * (w - 0.237), roof - 0.022, zTop],
        depth,
      );
    }
    beam(
      trim,
      rubber,
      [side * (w - 0.074), -0.022, 0.24],
      [side * (w - 0.214), roof - 0.05, 0.26],
      sport ? 0.058 : 0.098,
    );
    trim.box(
      0x202934,
      [0.045, 0.04, baseRear - baseFront - 0.25],
      [side * (w - 0.065), -0.019, (baseFront + baseRear) * 0.5],
    );
    trim.box(rubber, [0.22, 0.055, 0.095], [side * (w + 0.006), 0.028, baseFront + 0.26]);
    paint.box(white, [0.216, 0.108, 0.154], [side * (w + 0.116), 0.063, baseFront + 0.255], 0.045);
    trim.box(0x637282, [0.178, 0.081, 0.022], [side * (w + 0.12), 0.066, baseFront + 0.328], 0.01);
    trim.box(0x273244, [0.019, 0.04, 0.164], [side * w, -0.168, 0.134]);
    if (!sport) trim.box(0x273244, [0.019, 0.04, 0.164], [side * w, -0.168, 1.01]);
    trim.box(0x252d3a, [0.028, 0.052, 2 * l - 0.44], [side * (w - 0.017), -0.434, 0]);
    // Independent front, stop, reverse and hazard circuits.
    for (const end of [-1, 1]) {
      hazards.box(
        white,
        [0.102, 0.105, 0.066],
        [side * w * 0.846, -0.204, end * (l + 0.01)],
        0.018,
      );
    }
    heads.box(white, [w * 0.43, 0.108, 0.068], [side * w * 0.568, -0.206, -l - 0.01], 0.027);
    trim.box(0x161a21, [0.32, 0.084, 0.066], [side * w * 0.686, -0.56, -l + 0.004], 0.02);
    brakes.box(white, [w * 0.409, 0.082, 0.056], [side * w * 0.575, -0.18, l + 0.019], 0.018);
    brakes.box(white, [w * 0.195, 0.031, 0.054], [side * w * 0.683, -0.253, l + 0.018], 0.009);
    reverse.box(white, [w * 0.169, 0.032, 0.055], [side * w * 0.455, -0.253, l + 0.018], 0.008);
    trim.box(0x9c202b, [0.235, 0.038, 0.029], [side * w * 0.69, -0.603, l + 0.001]);
    if (sport || side < 0) {
      for (const [radius, col, offset] of [
        [0.059, alloy, 0],
        [0.045, 0x080d16, 0.006],
      ] as const) {
        trim.add(
          new THREE.CylinderGeometry(radius, radius, 0.205, 16)
            .rotateX(Math.PI / 2)
            .translate(side * w * 0.705, -0.748, l - 0.069 + offset),
          col,
        );
      }
    }
  }
  trim.box(0x101721, [w * 0.95, 0.214, 0.049], [0, -0.556, -l]);
  for (let i = 0; i < 3; i++)
    trim.box(0x626a76, [w * 0.84, 0.013, 0.032], [0, -0.613 + i * 0.065, -l - 0.026]);
  trim.box(rubber, [0.57, 0.195, 0.064], [0, -0.477, l + 0.008], 0.03);
  trim.box(alloy, [0.096, 0.042, 0.026], [0, -0.19, l + 0.024], 0.009);
  if (hatch) {
    brakes.box(white, [0.42, 0.029, 0.039], [0, roof - 0.026, lip - 0.005]);
    beam(trim, rubber, [-0.17, 0.009, baseRear - 0.005], [0.368, 0.108, baseRear - 0.069], 0.02);
  } else if (rally || p.id === 'rr_targa') {
    for (const side of [-1, 1])
      trim.box(rubber, [0.068, 0.204, 0.14], [side * w * 0.685, 0.018, l - 0.19]);
    paint.box(white, [1.88 * w, 0.055, 0.25], [0, 0.115, l - 0.15], 0.024);
    brakes.box(white, [0.38, 0.035, 0.052], [0, 0.087, l - 0.052]);
  } else {
    brakes.box(white, [0.32, 0.04, 0.052], [0, -0.039, baseRear]);
  }
  return { paint, glass, trim, heads, brakes, reverse, hazards };
}

export function buildWheel() {
  const batch = new MeshBatch();
  batch.add(new THREE.CylinderGeometry(0.312, 0.312, 0.228, 28).rotateZ(Math.PI / 2), 0x10141d);
  for (const side of [-1, 1]) {
    const x = side * 0.114;
    batch.add(
      new THREE.TorusGeometry(0.272, 0.045, 8, 28).rotateY(Math.PI / 2).translate(x * 0.8, 0, 0),
      rubber,
    );
    batch.add(
      new THREE.TorusGeometry(0.218, 0.019, 6, 24).rotateY(Math.PI / 2).translate(x, 0, 0),
      alloy,
    );
    for (let i = 0; i < 10; i++) {
      batch.add(
        new THREE.BoxGeometry(0.022, 0.209, 0.03).translate(x, 0.112, 0).rotateX(Math.PI * 0.2 * i),
        alloy,
      );
    }
    batch.add(
      new THREE.CylinderGeometry(0.069, 0.069, 0.035, 12).rotateZ(Math.PI / 2).translate(x, 0, 0),
      0x535c6e,
    );
  }
  return batch.build();
}
