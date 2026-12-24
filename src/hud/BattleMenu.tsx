import { levels } from '../shared/circuit/difficulty';
import { sessionSeed } from '../session-seed';
import { customCar } from './BattlePair';
import type { ComponentChildren } from 'preact';
import type { Duel } from '../shared/circuit/contest';
import type { Section } from '../shared/circuit/practice';
import type { Setup } from '../shared/circuit/setup';
import './contest.css';

interface Props {
  en: boolean;
  setup: Setup;
  contest: Duel;
  routes: Section[];
  change: (next: Duel) => void;
  children: ComponentChildren;
}
export function BattleMenu({ en, contest: c, change, routes, children, setup }: Props) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const formats = ['oneMake', 'class', 'open', 'random'] as const;
  const type = c.opponent?.kind ?? 'oneMake';
  const labels = en
    ? ['Same setup', 'Class · ±5%', 'Custom', 'Random']
    : ['동일 사양', '동급 · ±5%', '직접 선택', '무작위'];
  return (
    <>
      <div class="ct-choice ct-rule" role="group" aria-label={t('승리 조건', 'Win condition')}>
        {(['classic', 'breakaway'] as const).map((rule) => (
          <button aria-pressed={c.rule === rule} onClick={() => change({ ...c, rule })}>
            {rule === 'classic' ? 'Classic' : 'Breakaway'}
          </button>
        ))}
      </div>
      {children}
      <div class="ct-selects ct-battle-route">
        <label>
          {t('대결 구간', 'Route')}
          <select
            value={c.route}
            onChange={(e) => change({ ...c, route: e.currentTarget.selectedIndex })}
          >
            {routes.map((r, i) => (
              <option value={i}>
                {i === 3 ? t('전체 코스', 'Full course') : r.name} ·{' '}
                {((r.to - r.from) / 1000).toFixed(2)} km
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('첫 역할', 'Start as')}
          <select
            value={c.leader}
            onChange={(e) => change({ ...c, leader: e.currentTarget.selectedIndex === 0 ? 0 : 1 })}
          >
            <option value={0}>{t('선행', 'Leader')}</option>
            <option value={1}>{t('후행', 'Chaser')}</option>
          </select>
        </label>
      </div>
      <div class="ct-selects ct-opponent-policy">
        <label>
          {t('상대 편성', 'Opponent')}
          <select
            class="ct-format"
            value={type}
            onChange={(e) => {
              const kind = formats[e.currentTarget.selectedIndex]!;
              const opponent =
                kind === 'open'
                  ? customCar(setup.group === 'legends' && setup.legend === 'idr' ? 'evo' : 'idr')
                  : kind === 'random'
                    ? { kind, seed: sessionSeed(null) }
                    : { kind };
              change({ ...c, opponent });
            }}
          >
            {formats.map((f, i) => (
              <option value={f}>{labels[i]}</option>
            ))}
          </select>
        </label>
        <label>
          {t('AI 난이도', 'AI level')}
          <select
            class="ct-level"
            value={c.level ?? 'Pro'}
            onChange={(e) => change({ ...c, level: levels[e.currentTarget.selectedIndex]! })}
          >
            {levels.map((l) => (
              <option value={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <div class="ct-rules">
        <b>
          {type === 'class'
            ? t('양쪽 순정 Sport', 'Both stock Sport')
            : type === 'random'
              ? t('상대 순정 Sport', 'AI stock Sport')
              : labels[formats.indexOf(type)]}{' '}
          · {t('1초 간격', '1 s stagger')}
        </b>
        <p>
          {t(
            '후행은 깨끗하게 추월한 뒤 먼저 완주해야 합니다. 차체 전체가 1초간 또는 결승에서 앞서야 합니다.',
            'Pass cleanly and finish first. Stay fully ahead for 1 s or be fully clear at the line.',
          )}
        </p>
        <p>
          {c.rule === 'classic'
            ? t(
                '승부가 나지 않으면 역할을 바꿉니다. 횟수 제한은 없습니다.',
                'Swap roles after each undecided round. No round limit.',
              )
            : t(
                '결승에서 3초 이상 앞선 선행도 승리합니다. 그 외에는 교대합니다.',
                'The leader also wins by 3 s or more at the finish. Otherwise swap roles.',
              )}
        </p>
      </div>
    </>
  );
}
