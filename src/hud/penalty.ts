import type { VehicleSnapshot } from '../shared/types';
export function penaltyText(v: Readonly<VehicleSnapshot>, en: boolean) {
  if (v.penalty === 'outside') return en ? 'Off track · Slowing' : '코스 이탈 · 자동 감속';
  const ticks = v.penaltyTicks ?? 0;
  if (ticks <= 60) return en ? 'Power returning' : '출력 복구 중';
  const reason = v.penalty === 'wall' ? (en ? 'Wall' : '벽 충돌') : en ? 'Rejoin' : '코스 복귀';
  return (
    reason +
    (en ? ' · Throttle cut ' : ' · 가속 제한 ') +
    (Math.ceil((ticks - 60) / 12) / 10).toFixed(1) +
    (en ? 's' : '초')
  );
}
