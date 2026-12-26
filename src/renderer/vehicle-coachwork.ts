import { lowerFlank } from './vehicle-arches';
import { cornerLights, hatchLenses, raisedLens, tailFinish } from './vehicle-finish';
import * as THREE from 'three';
import { circuitTrim, tailLamps } from './circuit-coachwork';
import type { VehiclePreset } from '../shared/presets';
import { buildCabin, buildShoulder, bumper } from './vehicle-panels';
import { MeshBatch } from './mesh-batch';

const rubber = 0x151a24;
const alloy = 0xc3cbd2;
const white = 0xffffff;

export function roadRoof(p: Readonly<VehiclePreset>) {
  const stock = p.mountain;
  const sport = p.id.startsWith('rr_') || p.id.startsWith('fr_');
  const ride =
    p.wheelRadiusM +
    p.halfHeightM -
    0.08 +
    p.suspension.restLengthM -
    (p.massKg * 9.81) / (4 * p.suspension.springRateNm);
  return stock ? stock.heightM - ride : p.halfHeightM + (sport ? -0.09 : 0.056);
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
  const stock = p.mountain;
  const roof = roadRoof(p);
  const mid = stock?.position === 'mid';
  const baseFront = -l * (mid ? 0.54 : sport ? 0.4 : 0.48);
  const baseRear =
    l * (mid ? 0.79 : stock?.id === 'ae86' ? 0.925 : hatch ? 0.935 : sport ? 0.72 : 0.68);
  const topFront = baseFront + 0.61,
    topRear = baseRear - (mid ? 1.26 : hatch ? 0.32 : sport ? 0.7 : 0.5);
  const lip = topRear + (hatch ? 0.19 : 0.036);

  buildShoulder(paint, w, l, baseFront, baseRear);
  circuitTrim(p, paint, trim, roof, lip);
  circuitHood(paint, trim, w, l, baseFront, rally && stock?.id !== 'evo6');
  if (p.id.startsWith('rr_')) {
    // Vented deck above the rear engine. Keep clear of the glass and lamps.
    for (let i = 0; i < 7; i++)
      trim.box(
        0x232c39,
        [w * 1.18, 0.019, 0.028],
        [0, -0.015 - i * 0.0036, baseRear + 0.112 + i * 0.05],
      );
  }
  trim.box(rubber, [2 * p.halfTrackM - 0.38, 0.49, 2 * l - 0.17], [0, -0.53, 0], 0.07);
  // Lower valances and inset tail panel.
  for (const end of [-1, 1]) {
    const z = end * (l - 0.172);
    bumper(paint, w, l, end);
    trim.box(rubber, [2 * w - 0.134, 0.145, 0.306], [0, -0.728, z], 0.056);
    trim.box(0x10151e, [w * 1.87, 0.195, 0.085], [0, -0.215, end * (l - 0.029)], 0.04);
  }
  buildCabin(
    paint,
    glass,
    trim,
    w,
    roof,
    baseFront,
    baseRear,
    topFront,
    topRear,
    lip,
    hatch,
    sport,
  );
  for (const side of [-1, 1]) {
    lowerFlank(p, side, paint, trim);
    trim.box(
      0x202934,
      [0.045, 0.04, baseRear - baseFront - 0.25],
      [side * (w - 0.065), -0.019, (baseFront + baseRear) * 0.5],
    );
    trim.box(rubber, [0.22, 0.055, 0.095], [side * (w + 0.006), 0.028, baseFront + 0.26]);
    paint.box(white, [0.216, 0.108, 0.154], [side * (w + 0.116), 0.063, baseFront + 0.255], 0.045);
    raisedLens(trim, 0x152330, [side * (w + 0.12), 0.066, baseFront + 0.336], 0.189, 0.085, 0.023);
    raisedLens(trim, 0x7891a4, [side * (w + 0.12), 0.066, baseFront + 0.339], 0.163, 0.074, 0.005);
    for (const z of sport ? [0.128] : [0.128, 0.956]) {
      trim.box(0x172132, [0.013, 0.044, 0.167], [side * w, -0.166, z]);
      trim.box(
        p.id === 'ff_exec' ? alloy : 0x677489,
        [0.019, 0.021, 0.14],
        [side * (w + 0.007), -0.158, z],
      );
    }
    cornerLights(p, side, trim, brakes, heads, hazards);
    // Independent front, stop, reverse and hazard circuits.
    raisedLens(hazards, white, [side * w * 0.846, -0.204, l + 0.047], 0.102, 0.105, 0.047);
    // Front faces look down the negative local Z axis.
    raisedLens(hazards, white, [side * w * 0.846, -0.204, -l - 0.043], 0.102, 0.105, -0.047);
    raisedLens(heads, white, [side * w * 0.568, -0.206, -l - 0.044], w * 0.43, 0.108, -0.044);
    raisedLens(trim, 0x161a21, [side * w * 0.686, -0.56, -l - 0.03], 0.32, 0.084, -0.051);
    if (p.id !== 'ff_compact') tailLamps(p, side, trim, brakes, reverse);
    else hatchLenses(w, l, side, trim, brakes, reverse);
    trim.box(0x9c202b, [0.235, 0.038, 0.029], [side * w * 0.69, -0.603, l + 0.001]);
    if (sport || side < 0) {
      trim.add(
        new THREE.CircleGeometry(0.045, 16).translate(side * w * 0.705, -0.748, l + 0.0335),
        0x070b12,
      );
      trim.add(
        new THREE.RingGeometry(0.045, 0.059, 16).translate(side * w * 0.705, -0.748, l + 0.0335),
        alloy,
      );
      trim.add(
        new THREE.CylinderGeometry(0.059, 0.059, 0.205, 16, 1, true)
          .rotateX(Math.PI / 2)
          .translate(side * w * 0.705, -0.748, l - 0.069),
        0x868d98,
      );
    }
  }
  trim.box(0x101721, [w * 0.95, 0.214, 0.049], [0, -0.556, -l]);
  for (let i = 0; i < 3; i++)
    trim.box(0x626a76, [w * 0.84, 0.013, 0.032], [0, -0.613 + i * 0.065, -l - 0.026]);
  raisedLens(trim, rubber, [0, -0.477, l + 0.04], 0.57, 0.195, 0.064);
  tailFinish(p, trim, paint, hatch, roof, lip);
  if (stock?.id === 'nsx') {
    // Forward canopy, side intakes and the low bridge over the rear deck.
    for (const sign of [-1, 1]) {
      trim.box(rubber, [0.026, 0.194, 0.356], [sign * w, -0.361, 0.614], 0.011);
      paint.box(white, [0.06, 0.108, 1.72], [sign * w, -0.67, -0.051], 0.021);
      paint.box(white, [0.137, 0.143, 0.332], [sign * w * 0.854, 0.007, l - 0.183], 0.031);
      trim.box(0x18212a, [0.302, 0.126, 0.263], [sign * w * 0.661, 0.046, -l + 0.33], 0.02);
      paint.box(white, [0.308, 0.027, 0.269], [sign * w * 0.661, 0.111, -l + 0.33], 0.012);
      raisedLens(heads, white, [sign * w * 0.661, 0.052, -l + 0.188], 0.245, 0.078, -0.018);
    }
    paint.box(white, [w * 1.847, 0.056, 0.173], [0, 0.07, l - 0.106], 0.025);
    brakes.box(white, [0.603, 0.028, 0.029], [0, 0.062, l - 0.016]);
    for (let i = 0; i < 3; i++)
      trim.box(
        0x1c2330,
        [w * 1.36, 0.016, 0.028],
        [0, -0.012 - i * 0.004, baseRear + 0.077 + i * 0.056],
      );
  } else if (stock?.id === 'ae86') {
    // Three-door liftback, raised light housings and dark side moulding.
    for (const sign of [-1, 1]) {
      trim.box(0x151f29, [0.023, 0.084, 1.48], [sign * w, -0.328, 0]);
      trim.box(0x151b21, [0.35, 0.138, 0.305], [sign * w * 0.633, 0.079, -l + 0.326], 0.016);
      paint.box(white, [0.359, 0.024, 0.306], [sign * w * 0.633, 0.15, -l + 0.326], 0.01);
      raisedLens(heads, white, [sign * w * 0.633, 0.083, -l + 0.162], 0.251, 0.089, -0.018);
    }
    trim.box(rubber, [w * 1.82, 0.046, 0.152], [0, -0.018, l - 0.066], 0.016);
    trim.box(0x161e26, [w * 1.82, 0.14, 0.082], [0, -0.635, l - 0.02], 0.023);
    brakes.box(white, [0.325, 0.029, 0.051], [0, 0.003, l - 0.019]);
  } else if (stock?.id === 'r32') {
    for (const sign of [-1, 1]) {
      paint.box(white, [0.09, 0.205, 0.27], [sign * w * 0.68, 0.03, l - 0.247], 0.03);
      trim.box(0x181f27, [0.34, 0.084, 0.04], [sign * w * 0.59, -0.384, -l - 0.033]);
      paint.box(white, [0.082, 0.13, 1.6], [sign * w, -0.689, 0], 0.021);
    }
    paint.box(white, [1.75 * w, 0.061, 0.238], [0, 0.119, l - 0.223], 0.025);
    brakes.box(white, [0.3, 0.036, 0.038], [0, 0.101, l - 0.115]);
  } else if (stock?.id === 'evo6') {
    // Twin rear blades with tall triangular end supports and inset cooling slots.
    for (const sign of [-1, 1]) {
      paint.box(white, [0.083, 0.347, 0.29], [sign * w * 0.845, 0.091, l - 0.217], 0.028);
      trim.box(
        0x20232a,
        [0.018, 0.082, 0.174],
        [sign * (w * 0.845 + 0.04), 0.138, l - 0.216],
        0.008,
      );
      paint.box(white, [0.08, 0.19, 1.43], [sign * w, -0.667, 0], 0.024);
      for (let i = 0; i < 4; i++)
        trim.box(rubber, [0.316, 0.031, 0.037], [sign * w * 0.47, 0.019, -l + 0.42 + i * 0.059]);
    }
    paint.box(white, [w * 1.72, 0.047, 0.208], [0, 0.25, l - 0.197], 0.02);
    trim.box(0x171f29, [w * 1.66, 0.029, 0.138], [0, 0.139, l - 0.247], 0.012);
    brakes.box(white, [0.42, 0.033, 0.037], [0, 0.223, l - 0.108]);
  } else if (stock?.id === 'gc8') {
    // Tall body-colour rear aerofoil and paired bonnet extractors.
    for (const sign of [-1, 1]) {
      paint.box(white, [0.08, 0.308, 0.22], [sign * w * 0.816, 0.055, l - 0.21], 0.024);
      for (let i = 0; i < 3; i++)
        trim.box(0x202934, [0.19, 0.025, 0.038], [sign * w * 0.51, 0.02, -l + 0.56 + i * 0.07]);
      trim.add(
        new THREE.CylinderGeometry(0.104, 0.104, 0.036, 24)
          .rotateX(Math.PI / 2)
          .translate(sign * w * 0.68, -0.528, -l - 0.074),
        0xc5d2d6,
      );
    }
    paint.box(white, [w * 1.79, 0.065, 0.24], [0, 0.204, l - 0.202], 0.025);
    brakes.box(white, [0.39, 0.034, 0.04], [0, 0.192, l - 0.087]);
  } else if (hatch) {
    trim.box(0x202733, [0.49, 0.047, 0.028], [0, roof - 0.03, lip - 0.009]);
    brakes.box(white, [0.42, 0.029, 0.039], [0, roof - 0.026, lip - 0.005]);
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

// The two swage lines pick up the horizon as the car turns. Fold the
// pressed bonnet, seams and latch hardware into the existing two draws.
function circuitHood(
  paint: MeshBatch,
  trim: MeshBatch,
  w: number,
  l: number,
  back: number,
  rally: boolean,
) {
  const u = w - 0.184;
  const x = [-1, -0.965, -0.81, -0.72, -0.63, 0, 0.63, 0.72, 0.81, 0.965, 1];
  const y = [0, 0.016, 0.019, 0.026, 0.013, 0.016, 0.013, 0.026, 0.019, 0.016, 0];
  for (let i = 1; i < x.length; i++) {
    const a = x[i - 1]!,
      b = x[i]!,
      h = y[i - 1]!,
      k = y[i]!;
    paint.quad(
      0xffffff,
      [a * u, h - 0.016, back - 0.086],
      [b * u, k - 0.016, back - 0.086],
      [b * u * 0.96, k * 0.47 - 0.044, -l + 0.15],
      [a * u * 0.96, h * 0.47 - 0.044, -l + 0.15],
    );
  }
  for (const side of [-1, 1]) {
    const r = side * u;
    trim.quad(
      0x303745,
      [r, -0.015, back - 0.083],
      [r + side * 0.009, -0.015, back - 0.083],
      [r * 0.96 + side * 0.009, -0.043, -l + 0.147],
      [r * 0.96, -0.043, -l + 0.147],
    );
    const pin = r * 0.74,
      z = -l + 0.352;
    for (const [radius, h, col] of [
      [0.039, -0.028, 0x242c33],
      [0.031, -0.023, 0xb0bac8],
      [0.011, -0.018, 0x293444],
    ] as const)
      trim.add(new THREE.CylinderGeometry(radius, radius, 0.007, 16).translate(pin, h, z), col);
    trim.box(0x636973, [0.012, 0.006, 0.052], [pin, -0.012, z + 0.02]);
  }
  if (rally) {
    paint.box(0xeeeeee, [0.59, 0.064, 0.25], [0, 0.004, -l + 0.56], 0.025);
    trim.box(0x101b28, [0.48, 0.037, 0.019], [0, 0.001, -l + 0.431]);
  }
}
