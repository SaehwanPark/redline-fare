import { medal, medalSteps, ghostChoices, ghostChoice } from '../shared/circuit/challenge';
import { carName } from '../shared/fleet';
import { records, type Legend } from '../shared/circuit/legends';
import { referenceFor } from '../data/circuit-references';
import { selectedCar, type Setup } from '../shared/circuit/setup';
import { formatTime } from '../shared/circuit/timing';
import type { VehiclePreset } from '../shared/presets';
import './legends.css';

export function recordGap(car: Legend, seconds: number) {
  if (!Number.isFinite(seconds)) return '—';
  const gap = seconds - records[car];
  const sign = gap < 0 ? '−' : gap > 0 ? '+' : '';
  const amount = Math.abs(gap);
  return sign + (amount > 0 && amount < 0.001 ? '<0.001' : amount.toFixed(3)) + ' s';
}
export function RecordSummary({ car, best, en }: { car: Legend; best: number; en: boolean }) {
  const earned = medal(car, best, true);
  return (
    <div class="ct-challenge" aria-live="polite">
      <div class="ct-measures" role="group" aria-label={carName(car)}>
        <div>
          <small>{en ? 'Real record' : '실차 기록'}</small>
          <b>{formatTime(records[car])}</b>
        </div>
        <div>
          <small>
            {en ? 'Personal best' : '개인 최고'}
            {Number.isFinite(best) && !earned && (en ? ' · No medal' : ' · 미획득')}
          </small>
          <b>{formatTime(best)}</b>
        </div>
        <div>
          <small>{en ? 'Gap to record' : '실차와 차이'}</small>
          <b>{recordGap(car, best)}</b>
        </div>
      </div>
      <div class="ct-medals" aria-label={en ? 'Medal limits' : '메달 기준'}>
        <span aria-current={earned === 'Legend'}>
          Legend<small>{en ? 'Faster' : '기록 경신'}</small>
        </span>
        {medalSteps.map(([name, percent]) => (
          <span aria-current={earned === name}>
            {name}
            <small>≤ +{percent}%</small>
          </span>
        ))}
      </div>
    </div>
  );
}

export function FixedSetup({
  setup: s,
  version,
  spec,
  best,
  en,
  change,
}: {
  setup: Setup;
  version: number;
  spec: VehiclePreset;
  best: number;
  en: boolean;
  change: (s: Setup) => void;
}) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const gears = spec.drivetrain.gearRatios.length;
  const reference = referenceFor(s, version);
  const choice = ghostChoice(s);
  return (
    <>
      <div class="ct-fixed">
        <div>
          <b>{t('고정 세팅', 'Fixed setup')}</b>
          <span>
            Sport · {spec.drivetrain.type} ·{' '}
            {gears === 1 ? t('단일 감속기', 'Single speed') : gears + t('단', '-speed')}
          </span>
        </div>
        <div>
          <strong>
            {spec.track ? (
              <>
                {Math.round(spec.track.powerKW)} <small>kW</small>
              </>
            ) : (
              <>
                {spec.drivetrain.peakTorqueNm} <small>Nm</small>
              </>
            )}
          </strong>
          <strong>
            {spec.massKg} <small>kg</small>
          </strong>
        </div>
      </div>
      {s.attack && (
        <div class="ct-reference">
          <div class="ct-reference-heading">
            <span>
              {t('고스트', 'Ghost')} <kbd>G</kbd>
              {spec.mountain && t(' · AI 기록 없음', ' · No AI lap')}
            </span>
            <b aria-live="polite">
              {choice === 'ai'
                ? reference
                  ? t('게임 AI', 'Game AI') + ' · ' + formatTime(reference.time)
                  : t('호환 랩 없음', 'No matching lap')
                : choice === 'personal'
                  ? Number.isFinite(best)
                    ? formatTime(best)
                    : t('첫 유효 랩부터', 'After a valid lap')
                  : t('표시 안 함', 'Hidden')}
            </b>
          </div>
          <div
            class="ct-choice"
            role="group"
            aria-label={t('고스트 선택', 'Ghost source') + ' · ' + carName(selectedCar(s))}
          >
            {ghostChoices.map((id, i) =>
              id === 'ai' && spec.mountain ? null : (
                <button
                  aria-pressed={choice === id}
                  onClick={() =>
                    change(
                      spec.mountain && id !== 'ai'
                        ? { ...s, sportGhost: id }
                        : { ...s, legendGhost: id },
                    )
                  }
                >
                  {[t('끄기', 'Off'), t('개인 최고', 'Personal best'), t('게임 AI', 'Game AI')][i]}
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function LapAward({ car, seconds, en }: { car: Legend; seconds: number; en: boolean }) {
  const award = medal(car, seconds, true);
  return (
    <span class="ct-award">
      <b>{award ?? (en ? 'No medal' : '미획득')}</b> · {recordGap(car, seconds)}
    </span>
  );
}
