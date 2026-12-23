import * as THREE from 'three';
import type { VehiclePreset } from '../shared/presets';
import type { MeshBatch, Point } from './mesh-batch';
import { aerofoil, loft, panels, strut, type Body } from './race-panels';
import { archSegments, rolledLip, trackBodyY, wheelOpening } from './vehicle-arches';

const white = 0xffffff,
  ink = 0x080c14,
  carbon = 0x1b242e,
  steel = 0x66798a,
  lemon = 0xd1ea63;

// Separate wheel pods. Sweep the arch itself up to the roof of the pod so
// that neither face nor inner liner can fill the tyre's circular cut-out.
export function pod(body: Body, p: VehiclePreset, side: number, front: boolean) {
  const sprint = p.track?.model === 'evo';
  const { paint, trim } = body;
  const well = wheelOpening(p),
    r = well.radius,
    y = well.y + trackBodyY;
  const axle = front ? -p.frontAxleZM : p.rearAxleZM;
  const section = (d: number, low: number) => {
    const z = axle + d;
    const lead = front ? -d : d;
    const taper = Math.max(0, lead - 0.35);
    const waist = Math.max(0, -lead - 0.32);
    const outer = p.halfWidthM - 0.014 - 0.13 * taper ** 2 - 0.085 * waist ** 2;
    const inner = p.halfTrackM - 0.295 + 0.118 * waist ** 2;
    const high = y + r + 0.021 - (lead > 0 ? (front ? 0.46 : 0.35) : 0.43) * d * d;
    const point = (x: number, height: number): Point => [side * x, height, z];
    return [
      point(inner, low),
      point(inner, Math.max(low + 0.007, high - 0.094)),
      point(inner + 0.032, Math.max(low + 0.012, high - 0.046)),
      point(inner + 0.106, high - 0.012),
      point((inner + outer) / 2, high),
      point(outer - 0.099, high - 0.006),
      point(outer - 0.033, high - 0.018),
      point(outer, Math.max(low + 0.009, high - 0.047)),
      point(outer, low),
    ];
  };
  const row = (d: number, h: number) => section(d, h);
  const stations: Point[][] = [];
  const start = front ? (sprint ? -0.957 : -1.126) : -0.896,
    end = front ? 0.891 : 1.011;
  for (let i = 0; i <= 10; i++) stations.push(row(start - ((start + r) * i) / 10, -0.463));
  for (let i = 0; i <= archSegments; i++) {
    const a = (i * Math.PI) / archSegments;
    const d = -r * Math.cos(a);
    stations.push(row(d, y + r * Math.sin(a)));
  }
  for (let i = 0; i <= 10; i++) stations.push(row(r + ((end - r) * i) / 10, -0.463));
  function face(target: MeshBatch, color: number, a: Point, b: Point, c: Point, d: Point) {
    if (side > 0) target.quad(color, a, b, c, d);
    else target.quad(color, d, c, b, a);
  }
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1]!,
      b = stations[i]!;
    for (let j = 0; j < 8; j++) {
      const m = j === 0 ? trim : paint;
      face(m, j === 0 ? carbon : white, a[j]!, b[j]!, b[j + 1]!, a[j + 1]!);
    }
    face(trim, ink, a[8]!, b[8]!, b[0]!, a[0]!);
  }
  // Close the inner wheelhouse behind the steered wheel. The vertical
  // liners are outside the complete swept volume, including full lock.
  const back = side * (p.halfTrackM - 0.312);
  for (let i = 0; i < archSegments; i++) {
    const a = stations[11 + i]![0]!,
      b = stations[12 + i]![0]!;
    face(
      trim,
      ink,
      [back, a[1], a[2]],
      [back, b[1], b[2]],
      [back, -0.464, b[2]],
      [back, -0.464, a[2]],
    );
  }
  // Accent follows the changing crown instead of crossing it as a plank.
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1]!,
      b = stations[i]!;
    const mark = (q: Point[], sideOffset: number): Point => [
      q[5]![0] + side * sideOffset,
      q[5]![1] + 0.003 - 0.18 * sideOffset,
      q[5]![2],
    ];
    face(
      trim,
      sprint ? 0xe9f5f1 : lemon,
      mark(a, 0.008),
      mark(b, 0.008),
      mark(b, 0.027),
      mark(a, 0.027),
    );
  }
  for (const n of [0, stations.length - 1]) {
    const station = stations[n]!;
    for (let i = 1; i <= 4; i++) {
      const a = station[i - 1]!,
        b = station[i]!,
        c = station[8 - i]!,
        d = station[9 - i]!;
      if (!n) face(trim, ink, a, b, c, d);
      else face(trim, ink, d, c, b, a);
    }
  }
  const rim = (i: number, dr: number, x: number): Point => {
    const a = (i * Math.PI) / archSegments;
    return [side * (p.halfWidthM - x), y + (r + dr) * Math.sin(a), axle - (r + dr) * Math.cos(a)];
  };
  for (let j = 0; j < archSegments; j++) {
    face(
      trim,
      carbon,
      rim(j, -rolledLip, 0),
      rim(j, 0.016, 0.006),
      rim(j + 1, 0.016, 0.006),
      rim(j + 1, -rolledLip, 0),
    );
    face(
      trim,
      ink,
      rim(j, -rolledLip, 0.32),
      rim(j, -rolledLip, 0),
      rim(j + 1, -rolledLip, 0),
      rim(j + 1, -rolledLip, 0.32),
    );
  }
  for (const k of [-1, 1])
    trim.box(
      carbon,
      [0.036, 0.295, 0.027],
      [side * (p.halfWidthM - 0.019), y - 0.147, axle + k * r],
    );
  for (let j = -2; j <= 2; j++) {
    trim.add(
      new THREE.BoxGeometry(0.222, 0.017, 0.045)
        .rotateX(-0.24)
        .translate(
          side * (sprint ? 0.696 : 0.91),
          (sprint ? 0.313 : 0.315) - 0.43 * (j * 0.057) ** 2,
          axle + j * 0.057,
        ),
      carbon,
    );
  }
}

