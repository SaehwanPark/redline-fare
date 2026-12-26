import type { DriveTrophy } from '../drive-trophy';
import { Cup } from './Cup';
import './clean-status.css';

type Status = NonNullable<DriveTrophy['status']>;
const labels: Record<Status, readonly [string, string]> = {
  ready: ['클린 도전 대기', 'Clean run ready'],
  active: ['클린 도전 중', 'Clean run active'],
  saving: ['완주 · 저장 중', 'Saving finish…'],
  failed: ['완주 · 저장 실패', 'Finish not saved'],
  first: ['트로피 첫 획득', 'New trophy!'],
  repeat: ['클린 재완주', 'Another clean finish'],
  duplicate: ['클린 완주', 'Clean finish'],
  vehicle: ['도전 종료 · 차량 접촉', 'No cup · Car hit'],
  wall: ['도전 종료 · 방호벽 접촉', 'No cup · Wall hit'],
  fixture: ['도전 종료 · 시설물 접촉', 'No cup · Object hit'],
  cone: ['도전 종료 · 콘 접촉', 'No cup · Cone hit'],
  outside: ['도전 종료 · 코스 이탈', 'No cup · Off track'],
  reverse: ['도전 종료 · 역주행', 'No cup · Wrong way'],
  shortcut: ['도전 종료 · 경로 이탈', 'No cup · Missed gate'],
  retire: ['도전 종료 · 미완주', 'No cup · Incomplete'],
  recovery: ['도전 종료 · 차량 복구', 'No cup · Recovery'],
  reset: ['도전 종료 · 재시작', 'No cup · Restart'],
};

export function CleanStatus({
  challenge,
  en,
  report = false,
}: {
  challenge: Readonly<DriveTrophy>;
  en: boolean;
  report?: boolean;
}) {
  const state = challenge.status;
  if (!state) return null;
  const fresh = state === 'first';
  const recorded = fresh || state === 'repeat' || state === 'duplicate';
  const lost = !recorded && state !== 'active' && state !== 'ready' && state !== 'saving';
  const earlier = report && challenge.earned && !fresh;
  return (
    <div
      role="status"
      class={'clean-status' + (report ? ' clean-report' : '')}
      data-state={state}
      data-tone={fresh || earlier ? 'gold' : lost ? 'lost' : state === 'ready' ? 'muted' : 'active'}
    >
      <Cup filled={recorded || earlier} />
      {earlier && labels.first[Number(en)] + ' · '}
      {earlier && recorded
        ? en
          ? challenge.cleanFinishes + ' clean finishes'
          : '클린 완주 ' + challenge.cleanFinishes + '회'
        : labels[state][Number(en)]}
    </div>
  );
}
