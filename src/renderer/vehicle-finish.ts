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
    trim.box(0x111b26, [0.008, 0.152, 0.018], [s * w * 0.342, -0.21, l + 0.016]);
    // Corner vents in the bumper return, above the bottom reflector.
    const x0 = s * w * 0.802;
    raisedLens(trim, 0x18212f, [x0, -0.531, l + 0.004], 0.068, 0.119, 0.056);
    for (let i = 0; i < 3; i++)
      trim.box(0x495461, [0.057, 0.008, 0.012], [x0, -0.569 + i * 0.034, l + 0.004]);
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
      const x = s * w * 0.665;
      trim.box(ink, [0.048, 0.055, 0.176], [x, roof - 0.047, lip - 0.115]);
      // A gusset runs into the C pillar below the glass seal.
      const a: Point = [x, roof - 0.143, lip - 0.22],
        b: Point = [x, roof - 0.142, lip - 0.157];
      const c: Point = [x, roof - 0.049, lip - 0.052],
        d: Point = [x, roof - 0.049, lip - 0.226];
      if (s > 0) trim.quad(ink, b, a, d, c);
      else trim.quad(ink, a, b, c, d);
    }
  }
  trim.box(0x18202c, [0.596, 0.022, 0.041], [0, -0.368, l + 0.012]);
  trim.box(0x9ba6b4, [0.538, 0.01, 0.025], [0, -0.356, l + 0.022]);
  if (hatch) {
    trim.box(ink, [w * 1.49, 0.028, 0.087], [0, roof - 0.044, lip - 0.049]);
    paint.box(white, [w * 1.51, 0.026, 0.094], [0, roof - 0.018, lip - 0.038]);
  }
}

// The base meets the opaque bumper. The face and eight bevels need no
// back plate or hidden rounded corners.
export function raisedLens(
  batch: MeshBatch,
  color: number,
  centre: Point,
  width: number,
  height: number,
  depth: number,
) {
  const [x, y, z] = centre;
  const edge = Math.min(0.019, height * 0.24, width * 0.23);
  const at = (i: number, inner: boolean): Point => {
    const t = i % 8;
    const sx = t < 2 || t >= 6 ? 1 : -1,
      sy = t < 4 ? 1 : -1;
    const bevel = inner ? 0 : edge * 0.52;
    const q = (t + 1) % 4;
    return [
      x + Math.sign(depth) * sx * (width / 2 - (q < 2 ? 0 : edge) - bevel),
      y + sy * (height / 2 - (q < 2 ? edge : 0) - bevel),
      z - (inner ? depth : 0),
    ];
  };
  for (let i = 0; i < 8; i++)
    batch.quad(color, at(i, true), at(i + 1, true), at(i + 1, false), at(i, false));
  for (let i = 1; i < 7; i += 2)
    batch.quad(color, at(0, false), at(i, false), at(i + 1, false), at(i + 2, false));
}

// Turn the lenses and their gaskets around each quarter so that the
// direction of travel is legible from a side view too.
export function cornerLights(
  p: VehiclePreset,
  side: number,
  trim: MeshBatch,
  brakes: MeshBatch,
  heads: MeshBatch,
  hazards: MeshBatch,
) {
  const w = p.halfWidthM,
    l = p.halfLengthM;
  for (const end of [-1, 1]) {
    const profile = [
      [0.129, 0.03],
      [0.087, 0.018],
      [0.048, -0.014],
      [0.015, -0.064],
      [-0.003, -0.124],
      [-0.006, -0.178],
      [-0.007, -0.27],
    ] as const;
    function band(
      batch: MeshBatch,
      tint: number,
      first: number,
      last: number,
      top: number,
      bottom: number,
      d: number,
    ) {
      const point = (j: number, k: number): Point => {
        const [x, z] = profile[j]!;
        const t = j / 6;
        return [
          side * (w - x + d * t),
          -0.205 + 0.047 * t * t + (top * k + bottom * (1 - k)) * (1 - 0.59 * t * t),
          end * (l + z + d * (1 - t)),
        ];
      };
      for (let i = first; i < last; i++) {
        const a = side === end ? i : i + 1,
          b = side === end ? i + 1 : i;
        batch.quad(tint, point(a, 0), point(b, 0), point(b, 1), point(a, 1));
      }
    }
    band(trim, ink, 0, 6, 0.094, -0.095, 0);
    band(trim, end > 0 ? 0x6a0b13 : 0x5a6973, 1, 6, 0.074, -0.071, 0.003);
    band(end > 0 ? brakes : heads, white, 1, 6, 0.056, 0.023, 0.007);
    band(hazards, white, 1, 4, 0.001, -0.045, 0.008);
  }
}
