import type { Legend } from '../../src/shared/circuit/legends';

// Frozen before the first vehicle implementation in docs/legends-reference.md.
export const gates: Record<Legend, number[][]> = {
  evo: [
    [272, 40],
    [146, 28],
    [19, 4],
    [369, 12],
    [9.85, 0.85],
  ],
  one: [
    [202, 30],
    [106, 21],
    [22, 4],
    [324, 26],
    [11.35, 1.3],
  ],
  idr: [
    [228, 34],
    [125, 24],
    [22, 4],
    [249, 20],
    [14.58, 1.65],
  ],
  gt2: [
    [196, 30],
    [104, 21],
    [24, 4],
    [309, 25],
    [11.73, 1.35],
  ],
  gt3: [
    [208, 31],
    [106, 21],
    [25, 4],
    [291, 24],
    [12.6, 1.45],
  ],
};
