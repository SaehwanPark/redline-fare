import { lineUp } from '../data/circuit-grid';
import type { ComponentChildren } from 'preact';
import {
  gridSizes,
  models,
  formats,
  positions,
  starts,
  sharedLimit,
  startPlace,
  type RaceSetup,
  type Model,
} from '../shared/circuit/grid';
import type { Setup } from '../shared/circuit/setup';
import { standardLaps } from '../shared/circuit/race';
import { levels } from '../shared/circuit/difficulty';
import { legends } from '../shared/circuit/legends';
import { formatTime } from '../shared/circuit/timing';
import { VEHICLE_PRESETS, isVehicleId } from '../shared/presets';
import { sessionSeed } from '../session-seed';
import { legendNames } from './LegendChallenge';
import './race.css';

interface Props {
  contest: RaceSetup;
  change: (next: RaceSetup) => void;
  setup: Setup;
  en: boolean;
}
function name(id: Model) {
  return (isVehicleId(id) ? VEHICLE_PRESETS[id].name : legendNames[legends.indexOf(id)]!).split(
    ' · ',
  )[0]!;
}

export function RaceLineup({
  contest: r,
  change,
  setup,
  en,
  loading,
}: Props & { loading: boolean }) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const open = r.format === 'open';
  const drivers = lineUp(setup, r).sort((a, b) => a.place - b.place);
  return (
    <div class="ct-entry-list">
      <div>
        <b>{t('출발 순서', 'Starting grid')}</b>
        <small>
          {open
            ? t('상대 차량 선택', 'Choose each opponent')
            : t('순정 Sport · 중앙값 ±5%', 'Stock Sport · Median ±5%')}
        </small>
      </div>
      {drivers.map(({ slot, model, place, median }) => {
        const who = slot === 0 ? t('나', 'You') : 'AI ' + slot;
        return (
          <div key={slot} class={slot === 0 ? 'ct-player-entry' : ''}>
            <span>P{place + 1}</span>
            {open && slot !== 0 ? <label for={'entry-' + slot}>{who}</label> : <span>{who}</span>}
            {open && slot !== 0 ? (
              <select
                disabled={loading}
                id={'entry-' + slot}
                value={model}
                onChange={(e) => {
                  const opponents = [...r.opponents];
                  opponents[slot - 1] = models[e.currentTarget.selectedIndex]!;
                  change({ ...r, opponents });
                }}
              >
                {models.map((m) => (
                  <option key={m} value={m}>
                    {name(m)}
                  </option>
                ))}
              </select>
            ) : (
              <strong>{name(model)}</strong>
            )}
            {!open && <span>{formatTime(median)}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function RaceMenu({
  contest: r,
  change,
  setup,
  en,
  children,
}: Props & { children: ComponentChildren }) {
  const t = (ko: string, eng: string) => (en ? eng : ko);
  const standard = standardLaps[setup.id];
  const drivers = lineUp(setup, r);
  const max = sharedLimit(drivers);
  const mode = setup.group === 'legends' || r.format === 'class' ? 'Sport' : setup.mode;
  const electric = drivers.some((d) => d.model === 'idr' || d.model === 'one' || d.model === 'evo');
  const types = en ? ['One-make', 'Class', 'Custom'] : ['원메이크', '동급전', '자유 편성'];
  return (
    <>
      <div class="ct-grid-title">
        <b>{types[formats.indexOf(r.format)]}</b>
        <span>
          {mode} · P{startPlace(r) + 1} / {r.count}
        </span>
      </div>
      {children}
      <div class="ct-laps">
        <label>
          {t('랩 수', 'Laps')} · {t('기본', 'Default')} {standard}
        </label>
        <div class="ct-choice ct-grid-laps" role="group" aria-label={t('랩 수', 'Laps')}>
          {Array.from({ length: max }, (_, i) => (
            <button aria-pressed={r.laps === i + 1} onClick={() => change({ ...r, laps: i + 1 })}>
              {i + 1}
            </button>
          ))}
        </div>
      </div>
      <div class="ct-selects ct-grid-fields">
        <label>
          {t('참가 대수', 'Cars')}
          <select
            class="ct-count"
            value={r.count}
            onChange={(e) => change({ ...r, count: gridSizes[e.currentTarget.selectedIndex]! })}
          >
            {gridSizes.map((n) => (
              <option value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          {t('AI 난이도', 'AI level')}
          <select
            class="ct-level"
            value={r.level}
            onChange={(e) => change({ ...r, level: levels[e.currentTarget.selectedIndex]! })}
          >
            {levels.map((level) => (
              <option value={level}>{level}</option>
            ))}
          </select>
        </label>
        <label>
          {t('편성', 'Field')}
          <select
            class="ct-format"
            value={r.format}
            onChange={(e) => change({ ...r, format: formats[e.currentTarget.selectedIndex]! })}
          >
            {formats.map((f, i) => (
              <option value={f}>{types[i]}</option>
            ))}
          </select>
        </label>
      </div>
      <div class="ct-selects ct-start-fields">
        <label>
          {t('출발 방식', 'Start')}
          <select
            class="ct-start-type"
            value={r.start}
            onChange={(e) => change({ ...r, start: starts[e.currentTarget.selectedIndex]! })}
          >
            <option value="standing">{t('정지 출발', 'Standing')}</option>
            <option value="rolling">{t('롤링 출발', 'Rolling')}</option>
          </select>
        </label>
        <label>
          {t('출발 위치', 'Your position')}
          <select
            class="ct-place"
            value={r.position}
            onChange={(e) => {
              const position = positions[e.currentTarget.selectedIndex]!;
              change({ ...r, position, seed: position === 'draw' ? sessionSeed(null) : 71 });
            }}
          >
            {positions.map((p, i) => (
              <option value={p}>
                {
                  (en ? ['Front', 'Middle', 'Back', 'Random'] : ['선두', '중간', '후미', '무작위'])[
                    i
                  ]
                }
              </option>
            ))}
          </select>
        </label>
      </div>
      <p class="ct-race-info">
        {r.start === 'rolling'
          ? t('3초간 자동 진입 후 직접 운전합니다.', 'Take control after a 3-second roll.')
          : t(
              '3초 뒤 출발합니다. 첫 통과부터 1랩입니다.',
              'Go after 3 seconds. Lap 1 starts at the line.',
            )}
        <br />
        {electric
          ? t(
              '배터리 보충 없이 검증한 상한은 ' + max + '랩입니다.',
              'Tested up to ' + max + ' laps without a refill.',
            )
          : t(
              '최대 ' + max + '랩 · 지름길, 역주행, 수동 복구는 실격입니다.',
              max + ' laps max. No shortcuts, reversing or recovery.',
            )}
      </p>
    </>
  );
}
