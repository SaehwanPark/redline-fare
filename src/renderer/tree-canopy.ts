import { Crown, polar } from './foliage';
import { SeededRng } from '../shared/math';
import type { DistrictTag } from '../shared/road-graph';
import type { Point } from './mesh-batch';

const forms = {
  oval: { spread: 1.29, rise: 2.34, height: 2.39, radius: 0.963 },
  vase: { spread: 1.534, rise: 2.044, height: 2.398, radius: 0.932 },
  spreading: { spread: 1.942, rise: 1.783, height: 1.974, radius: 1.383 },
  column: { spread: 0.838, rise: 3.33, height: 2.91, radius: 0.817 },
};
type Form = keyof typeof forms;
const avenues: Record<DistrictTag, readonly Form[]> = {
  center_city: ['oval', 'vase', 'column', 'oval', 'vase'],
  parkway: ['spreading', 'vase', 'oval', 'spreading', 'column', 'vase', 'spreading'],
  old_city: ['column', 'oval', 'vase', 'column', 'oval'],
  highway: ['spreading', 'oval', 'vase'],
};
export function canopyForm(district: DistrictTag, seed: number) {
  const choices = avenues[district];
  return choices[seed % choices.length]!;
}

// Branches emerge above the traffic envelope. Attach the heel of
// every spray to a real fork and retain that volume at all distances.
export function crown(form: Form) {
  const { spread, rise, height, radius } = forms[form];
  const rng = new SeededRng(Math.round(169 * rise));
  const leaves = new Crown();
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const a = i * 2.39996 + rng.range(-0.244, 0.244);
    const width =
      form === 'vase'
        ? 0.57 + 0.56 * Math.sin(t * 2.716)
        : form === 'spreading'
          ? 1.19 - t * 0.48
          : 0.632 + Math.sin(t * Math.PI) * 0.512;
    const reach = i === 11 ? 0 : spread * width * rng.range(0.769, 1.13);
    const y = 5.185 + t * rise + rng.range(-0.264, 0.344);
    const end = polar(a, reach, y);
    leaves.fork(4.218 + t * 0.926, end, 0.098 - t * 0.038);
    for (let j = 0; j < 4; j++) {
      const tilt = a + j * 1.57 + rng.range(-0.32, 0.32);
      const length = height * rng.range(0.718, 1.27) * (j === 1 ? 0.85 : 1);
      const d = polar(
        tilt + Math.PI / 2 + rng.range(-0.416, 0.416),
        radius * rng.range(0.872, 1.282),
        0,
      );
      const tip = polar(tilt, spread * rng.range(0.352, 0.963) * (1 - t * 0.472), length);
      const at = (side: number, lift: number): Point => [
        end[0] + side * d[0] + lift * tip[0],
        y + length * lift,
        end[2] + side * d[2] + lift * tip[2],
      ];
      const tint = rng.range(0.83, 1.56) * (0.88 + t * 0.576);
      leaves.quad(
        [at(-1, -0.072), at(1, -0.072), at(-1, 0.938), at(1, 0.938)],
        48 / 560,
        1,
        tint * 0.728,
        tint * 1.79,
      );
    }
  }
  return leaves.build();
}
