import type { Framing } from './view';

// The skyline should hold its compositional line while driving.
// Move the eye vertically to fit the road contact into a longer lens.
export const horizon: Framing = ({ p, t }) => {
  const degrees = 47 + 6 * t;
  const half = Math.tan((Math.PI * degrees) / 360);
  const tilt = 0.28 * half;
  const focus = 5.5 + t * 4;
  const clear = 5.61 - 0.25 * t + 3 * (p.halfWidthM - 0.875);
  const back = p.halfLengthM + clear;
  const h = clear * Math.tan(Math.atan(tilt) + Math.atan(0.91 * half));
  const height = h - (p.track?.electric ? 0.7 : 0.98);
  return { back, height, aim: height - (back + focus) * tilt, focus, degrees };
};
