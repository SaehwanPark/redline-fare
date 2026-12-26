import type { Framing } from './view';

// Frame the rear axle relative to the road plane. Extra headroom at the
// crest, with body width influencing the arm only partially.
export const aligned: Framing = ({ p, t, grade }) => {
  const height = 1.86 + 0.26 * t + Math.min(1, Math.abs(grade) * 12);
  const degrees = 58 + 7 * t;
  const back = 6.56 - 0.52 * t + p.halfLengthM - 2.24 + 2.22 * (p.halfWidthM - 0.875);
  const focus = 5.5 + t * 4;
  const pitch =
    Math.atan2(height + (p.track?.electric ? 0.64 : 0.97), back - p.halfLengthM) -
    Math.atan(0.81 * Math.tan((degrees * Math.PI) / 360));
  return { back, height, focus, aim: height - (back + focus) * Math.tan(pitch), degrees };
};
