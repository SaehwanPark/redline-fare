import type { Crown } from '../shared/circuit/championship';
import { rivals } from '../shared/circuit/rivals';
import type { ComponentChildren } from 'preact';
import type {
  BattleJudge,
  BattlePosition,
  Decision,
  PassRejection,
} from '../shared/circuit/battle';
import type { Section } from '../shared/circuit/practice';
import { focusPrimary } from './circuit-focus';

export interface ContestPanels {
  status: ComponentChildren;
  banner: ComponentChildren;
  dialog: ComponentChildren;
  section: Section | null;
  over: boolean;
}
export interface ContestActions {
  menuLabel?: string;
  trophy?: ComponentChildren;
  waitForFinish: boolean;
  music: ComponentChildren;
  series: Crown | null;
  temporary: boolean;
  unlocked: boolean;
  en: boolean;
  paused: boolean;
  pad: boolean;
  resume: () => void;
  retry: () => void;
  retire: () => void;
  leave: () => void;
}
const rejections: Record<PassRejection, readonly [string, string]> = {
  contact: ['접촉으로 무효', 'Contact · No pass'],
  outside: ['코스 이탈로 무효', 'Off track · No pass'],
  retaken: ['선두 재역전', 'Lead retaken'],
  overlap: ['차체 겹침으로 무효', 'Overlap · No pass'],
};
export function passReason(judge: Readonly<BattleJudge>, en: boolean) {
  return judge.rejection ? rejections[judge.rejection][en ? 1 : 0] : null;
}
export function nextRole(leader: number, en: boolean) {
  return leader === 0
    ? en
      ? 'Next · Leader'
      : '다음 역할 · 선행'
    : en
      ? 'Next · Chaser'
      : '다음 역할 · 후행';
}

