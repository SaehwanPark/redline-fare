import type { LandmarkDef } from '../shared/city-pack';

export const bays = [-6, -5, -4, -3, -2, 2, 3, 4, 5, 6];
export const floors = [0.079, 0.186];

export function hallProfile(lm: LandmarkDef, side: boolean) {
  const w = side ? lm.halfLengthZ : lm.halfWidthX;
  const d = side ? lm.halfWidthX : lm.halfLengthZ;
  const brick = lm.kind === 'independence_hall';
  const h = lm.heightM;
  const radius = Math.min(w * 0.117, h * 0.054);
  return {
    brick,
    w,
    d,
    h,
    radius,
    spring: 0.114 * h,
    top: 0.269 * h,
    paneWidth: w * 0.054 * (brick ? 1 : 1.17),
    paneHeight: h * (brick ? 0.067 : 0.074),
  };
}

// Locate both the sconce on the elevation and its reflection on the paving.
export function sconces(r: number, draw: (x: number) => void) {
  draw(-r * 1.647);
  draw(r * 1.647);
}
