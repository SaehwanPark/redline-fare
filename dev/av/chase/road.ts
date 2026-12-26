import type { Framing } from './view';

// Pin the patch of road at the far edge of the bumper. The camera moves
// closer as the field opens; the horizon is free to rise and fall.
export const road: Framing = ({ p, t, grade }) => {
  const focus = 7.7;
  const degrees = 57 + 10 * t;
  const back = p.halfLengthM + 4.97 - 0.85 * t + 1.65 * (p.halfWidthM - 0.875);
  const height = 1.6 + 0.15 * t + Math.min(1.3, Math.abs(grade) * 15);
  const roadHeight = p.track?.electric ? 0.66 : 0.94;
  const angle =
    Math.atan2(height + roadHeight, back - p.halfLengthM) -
    Math.atan(0.91 * Math.tan((degrees * Math.PI) / 360));
  return { back, height, focus, aim: height - (back + focus) * Math.tan(angle), degrees };
};
