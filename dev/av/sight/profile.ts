import type { Height } from './raise';
export function profile(): Height {
  let eye = 1.65;
  return ({ points }, j, grade, base) => {
    const here = points[j]!,
      target = points[Math.min(points.length - 1, j + 72)]!;
    let floor = base;
    if (grade > 0.003) {
      for (let i = j + 2; i <= Math.min(j + 60, points.length - 2); i += 2) {
        const p = points[i]!;
        const t = (p.s - here.s + 6.8) / (target.s - here.s + 6.8);
        if (t > 0.88) break;
        const need = (p.y - here.y + 0.24 - t * (target.y - here.y)) / (1 - t) + grade * 6.8 - 0.6;
        floor = Math.max(floor, Math.min(3.42, need));
      }
    }
    eye += (floor - eye) * (floor > eye ? 0.07 : 0.015);
    return eye;
  };
}
