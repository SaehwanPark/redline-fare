import * as T from 'three';
import { MeshBatch, type Point } from './mesh-batch';
import type { CabinLayout } from './cabin-layout';

const ink = 0x121822,
  lining = 0x242e3a,
  dusk = 0x384454,
  soft = 0x495564;
const voidBlack = 0x060a10,
  chrome = 0x9baaba,
  alloy = 0x697588;

// Interior coordinates are relative to the eye. The cowl, side windows
// and roof surround it, so a look to either side also sees a real interior.
export function cabinShell(fit: CabinLayout) {
  const b = new MeshBatch();
  const { sign, paint, accent, width: w, headroom: h, nose } = fit;
  const mid = -fit.x;
  const box = (color: number, size: Point, center: Point, r = 0) => b.box(color, size, center, r);
  const beam = (color: number, x: number, y: number, a: Point, z: Point) => {
    const p = new T.Vector3(...a),
      v = new T.Vector3(...z).sub(p),
      length = v.length();
    const axis = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), v.normalize());
    b.add(
      new T.BoxGeometry(x, y, length)
        .applyQuaternion(axis)
        .translate(...p.lerp(new T.Vector3(...z), 0.5).toArray()),
      color,
    );
  };
  if (fit.style === 'prototype') {
    // Compact carbon safety cell, with shoulder bolsters and the upper
    // surfaces of the two separate front wheel pods visible through glass.
    const cell = fit.electric ? 0.448 : 0.389;
    const carbon = 0x11151b;
    box(carbon, [cell * 1.79, 0.048, 1.087], [mid, h + 0.015, 0.232], 0.018);
    box(lining, [cell * 1.6, 0.026, 0.09], [mid, h - 0.013, -0.298], 0.012);
    box(ink, [cell * 2.15, 0.225, 0.705], [mid, -0.366, -0.94], 0.065);
    box(carbon, [cell * 2, 0.09, 0.48], [mid, -0.301, -0.925], 0.034);
    box(carbon, [0.437, 0.213, 0.13], [0, -0.314, -0.646], 0.029);
    box(dusk, [0.403, 0.172, 0.035], [0, -0.292, -0.604], 0.016);
    box(voidBlack, [0.388, 0.154, 0.042], [0, -0.292, -0.597], 0.015);
    box(accent, [0.285, 0.003, 0.011], [0, -0.213, -0.575]);
    box(ink, [0.127, 0.077, 0.199], [0, -0.397, -0.477], 0.022);
    for (const side of [-1, 1]) {
      const cap: Point = [mid + side * cell * 0.92, h, -0.322];
      const lower = mid + side * (cell + 0.102);
      beam(carbon, 0.059, 0.062, cap, [lower, -0.27, -0.994]);
      beam(
        dusk,
        0.015,
        0.018,
        [cap[0] - 0.03 * side, h, -0.33],
        [lower - 0.034 * side, -0.27, -0.997],
      );
      beam(lining, 0.091, 0.061, cap, [cap[0], h, 0.44]);
      box(carbon, [0.14, 0.478, 1.535], [mid + side * (cell + 0.02), -0.424, -0.231], 0.042);
      box(dusk, [0.12, 0.08, 1.527], [mid + side * (cell + 0.02), -0.227, -0.233], 0.03);
      box(accent, [0.01, 0.006, 1.512], [mid + side * (cell - 0.042), -0.224, -0.234]);
      const pod = mid + side * (w - 0.224);
      box(0x19202a, [0.85, 0.21, 1.704], [mid + side * (w - 0.411), -0.487, -1.085], 0.065);
      box(carbon, [0.459, 0.32, 1.725], [pod, -0.424, -1.22], 0.101);
      box(0xeef1f3, [0.436, 0.225, 1.704], [pod, -0.319, -1.3], 0.109);
      box(0x2e3640, [0.266, 0.039, 1.172], [pod, -0.221, -1.315], 0.016);
      box(accent, [0.021, 0.011, 1.135], [pod - side * 0.137, -0.205, -1.312]);
      for (let i = 0; i < 6; i++) {
        const z = -1.098 - i * 0.074;
        box(ink, [0.217, 0.025, 0.044], [pod, -0.193, z], 0.009);
        box(0x526376, [0.203, 0.007, 0.012], [pod, -0.181, z + 0.012], 0.003);
      }
      box(lining, [0.074, 0.183, 0.037], [side * 0.241, -0.318, -0.671], 0.014);
      for (let j = 0; j < 3; j++) {
        box(ink, [0.05, 0.037, 0.009], [side * 0.24, -0.269 - 0.049 * j, -0.645], 0.004);
        box(
          j === 0 ? accent : alloy,
          [0.012, 0.017, 0.018],
          [side * 0.24, -0.268 - 0.049 * j, -0.633],
          0.003,
        );
      }
    }
    // Dip the scuttle and blend the pod shoulders into the front deck.
    b.shape((x, y, z) => [x, y - Math.max(0, -z - 0.75) * 0.202, z]);
    return b.build();
  }
  // Windshield reveal. A dark seal and a sliver of the body colour catch
  // light along each A-pillar instead of a flat black screen-space mask.
  for (const side of [-1, 1]) {
    const lower = mid + w * 0.99 * side,
      upper = mid + w * 0.831 * side;
    const foot: Point = [lower, -0.275, -1.078],
      cap: Point = [upper, h, -0.36];
    beam(ink, 0.07, 0.038, foot, cap);
    beam(
      dusk,
      0.045,
      0.036,
      [lower - 0.005 * side, -0.286, -1.039],
      [upper - 0.004 * side, h - 0.009, -0.349],
    );
    beam(
      paint,
      0.011,
      0.022,
      [lower + 0.048 * side, -0.271, -1.077],
      [upper + 0.048 * side, h, -0.36],
    );
    beam(
      voidBlack,
      0.021,
      0.03,
      [lower - 0.041 * side, -0.271, -1.077],
      [upper - 0.041 * side, h, -0.36],
    );
    beam(lining, 0.09, 0.052, cap, [upper, h, 0.55]);
    // Door top roll, recessed grip and horizontal window trim.
    const door = mid + side * (w - 0.035);
    box(ink, [0.105, 0.4, 1.85], [door, -0.444, -0.19], 0.032);
    box(dusk, [0.09, 0.068, 1.8], [door - 0.02 * side, -0.266, -0.19], 0.022);
    box(chrome, [0.013, 0.009, 1.74], [door - 0.067 * side, -0.317, -0.19]);
    box(lining, [0.051, 0.087, 0.32], [door - 0.048 * side, -0.389, -0.292], 0.017);
    box(alloy, [0.024, 0.024, 0.158], [door - 0.077 * side, -0.385, -0.315], 0.008);
    beam(ink, 0.104, 0.067, [door, -0.28, 0.283], [upper, h, 0.285]);
    b.quad(
      ink,
      [door, -0.25, -0.42],
      [door, -0.241, -1.09],
      [mid + side * (w - 0.225), -0.262, -1.072],
      [mid + side * (w - 0.168), -0.285, -0.561],
    );
    box(ink, [0.275, 0.29, 0.21], [mid + side * (w - 0.123), -0.41, -0.827], 0.034);
    // Hood shoulders taper to the dipped nose beyond the wipers.
    const out = mid + side * (w - 0.042);
    b.quad(
      paint,
      [mid, -0.265, -1.056],
      [out, -0.254, -1.056],
      [out, -0.45, -nose],
      [mid, -0.463, -nose],
    );
    beam(
      paint,
      0.064,
      0.022,
      [out - side * 0.08, -0.263, -1.107],
      [out - side * 0.17, -0.45, -nose],
    );
    const pivot = mid + side * 0.375;
    beam(
      ink,
      0.017,
      0.009,
      [pivot - side * 0.28, -0.235, -1.152],
      [pivot + side * 0.27, -0.227, -1.166],
    );
    beam(ink, 0.021, 0.012, [pivot - side * 0.18, -0.24, -1.12], [pivot, -0.232, -1.15]);
  }
  box(ink, [1.69 * w, 0.063, 1.065], [mid, h + 0.022, 0.196], 0.029);
  box(lining, [1.66 * w, 0.027, 0.096], [mid, h - 0.012, -0.307], 0.013);
  // Swept two-level dash with a continuous aluminium edge and inset vents.
  box(ink, [1.91 * w, 0.41, 0.49], [mid, -0.48, -0.825], 0.073);
  const classic = fit.style === 'classic';
  if (classic) {
    box(0x663622, [1.894 * w, 0.103, 0.032], [mid, -0.384, -0.569], 0.01);
    for (let i = 0; i < 9; i++)
      box(i % 2 ? 0x784426 : 0x4e2816, [1.86 * w, 0.002, 0.002], [mid, -0.344 - i * 0.01, -0.552]);
  }
  if (fit.style === 'sport') {
    for (const side of [-1, 1]) {
      const x = mid + side * w * 0.809;
      beam(0x343944, 0.035, 0.045, [x, h - 0.034, -0.36], [mid + w * 0.931 * side, -0.254, -0.981]);
    }
  }
  box(lining, [1.96 * w, 0.093, 0.528], [mid, -0.29, -0.865], 0.043);
  box(dusk, [1.92 * w, 0.032, 0.438], [mid, -0.25, -0.862], 0.015);
  box(voidBlack, [1.65 * w, 0.008, 0.038], [mid, -0.234, -1.041]);
  box(alloy, [1.91 * w, 0.022, 0.023], [mid, -0.338, -0.588], 0.009);
  box(accent, [1.91 * w, 0.004, 0.015], [mid, -0.331, -0.579]);
  if (!classic) box(soft, [1.88 * w, 0.073, 0.031], [mid, -0.394, -0.588], 0.012);
  for (let i = -44; i <= 44; i++)
    box(0x909bb1, [0.009, 0.0015, 0.002], [mid + i * w * 0.02, -0.302, -0.601]);
  const vent = (x: number, width: number) => {
    box(0x485669, [width, 0.091, 0.06], [x, -0.302, -0.591], 0.022);
    box(voidBlack, [width - 0.013, 0.078, 0.032], [x, -0.302, -0.572], 0.013);
    for (let i = -2; i <= 2; i++)
      box(lining, [width - 0.019, 0.006, 0.012], [x, -0.302 + i * 0.013, -0.553]);
    box(chrome, [0.025, 0.011, 0.01], [x, -0.302, -0.544], 0.004);
  };
  vent(mid + sign * (w - 0.155), 0.167);
  vent(mid - sign * (w - 0.155), 0.191);
  if (fit.style === 'performance') {
    // Truncated blades and a swept metallic surround on the sports dash.
    box(0x515b62, [0.382, 0.08, 0.047], [mid, -0.286, -0.569], 0.023);
    box(voidBlack, [0.37, 0.063, 0.016], [mid, -0.286, -0.547], 0.007);
    for (let i = -8; i <= 8; i++)
      box(dusk, [0.006, 0.062, 0.023], [mid + i * 0.02, -0.286, -0.542], 0.002);
    box(accent, [0.318, 0.003, 0.01], [mid, -0.281, -0.524]);
  } else {
    vent(mid - 0.103, 0.174);
    vent(mid + 0.103, 0.174);
    box(0xce3843, [0.023, 0.026, 0.023], [mid, -0.296, -0.568], 0.006);
  }
  // Recessed binnacle. The display sits just in front of this backing.
  box(lining, [0.458, 0.238, 0.32], [0, -0.319, -0.788], 0.061);
  box(ink, [0.444, 0.228, 0.184], [0, -0.319, -0.688], 0.05);
  box(voidBlack, [0.405, 0.183, 0.079], [0, -0.302, -0.622], 0.029);
  box(0x101925, [0.419, 0.034, 0.146], [0, -0.218, -0.624], 0.017);
  box(ink, [0.09, 0.073, 0.163], [0, -0.377, -0.491], 0.032);
  for (const side of [-1, 1]) {
    box(ink, [0.146, 0.018, 0.018], [side * 0.128, -0.32, -0.461], 0.008);
    box(lining, [0.062, 0.026, 0.028], [side * 0.19, -0.317, -0.464], 0.011);
    box(alloy, [0.004, 0.0265, 0.0285], [side * 0.2, -0.317, -0.464]);
  }
  box(ink, [0.37, 0.238, 0.14], [mid, -0.46, -0.555], 0.023);
  box(alloy, [0.334, 0.131, 0.026], [mid, -0.427, -0.482], 0.012);
  box(voidBlack, [0.325, 0.121, 0.023], [mid, -0.427, -0.477], 0.01);
  // Rake the far edge down into the scuttle, preserving the instrument
  // glass and the lower window edge at the driver's shoulder.
  b.shape((x, y, z) => {
    const drop =
      Math.max(0, Math.min(1, (-z - 0.63) / 0.455)) * Math.max(0, Math.min(1, -y / 0.19));
    return [x, y - 0.098 * drop - Math.max(0, -z - 1.14) * 0.119, z];
  });
  return b.build();
}
