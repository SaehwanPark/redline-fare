import type { Framing } from './view';

// Solve the distance from a requested angular width, then pin the
// patch of road underneath the rear valance in the lower ninth.
export const optical: Framing = ({ p, t, grade, aspect }) => {
  const delta = p.halfWidthM - 0.875;
  const target = 0.184 - 0.019 * t + delta * (delta < 0 ? 0.095 : 0.126);
  const degrees = 57 + 10 * t;
  const f = Math.tan((degrees * Math.PI) / 360);
  const field = Math.min(1.84, Math.max(1.35, aspect));
  const clear = Math.max(4, p.halfWidthM / (field * f * target) - 0.16);
  const back = p.halfLengthM + clear;
  const height = 1.65 + 0.2 * t + Math.min(1.17, 15 * Math.abs(grade));
  const focus = 5.5 + 4 * t;
  const ground = 0.92 - 0.28 * Math.min(1, Math.max(0, (p.halfWidthM - 1) / 0.15));
  const pitch = Math.atan2(height + ground, clear) - Math.atan(0.92 * f);
  return { back, height, focus, degrees, aim: height - (back + focus) * Math.tan(pitch) };
};
