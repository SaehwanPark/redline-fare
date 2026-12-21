import index from '../data/generated/circuit-index.json';
import { courses, times, type Setup, type CourseId } from '../shared/circuit/setup';
import { DRIVING_MODE_ORDER, VEHICLE_PRESET_ORDER, VEHICLE_PRESETS } from '../shared/presets';
import { UPGRADE_SLOTS, isUpgradeTier } from '../shared/upgrades';
import type { Language } from '../shared/driver-settings';
import { formatTime } from '../shared/circuit/timing';
import './circuit.css';

const drawings = new Map(
  courses.map(({ id }) => {
    const { dots, heights } = index[id];
    return [
      id,
      {
        plan: 'M' + dots.map((p) => p.join(',')).join('L') + 'Z',
        profile:
          'M0 52 L' +
          heights.map((h, i) => (i * 600) / (heights.length - 1) + ',' + (50 - h)).join('L') +
          ' L600 52Z',
      },
    ];
  }),
);
export function CourseMap({ id, x, z }: { id: CourseId; x?: number; z?: number }) {
  const map = index[id],
    drawing = drawings.get(id)!,
    small = x !== undefined && z !== undefined;
  const [sx, sy] = map.dots[0]!;
  return (
    <svg class="ct-map" viewBox="0 0 600 360" aria-hidden="true">
      <g fill="none" stroke-linejoin="round" stroke-linecap="round">
        <path d={drawing.plan} stroke="#061321" stroke-width={small ? 22 : 14} />
        <path d={drawing.plan} stroke="#f9f6ed" stroke-width={small ? 10 : 7} />
        {!small && (
          <>
            <path
              d={drawing.plan}
              stroke="#ffca35"
              stroke-width="7"
              pathLength="300"
              stroke-dasharray="100 200"
            />
            <path
              d={drawing.plan}
              stroke="#5ee1d6"
              stroke-width="7"
              pathLength="300"
              stroke-dasharray="100 200"
              stroke-dashoffset="-100"
            />
          </>
        )}
      </g>
      <circle cx={sx} cy={sy} r={small ? 13 : 10} fill="#fff" stroke="#0b1b2e" stroke-width="6" />
      {small && (
        <circle
          cx={300 + (x - map.x) * map.scale}
          cy={180 + (z - map.z) * map.scale}
          r="20"
          fill="#ffcd36"
          stroke="#0a1726"
          stroke-width="7"
        />
      )}
    </svg>
  );
}
interface Props {
  language: Language;
  setup: Setup;
  best: number;
  loading: boolean;
  failed: boolean;
  change: (s: Setup) => void;
  back: () => void;
  go: () => void;
}
export function CircuitMenu({
  language,
  setup: s,
  best,
  loading,
  failed,
  change,
  back,
  go,
}: Props) {
  const en = language === 'en',
    t = (ko: string, eng: string) => (en ? eng : ko);
  const course = courses.find((c) => c.id === s.id)!,
    map = index[s.id];
  const labels = [
    t('서스펜션', 'Suspension'),
    t('터보', 'Turbo'),
    t('타이어', 'Tires'),
    t('브레이크', 'Brakes'),
  ];
  const light = [t('아침', 'Morning'), t('낮', 'Midday'), t('노을', 'Sunset'), t('심야', 'Night')];
  return (
    <main class="ct-menu">
      <header>
        <button class="ct-back" onClick={back} disabled={loading}>
          ← {t('메인 메뉴', 'Main menu')}
        </button>
        <strong>
          <i class="ct-chequer" /> {t('서킷 주행', 'Circuit driving')}
        </strong>
        <span>REDLINE FARE</span>
      </header>
      <div class="ct-layout">
        <section class="ct-guide">
          <div class="ct-routes">
            {courses.map((c, i) => (
              <button
                key={c.id}
                disabled={loading}
                aria-pressed={s.id === c.id}
                onClick={() => change({ ...s, id: c.id })}
              >
                0{i + 1} {c.name}
              </button>
            ))}
          </div>
          <div class="ct-art">
            <div class="ct-stamp">EIFEL / DE</div>
            <CourseMap id={s.id} />
            <div class="ct-track-name">
              <small>{course.year}</small>
              <h1>{course.name}</h1>
            </div>
          </div>
          <svg
            class="ct-profile"
            viewBox="0 0 600 54"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={drawings.get(s.id)!.profile}
              stroke="#66dbcd"
              stroke-width="2"
              fill="#54dbd32e"
            />
          </svg>
          <div class="ct-measures">
            <div>
              <small>{t('한 바퀴', 'Length')}</small>
              <b>
                {(map.length / 1000).toFixed(3)} <em>km</em>
              </b>
            </div>
            <div>
              <small>{t('고저차', 'Elevation range')}</small>
              <b>
                {map.relief} <em>m</em>
              </b>
            </div>
            <div>
              <small>{t('개인 최고', 'Personal best')}</small>
              <b>{formatTime(best)}</b>
            </div>
          </div>
          <span class="ct-credit">
            © OpenStreetMap contributors · ODbL / © GeoBasis-DE / LVermGeoRP 2026
          </span>
        </section>
        <fieldset class="ct-setup" disabled={loading}>
          <div class="ct-choice">
            {[true, false].map((attack) => (
              <button aria-pressed={s.attack === attack} onClick={() => change({ ...s, attack })}>
                {attack ? t('타임 어택', 'Time attack') : t('자유 주행', 'Free drive')}
              </button>
            ))}
          </div>
          <div class="ct-selects">
            <label>
              {t('차량', 'Vehicle')}
              <select
                value={s.car}
                onChange={(e) =>
                  change({ ...s, car: VEHICLE_PRESET_ORDER[e.currentTarget.selectedIndex]! })
                }
              >
                {VEHICLE_PRESET_ORDER.map((id) => (
                  <option value={id}>{VEHICLE_PRESETS[id].name}</option>
                ))}
              </select>
            </label>
            <label>
              {t('시간대', 'Time')}
              <select
                value={s.time}
                onChange={(e) => change({ ...s, time: times[e.currentTarget.selectedIndex]! })}
              >
                {times.map((time, i) => (
                  <option value={time}>{light[i]}</option>
                ))}
              </select>
            </label>
          </div>
          <div class="ct-choice ct-mode">
            {DRIVING_MODE_ORDER.map((mode) => (
              <button aria-pressed={s.mode === mode} onClick={() => change({ ...s, mode })}>
                {mode}
              </button>
            ))}
          </div>
          <div class="ct-parts">
            {UPGRADE_SLOTS.map((slot, i) => (
              <div class="ct-part">
                <span>{labels[i]}</span>
                <div class="ct-choice">
                  {[0, 1, 2].map((n) => (
                    <button
                      aria-label={labels[i] + ' ' + n}
                      aria-pressed={n === s.parts[slot]}
                      onClick={() => {
                        if (isUpgradeTier(n)) change({ ...s, parts: { ...s.parts, [slot]: n } });
                      }}
                    >
                      {n || t('순정', 'Stock')}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p role="status" class={failed ? 'ct-error' : ''}>
            {failed
              ? t(
                  '코스를 불러오지 못했습니다. 연결을 확인해 주세요.',
                  'Could not load this course. Check your connection.',
                )
              : s.id === 'south'
                ? t(
                    '1968년 복원판입니다. 옛 피트와 분기, Bocksberg와 Müllenbach 일부는 추정해 만들었습니다.',
                    '1968 reconstruction. The pits, junctions and parts of Bocksberg and Müllenbach are estimated.',
                  )
                : t(
                    '면허 없이 모든 차량과 부품을 사용할 수 있습니다. 차고와 잔액은 그대로 유지됩니다.',
                    'All cars and parts are available without a license. Your garage and balance stay unchanged.',
                  )}
          </p>
          <button class="ct-go" onClick={go}>
            {loading
              ? t('코스 준비 중…', 'Preparing track…')
              : failed
                ? t('다시 시도', 'Retry')
                : t('주행 시작', 'Start driving')}
            <span>❯❯</span>
          </button>
        </fieldset>
      </div>
    </main>
  );
}
