import { competitionCar } from '../shared/circuit/setup';
import { carName } from '../shared/fleet';
import type { ComponentChildren } from 'preact';
import { opponentModel } from '../data/duel';
import { sessionSeed } from '../session-seed';
import type { Opponent } from '../shared/circuit/battle';
import type { Duel } from '../shared/circuit/contest';
import { models, type Model } from '../shared/circuit/grid';
import type { Setup } from '../shared/circuit/setup';
import { isVehicleId, DRIVING_MODE_ORDER } from '../shared/presets';
import { DEFAULT_UPGRADE_LOADOUT, UPGRADE_SLOTS, isUpgradeTier } from '../shared/upgrades';
import { Showroom } from './CircuitCar';

export function customCar(model: Model): Opponent {
  return { kind: 'open', model, parts: DEFAULT_UPGRADE_LOADOUT, mode: 'Sport' };
}

interface Props {
  setup: Setup;
  contest: Duel;
  change: (duel: Duel) => void;
  en: boolean;
  loading: boolean;
  children: ComponentChildren;
}

export function BattlePair({ setup, contest, change, en, loading, children }: Props) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const own = competitionCar(setup);
  const ai = opponentModel(setup.id, own, contest);
  const choice = contest.opponent;
  const mode = setup.group === 'legends' || choice?.kind === 'class' ? 'Sport' : setup.mode;
  const manual = choice?.kind === 'open' && isVehicleId(ai) ? choice : null;
  const aiMode = manual?.mode ?? (!choice || choice.kind === 'oneMake' ? mode : 'Sport');
  const update = (opponent: Opponent) => change({ ...contest, opponent });
  const parts = en
    ? ['Suspension', 'Turbo', 'Tires', 'Brakes']
    : ['서스펜션', '터보', '타이어', '브레이크'];
  return (
    <div class="ct-pair">
      <div class="ct-pair-map">{children}</div>
      <div class="ct-pair-cars ct-art">
        {[own, ai].map((model, slot) => (
          <div key={slot}>
            <small>
              {slot ? 'AI' : t('나', 'You')} ·{' '}
              {contest.leader === slot ? t('선행', 'Leader') : t('후행', 'Chaser')} ·{' '}
              {slot ? aiMode : mode}
            </small>
            <Showroom model={model} />
            <strong>{carName(model)}</strong>
          </div>
        ))}
      </div>
      {choice?.kind === 'open' ? (
        <fieldset class="ct-opponent" disabled={loading}>
          <div class="ct-rival-options">
            <label>
              {t('상대 차량', 'Opponent car')}
              <select
                class="ct-opponent-car"
                value={ai}
                onChange={(e) => update(customCar(models[e.currentTarget.selectedIndex]!))}
              >
                {models.map((m) => (
                  <option key={m} value={m}>
                    {carName(m)}
                  </option>
                ))}
              </select>
            </label>
            {manual ? (
              <label>
                {t('주행 모드', 'Mode')}
                <select
                  class="ct-opponent-mode"
                  value={aiMode}
                  onChange={(e) =>
                    update({ ...manual, mode: DRIVING_MODE_ORDER[e.currentTarget.selectedIndex]! })
                  }
                >
                  {DRIVING_MODE_ORDER.map((m) => (
                    <option value={m}>{m}</option>
                  ))}
                </select>
              </label>
            ) : (
              <b>{t('고정 사양', 'Fixed setup')}</b>
            )}
          </div>
          {manual && (
            <div class="ct-rival-parts">
              {UPGRADE_SLOTS.map((slot, i) => (
                <label>
                  {parts[i]}
                  <select
                    data-slot={slot}
                    value={manual.parts[slot]}
                    onChange={(e) => {
                      const tier = e.currentTarget.selectedIndex;
                      if (isUpgradeTier(tier))
                        update({ ...manual, parts: { ...manual.parts, [slot]: tier } });
                    }}
                  >
                    <option value={0}>{t('순정', 'Stock')}</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                  </select>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      ) : choice?.kind === 'random' ? (
        <div class="ct-draw">
          <span>
            {t('시드', 'Seed')} {choice.seed}
          </span>
          <button
            disabled={loading}
            onClick={() => update({ kind: 'random', seed: sessionSeed(null) })}
          >
            {t('다시 뽑기', 'Redraw')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