export function battlePanels(
  judge: Readonly<BattleJudge>,
  cars: readonly BattlePosition[],
  section: Section,
  actions: ContestActions,
  player: string,
  opponent: string,
): ContestPanels {
  const { en, paused, pad, resume, retry, retire, leave } = actions;
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const role = judge.leader === 0 ? t('선행', 'Leader') : t('후행', 'Chaser');
  const rival = judge.setup.rival;
  const mode =
    rival === undefined
      ? judge.setup.rule === 'classic'
        ? 'Classic'
        : 'Breakaway'
      : rivals[rival]!.name + ' · Breakaway';
  const total = section.to - section.from;
  const mine = cars[0]!,
    other = cars[1]!;
  const finished = mine.finish >= 0;
  const both = finished && other.finish >= 0;
  const left = Math.max(0, Math.ceil(total - (finished ? other : mine).distance));
  const margin = Math.abs(mine.finish - other.finish) / 120;
  const first = finished
    ? other.finish < 0 || mine.finish < other.finish
    : mine.distance > other.distance;
  const ahead = first ? t('내가 선두', 'You lead') : t('상대 선두', 'Rival leads');
  const gap = cars[0]!.distance - cars[1]!.distance;
  const next = judge.decision === 'swap' || judge.decision === 'both';
  const invalid = passReason(judge, en);
  const label = t('라운드', 'Round') + ' ' + judge.round + ' · ' + role;
  const messages: Record<Decision, string> = {
    pass: t('유효 추월 · 선착', 'Clean pass · First home'),
    breakaway: t('3초 격차', '3 s lead'),
    both: t('동시 실격 · 재경기', 'Both disqualified · Replay'),
    swap: t('승부 미정 · 역할 교대', 'No winner · Swap roles'),
    recovery: t('차량 복구로 실격', 'Recovery · Disqualified'),
    retire: judge.stalled ? t('주행 불능으로 기권', 'Retired · No progress') : t('기권', 'Retired'),
    reverse: t('역주행', 'Wrong way'),
    shortcut: t('경로 이탈 · 게이트 누락', 'Shortcut or missed gate'),
    running: t('롤링 출발', 'Rolling start'),
  };
  const headline = judge.over
    ? judge.winner === 0
      ? t('승리', 'Victory')
      : t('패배', 'Defeat')
    : t('일시정지', 'Paused');
  const entering = Math.ceil(-cars[judge.chaser]!.distance);
  return {
    over: judge.over,
    section,
    status: (
      <div class="ct-duel-clock">
        <small>
          {mode} · {section.name === 'Full' ? t('전체', 'Full') : section.name}
        </small>
        <b>{label}</b>
        {rival === undefined && (
          <small>
            {opponent} · {judge.setup.level ?? 'Pro'}
          </small>
        )}
        <span>
          {both
            ? margin === 0
              ? t('동시 완주', 'Tie')
              : ahead + ' · ' + margin.toFixed(3) + ' s'
            : gap === 0
              ? t('나란히', 'Level')
              : ahead + ' · ' + Math.abs(gap).toFixed(1) + ' m'}
        </span>
        <small>
          {finished && !both ? t('상대 남은 거리', 'Rival to finish') : t('남은 거리', 'To finish')}{' '}
          {left} m
        </small>
        <small class={invalid ? 'ct-loss' : 'ct-gain'}>
          {judge.validPass ? t('유효 추월', 'Clean pass') : invalid}
        </small>
      </div>
    ),
    banner: next ? (
      <div>
        {messages[judge.decision]}
        <small>{nextRole(judge.decision === 'both' ? judge.leader : judge.chaser, en)}</small>
      </div>
    ) : !judge.started ? (
      <div>
        {messages.running} · {entering} m
        <small>
          {t('자동 진입 · 후행 통과 후 조작', 'Auto roll · Drive after chaser crosses')}
        </small>
      </div>
    ) : judge.over ? null : finished && !actions.waitForFinish ? (
      <div>
        {judge.setup.rule === 'breakaway' && judge.leader === 0
          ? t('3초 격차 판정 중', 'Checking the 3 s gap')
          : t('역할 교대 확인 중', 'Checking role swap')}
        {(judge.setup.rule === 'classic' || judge.leader !== 0) && (
          <small>{nextRole(judge.chaser, en)}</small>
        )}
      </div>
    ) : finished || other.finish >= 0 ? (
      <div>
        {judge.winner >= 0 && (
          <small>
            {judge.decision === 'breakaway'
              ? judge.winner === 0
                ? t('3초 차 승리 확정', '3 s lead · Victory secured')
                : t('상대 3초 차 승리', '3 s lead · Rival wins')
              : judge.winner === 0
                ? t('추월 승리 확정', 'Pass · Victory secured')
                : t('상대 추월 승리 확정', 'Pass · Rival wins')}
          </small>
        )}
        {finished
          ? t('완주 · 상대 주행 관전', 'Finished · Watching rival')
          : t('상대 완주 · 결승까지 계속 주행', 'Rival finished · Keep driving')}
        {judge.secondsToRetire <= 10 && (
          <small>
            {t('정차 기권까지', 'Retirement in')} {judge.secondsToRetire} s
          </small>
        )}
      </div>
    ) : judge.held > 0 && !judge.validPass ? (
      <div>
        {t('추월 유지', 'Hold pass')} {(judge.held / 120).toFixed(2)} / 1 s
      </div>
    ) : null,
    dialog:
      paused || judge.over ? (
        <div
          class={judge.over ? 'ct-stop ct-result' : 'ct-stop'}
          key={judge.over ? 'result' : 'pause'}
        >
          <section role="dialog" aria-modal="true" aria-label={headline}>
            <small>
              {mode} · {label}
              <br />
              {player} / {opponent}
            </small>
            <h2>{headline}</h2>
            {judge.over && actions.trophy}
            {judge.over ? (
              <>
                <p class="ct-verdict">
                  {messages[judge.decision]}
                  {both && ' · ' + margin.toFixed(3) + ' s'}
                </p>
                {rival !== undefined && actions.unlocked && (
                  <p class="ct-unlocked">
                    {rivals[rival + 1]
                      ? rivals[rival + 1]!.name + t(' 해금', ' unlocked')
                      : t('라이벌 전원 격파', 'All rivals beaten')}
                  </p>
                )}
                {actions.temporary && (
                  <p class="ct-not-saved" role="alert">
                    {t('저장 실패 · 이 탭에서만 유지', 'Save failed · Kept in this tab')}
                  </p>
                )}
              </>
            ) : (
              <p>
                {judge.winner >= 0
                  ? messages[judge.decision]
                  : t(
                      '차량 복구는 실격으로 처리됩니다.',
                      'Recovering the car ends this battle in disqualification.',
                    )}
              </p>
            )}
            {judge.over ? (
              <button class="ct-go" ref={focusPrimary} onClick={retry}>
                {t('다시 대결', 'Rematch')} <span>{pad ? 'Y' : 'R'}</span>
              </button>
            ) : (
              <>
                {actions.music}
                <button class="ct-go" ref={focusPrimary} onClick={resume}>
                  {t('계속 주행', 'Resume')} <span>{pad ? 'B' : 'Esc'}</span>
                </button>
                <button class="ct-retire" onClick={retire}>
                  {judge.winner >= 0 ? t('결과 보기', 'Show result') : t('기권', 'Retire')}
                </button>
              </>
            )}
            {judge.over && (
              <button class="ct-leave" onClick={leave}>
                {actions.menuLabel ??
                  (rival === undefined
                    ? t('서킷 선택으로', 'Circuit menu')
                    : t('라이벌 목록', 'Rivals'))}{' '}
                {pad ? 'B' : 'Esc'}
              </button>
            )}
          </section>
        </div>
      ) : null,
  };
}