export function prototypeBody(p: VehiclePreset) {
  const body = panels(),
    { paint, glass, trim, heads, brakes, reverse, hazards } = body;
  const l = p.halfLengthM,
    w = p.halfWidthM;
  // Narrow raised nose between the front pods, then a broad battery floor
  // and a low rear deck with a clear channel either side of the spine.
  loft(paint, white, [
    [-l + 0.018, 0.198, -0.406, -0.337],
    [-2.34, 0.313, -0.407, -0.236],
    [-1.68, 0.434, -0.397, -0.105],
    [-1.15, 0.516, -0.402, -0.024],
    [-0.72, 0.604, -0.455, 0.015],
    [0.1, 0.668, -0.46, 0.028],
    [0.86, 0.644, -0.421, 0.03],
    [1.56, 0.558, -0.35, 0.014],
    [2.08, 0.623, -0.26, -0.064],
    [2.39, 0.62, -0.179, -0.11],
  ]);
  loft(
    glass,
    white,
    [
      [-1.261, 0.179, -0.09, -0.056],
      [-0.981, 0.32, -0.11, 0.094],
      [-0.441, 0.412, -0.112, 0.334],
      [0.046, 0.448, -0.081, 0.409],
      [0.427, 0.411, -0.061, 0.383],
      [0.93, 0.279, -0.06, 0.255],
      [1.41, 0.133, -0.06, 0.076],
    ],
    0.84,
  );
  loft(paint, white, [
    [-0.245, 0.208, 0.33, 0.379],
    [-0.064, 0.249, 0.32, 0.415],
    [0.187, 0.263, 0.316, 0.421],
    [0.43, 0.295, 0.21, 0.397],
    [0.81, 0.393, -0.055, 0.334],
    [1.37, 0.337, -0.06, 0.203],
    [2.17, 0.039, -0.085, -0.008],
  ]);
  trim.box(carbon, [1.298, 0.082, 4.15], [0, -0.429, -0.151], 0.038);
  trim.box(carbon, [2 * w - 0.058, 0.042, 0.512], [0, -0.472, -l + 0.256], 0.02);
  trim.box(lemon, [1.14, 0.009, 0.047], [0, -0.448, -l + 0.026]);
  const wing = aerofoil(1.043, [0, 0.28, l - 0.131], 0.236);
  trim.add(
    new THREE.BoxGeometry(2.084, 0.032, 0.28).rotateX(-0.085).translate(0, 0.236, l - 0.392),
    carbon,
  );
  for (const side of [-1, 1]) {
    pod(body, p, side, true);
    pod(body, p, side, false);
    const x = side * 0.942;
    trim.box(ink, [0.378, 0.186, 0.054], [x, -0.342, -2.515], 0.022);
    for (let j = 0; j < 3; j++)
      heads.box(
        white,
        [0.308 - j * 0.043, 0.018, 0.036],
        [x + side * j * 0.009, -0.288 - j * 0.041, -2.547],
        0.008,
      );
    hazards.box(white, [0.028, 0.074, 0.015], [x + side * 0.171, -0.336, -2.549]);
    for (let j = 0; j < 3; j++)
      trim.box(steel, [0.266, 0.012, 0.053], [side * 0.541, -0.365 + j * 0.055, -2.3]);
    trim.box(carbon, [0.59, 0.043, 1.83], [side * 0.857, -0.465, 0.04], 0.018);
    trim.box(lemon, [0.027, 0.027, 1.752], [side * 1.141, -0.432, 0.041], 0.011);
    paint.box(white, [0.479, 0.344, 1.422], [side * 0.828, -0.264, 0.072], 0.113);
    trim.box(ink, [0.082, 0.235, 0.618], [side * 1.046, -0.256, 0.218], 0.04);
    for (let j = 0; j < 4; j++)
      trim.box(steel, [0.04, 0.014, 0.446], [side * 1.089, -0.326 + j * 0.046, 0.281]);
    strut(trim, carbon, [side * 0.568, -0.115, -0.45], [side * 0.568, 0.173, -0.289], 0.031, 0.048);
    trim.box(lemon, [0.19, 0.089, 0.137], [side * 0.606, 0.186, -0.302], 0.044);
    glass.box(white, [0.165, 0.066, 0.014], [side * 0.606, 0.186, -0.232], 0.006);
    const post = side * 0.404;
    strut(trim, carbon, [post, -0.142, 1.835], [post, 0.211, 2.222], 0.033, 0.078);
    strut(trim, carbon, [post, -0.12, 2.181], [post, 0.211, 2.273], 0.026, 0.061);
    trim.box(carbon, [0.031, 0.25, 0.551], [side * 1.059, 0.206, l - 0.278], 0.015);
    trim.box(lemon, [0.023, 0.022, 0.425], [side * 1.075, 0.308, l - 0.241]);
    trim.box(ink, [0.466, 0.248, 0.057], [side * 0.891, -0.252, 2.453], 0.027);
    brakes.box(white, [0.482, 0.036, 0.034], [side * 0.888, -0.136, 2.484], 0.014);
    brakes.box(white, [0.024, 0.136, 0.031], [side * 1.109, -0.205, 2.482], 0.011);
    hazards.box(white, [0.116, 0.019, 0.026], [side * 0.991, -0.253, 2.481]);
    reverse.box(white, [0.131, 0.022, 0.026], [side * 0.785, -0.211, 2.481]);
  }
  for (let j = 0; j < 7; j++) {
    const z = 1.47 + j * 0.088;
    trim.add(
      new THREE.BoxGeometry(0.367 - j * 0.044, 0.026, 0.038)
        .rotateX(0.25)
        .translate(0, 0.198 - (z - 1.47) * 0.255, z),
      carbon,
    );
  }
  trim.box(ink, [1.45, 0.142, 0.128], [0, -0.183, 2.321], 0.053);
  brakes.box(white, [1.302, 0.018, 0.035], [0, -0.132, 2.392]);
  for (let j = -3; j <= 3; j++)
    trim.add(
      new THREE.BoxGeometry(0.019, 0.245, 0.751)
        .rotateX(-0.203)
        .translate(j * 0.207, -0.335, 2.082),
      carbon,
    );
  return { ...body, wing };
}
