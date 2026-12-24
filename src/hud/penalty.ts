import type { PenaltySnapshot } from '../shared/types';
export function penaltyText(v: Readonly<PenaltySnapshot>, en: boolean, city = false) {
  if (v.penalty === 'outside')
    return city
      ? en
        ? 'Off road · Slowing'
        : '도로 이탈 · 자동 감속'
      : en
        ? 'Off track · Slowing'
        : '코스 이탈 · 자동 감속';
  const ticks = v.penaltyTicks ?? 0;
  if (ticks <= 60) return en ? 'Power returning' : '출력 복구 중';
  const reason =
    v.penalty === 'wall'
      ? en
        ? 'Wall'
        : '벽 충돌'
      : en
        ? 'Rejoin'
        : city
          ? '도로 복귀'
          : '코스 복귀';
  return (
    reason +
    (en ? ' · Throttle cut ' : ' · 가속 제한 ') +
    (Math.ceil((ticks - 60) / 12) / 10).toFixed(1) +
    (en ? 's' : '초')
  );
}
