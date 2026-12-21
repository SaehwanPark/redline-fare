import type { VehiclePreset } from '../shared/presets';
import type { MeshBatch, Point } from './mesh-batch';

const ink = 0x10151e,
  satin = 0x46505c,
  white = 0xffffff;

// Each lens has a dark pocket, a raised outer rim and two independently
// switched light guides. The paint behind the lights stays opaque.
export function hatchLenses(
  w: number,
  l: number,
  side: number,
  trim: MeshBatch,
  brakes: MeshBatch,
  reverse: MeshBatch,
) {
  const band = (
    part: MeshBatch,
    tint: number,
    start: number,
    end: number,
    y: number,
    h: number,
    depth: number,
    tilt = 0,
  ) => {
    const point = (t: number, k: number): Point => [
      side * w * t,
      y + tilt * (t - start) + h * k,
      l + depth - 0.012 * (t - start) ** 2,
    ];
    const a = side > 0 ? start : end,
      b = side > 0 ? end : start;
    part.quad(tint, point(a, 0), point(b, 0), point(b, 1), point(a, 1));
  };
  band(trim, 0x5e0b15, 0.318, 0.79, -0.285, 0.146, 0.032, 0.04);
  band(trim, 0x941327, 0.339, 0.775, -0.246, 0.099, 0.036, 0.04);
  band(brakes, white, 0.333, 0.768, -0.186, 0.031, 0.047, 0.049);
  band(brakes, white, 0.709, 0.768, -0.258, 0.095, 0.047, 0.04);
  band(brakes, white, 0.534, 0.718, -0.259, 0.027, 0.046, 0.025);
  for (let j = 0; j < 6; j++)
    band(trim, 0x450814, 0.357 + j * 0.056, 0.365 + j * 0.056, -0.223, 0.032, 0.043, 0.04);
  band(reverse, white, 0.348, 0.509, -0.259, 0.025, 0.045);
  band(trim, 0xb9c4d3, 0.132, 0.776, -0.109, 0.009, 0.029, 0.012);
}

// Form a continuous rolled edge around each wheel opening, terminating
// inside the arch. Keep the lip inside the mirror envelope at full lock.
export function arch(p: VehiclePreset, side: number, z: number, paint: MeshBatch, trim: MeshBatch) {
  const radius = p.wheelRadiusM + 0.068;
  const line = (i: number, dr: number, inset: number): Point => {
    const a = (i * Math.PI) / 16;
    return [
      side * (p.halfWidthM - inset),
      -0.706 + (radius + dr) * Math.sin(a),
      z - (radius + dr) * Math.cos(a),
    ];
  };
  for (let i = 0; i < 16; i++) {
    const a = side > 0 ? i : i + 1,
      b = side > 0 ? i + 1 : i;
    const dark = p.id.startsWith('awd_');
    const outer = dark ? trim : paint;
    outer.quad(
      dark ? 0x303844 : white,
      line(a, -0.014, -0.016),
      line(a, 0.019, 0.001),
      line(b, 0.019, 0.001),
      line(b, -0.014, -0.016),
    );
    outer.quad(
      dark ? ink : 0xc5cede,
      line(a, 0.019, 0.001),
      line(a, 0.035, 0.036),
      line(b, 0.035, 0.036),
      line(b, 0.019, 0.001),
    );
    trim.quad(
      ink,
      line(a, -0.014, 0.185),
      line(a, -0.014, -0.016),
      line(b, -0.014, -0.016),
      line(b, -0.014, 0.185),
    );
  }
}

export function tailFinish(
  p: VehiclePreset,
  trim: MeshBatch,
  paint: MeshBatch,
  hatch: boolean,
  roof: number,
  lip: number,
) {
  const w = p.halfWidthM,
    l = p.halfLengthM;
  // Inset lower grille with longitudinal strakes and painted corner returns.
  trim.box(ink, [w * 1.47, 0.115, 0.134], [0, -0.726, l - 0.052]);
  for (let i = -2; i <= 2; i++) {
    const x = w * i * 0.205;
    trim.box(satin, [0.017, 0.111, 0.13], [x, -0.739, l - 0.039]);
  }
  for (const s of [-1, 1]) {
    paint.box(0xc1ccdc, [w * 0.283, 0.105, 0.254], [s * w * 0.806, -0.664, l - 0.153], 0.039);
    trim.box(0x111b26, [0.008, 0.152, 0.018], [s * w * 0.342, -0.21, l + 0.016]);
    // Chamfered double slash badge. No manufacturer lettering.
    const x = 0.018 * s;
    trim.quad(
      0xe2e9ee,
      [x - 0.025, -0.224, l + 0.04],
      [x - 0.005, -0.224, l + 0.04],
      [x + 0.024, -0.169, l + 0.04],
      [x + 0.004, -0.169, l + 0.04],
    );
    if (hatch) {
      const inner = w * 0.674,
        outer = w * 0.787;
      const a = s > 0 ? inner : -outer,
        b = s > 0 ? outer : -inner;
      trim.quad(
        ink,
        [a, roof - 0.065, lip - 0.079],
        [b, roof - 0.065, lip - 0.079],
        [b, roof - 0.024, lip - 0.003],
        [a, roof - 0.024, lip - 0.003],
      );
    }
  }
  trim.box(0x18202c, [0.596, 0.022, 0.041], [0, -0.368, l + 0.012]);
  trim.box(0x9ba6b4, [0.538, 0.01, 0.025], [0, -0.356, l + 0.022]);
  if (hatch) {
    trim.box(ink, [w * 1.49, 0.028, 0.087], [0, roof - 0.044, lip - 0.049]);
    paint.box(white, [w * 1.51, 0.026, 0.094], [0, roof - 0.018, lip - 0.038]);
  }
}
