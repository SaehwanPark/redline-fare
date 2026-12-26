import type { ComponentChildren } from 'preact';
import { carName } from '../shared/fleet';
import { nextRole, passReason } from './BattleHud';
import type { RivalLeg, RivalSeries } from '../shared/mountain-rivals';
import type { BattleJudge, Decision } from '../shared/circuit/battle';
import { focusPrimary } from './circuit-focus';

export function rivalResult(
  series: RivalSeries,
  leg: RivalLeg,
  judge: BattleJudge,
  temporary: boolean,
  en: boolean,
  next: () => void,
  leave: () => void,
  trophy: ComponentChildren,
) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const reasons: Record<Decision, string> = {
    pass: t('유효 추월 · 선착', 'Clean pass · First home'),
    breakaway: t('3초 이상 선착', '3 s lead'),
    swap: t('승부 미정 · 양쪽 0점', 'No winner · No points'),
    both: t('동시 실격 · 재경기', 'Double disqualification · Replay'),
    shortcut: t('경로 이탈', 'Shortcut'),
    reverse: t('역주행', 'Wrong way'),
    recovery: t('차량 복구', 'Recovery'),
    retire: t('기권으로 대회 종료', 'Retirement ends series'),
    running: '',
  };
  const { decision, winner } = judge;
  const outcome = series.result,
    replay = decision === 'both';
  const heading =
    outcome === 'win'
      ? t('종합 승리', 'Series victory')
      : outcome === 'loss'
        ? t('종합 패배', 'Series defeat')
        : outcome === 'draw'
          ? t('종합 무승부', 'Series draw')
          : replay
            ? t('재경기', 'Replay')
            : winner === 0
              ? t('구간 승리', 'Leg won')
              : winner === 1
                ? t('구간 패배', 'Leg lost')
                : t('구간 무승부', 'Leg drawn');
  return (
    <div class="mp-screen mp-stop hud-interactive">
      <section class="mp-menu mp-verdict" role="dialog" aria-modal="true" aria-label={heading}>
        <small>
          {t('라이벌 종합전', 'Rival series')} · {leg.index + 1}/4 ·{' '}
          {leg.uphill ? t('업힐', 'Uphill') : t('다운힐', 'Downhill')} ·{' '}
          {leg.duel.leader ? t('후행', 'Chaser') : t('선행', 'Leader')}
          <br />
          {carName(series.car)} / {carName(series.opponent)}
        </small>
        <h1>{heading}</h1>
        {trophy}
        <p>
          {reasons[decision]}
          {decision === 'swap' && passReason(judge, en) && ' · ' + passReason(judge, en)}
          {winner !== -1 &&
            decision !== 'retire' &&
            (winner === 0 ? t(' · 내 승점 +1', ' · You +1') : t(' · 상대 승점 +1', ' · Rival +1'))}
        </p>
        {!outcome && <small>{nextRole(replay ? judge.leader : judge.chaser, en)}</small>}
        <div class="mp-tally">
          <span>{t('나', 'You')}</span>
          <b>{series.score.join(' – ')}</b>
          <span>{t('상대', 'Rival')}</span>
        </div>
        {temporary && (
          <p role="alert">
            {t(
              '저장 실패 · 산길 메뉴를 나가면 사라집니다',
              'Save failed · Kept until leaving the mountain menu',
            )}
          </p>
        )}
        <div class="mp-tabs">
          {!outcome && (
            <button class="mp-go mp-next" onClick={next} ref={focusPrimary}>
              {replay ? t('같은 구간 재경기', 'Replay leg') : t('다음 구간', 'Next leg')} ↵
            </button>
          )}
          <button
            class={outcome ? 'mp-go' : ''}
            ref={outcome ? focusPrimary : null}
            onClick={leave}
          >
            {t('산길 메뉴', 'Mountain menu')}
          </button>
        </div>
      </section>
    </div>
  );
}
