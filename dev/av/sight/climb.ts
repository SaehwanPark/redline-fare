import type { Height } from './raise';
export function climb(): Height {
  let rise = 0;
  return (_track, _j, grade, base) => {
    const amount = Math.max(0, Math.min(1, (grade - 0.006) / 0.025));
    rise = Math.max(0, rise - 0.004, Math.min(rise + 0.022, amount));
    return Math.max(base, 1.75 + 1.61 * rise);
  };
}
