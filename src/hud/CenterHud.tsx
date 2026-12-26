import { DriveMeter } from './DriveMeter';
import { SteeringGauge } from './SteeringGauge';
import { TireStatus } from './TireStatus';
import { ExamNotice } from './ExamNotice';
import type { SchoolActions } from '../driving-school';
import type { SaveIssue } from '../shared/phase2-types';
import { grade, type SkillsTest, type Fault } from '../core/skills-test';
import { sections, type Section, type PracticeSurface } from '../data/skills-course';
import type { DriverSettings } from '../shared/driver-settings';
import { DRIVING_MODE_ORDER, VEHICLE_PRESETS, type VehicleId } from '../shared/presets';
import type { VehicleSnapshot } from '../shared/types';
import { yawFromQuat } from '../shared/math';
import './center.css';

const guide: Record<Section, [string, string, string, string]> = {
  launch: [
    '가속',
    'Accelerate',
    '첫 관문 전에 50 km/h까지 가속하세요',
    'Reach 50 km/h before the first gate',
  ],
  brake: ['지정 제동', 'Braking', '노란 구역 안에 멈추세요', 'Brake to a stop in the yellow box'],
  slalom: ['슬라럼', 'Slalom', '초록색 관문을 번갈아 통과하세요', 'Weave through the green gates'],
  turns: [
    '직각 코너',
    'Right angles',
    '감속하고 좌회전 후 우회전하세요',
    'Slow down, turn left, then right',
  ],
  bends: [
    'S자',
    'S-bends',
    '다음 관문을 보며 부드럽게 조향하세요',
    'Steer gently toward the next gate',
  ],
  mixed: [
    '복합 노면',
    'Mixed grip',
    '자갈과 선로 위에서 직진하세요',
    'Hold straight over stones and rails',
  ],
  platform: [
    '승강장',
    'Platform',
    '30 km/h 이하로 노란 구역에 진입하세요',
    'Enter the yellow box at 30 km/h or less',
  ],
};
const faults: Record<Fault, [string, string]> = {
  slow: ['50 km/h에 도달하지 못했습니다', 'Reach 50 km/h before the gate'],
  brake: ['제동 구역을 지나쳤습니다', 'You passed the braking zone'],
  miss: ['코스를 이탈했습니다', 'You missed the course'],
  crash: ['강한 충돌이 발생했습니다', 'Heavy collision'],
  fast: ['제한 속도를 크게 초과했습니다', 'Too far over the speed limit'],
  stop: ['자동 정차에 실패했습니다', 'Missed the automatic stop'],
  score: ['60점 미만입니다. 처음부터 다시 도전하세요', 'Below 60 points. Retry the full course'],
};
const surfaces = {
  course: ['기본 코스', 'Course'],
  asphalt: ['아스팔트', 'Asphalt'],
  cobblestone: ['자갈', 'Cobblestone'],
  trolley_rail: ['선로', 'Rails'],
};

interface Props {
  actions: SchoolActions;
  issue: SaveIssue;
  test: Readonly<SkillsTest>;
  v: Readonly<VehicleSnapshot>;
  mousePosition: number;
  practice: boolean;
  settings: DriverSettings;
  vehicles: readonly VehicleId[];
  surface: PracticeSurface;
  intro: boolean;
  paused: boolean;
  change(name: string, value: string): void;
  begin(): void;
  retry(): void;
  toggle(): void;
}
export function CenterHud({
  actions,
  issue,
  test,
  v,
  mousePosition,
  practice,
  settings,
  vehicles,
  surface,
  intro,
  paused,
  change,
  begin,
  retry,
  toggle,
}: Props) {
  const en = settings.language === 'en' ? 1 : 0;
  const t = (ko: string, english: string) => (en ? english : ko);
  const name = practice ? t('자유 연습', 'Practice') : t('기능 시험', 'Skills test');
  const free = test.subject === 'free';
  const section = guide[test.section];
  const target = test.gate;
  const dx = v.position.x - target.x,
    dz = v.position.z - target.z;
  const angle = yawFromQuat(v.rotation) - Math.atan2(dx, dz);
  const modal = intro || paused || test.fault || test.done;
  const instruction = free
    ? t('자유롭게 주행하세요', 'Explore the circuit')
    : test.aligning
      ? t('자동 정차 중', 'Stopping automatically')
      : section[2 + en];
  const metrics = (
    <div class="dc-stats">
      <span>
        0–50 <b>{test.acceleration ? test.acceleration.toFixed(2) + ' s' : '—'}</b>
      </span>
      <span>
        {t('제동', 'Braking')} <b>{test.braking ? test.braking.toFixed(1) + ' m' : '—'}</b>
      </span>
      <span>
        {t('최고', 'Peak')} <b>{Math.round(test.topSpeed)} km/h</b>
      </span>
      <span>{test.elapsed.toFixed(1)} s</span>
    </div>
  );
  return (
    <main class="dc" data-section={test.section}>
      <header>
        <div class="dc-card dc-guide">
          {!free && <strong style={{ transform: 'rotate(' + angle + 'rad)' }}>↑</strong>}
          <div>
            <small>
              {name} ·{' '}
              {free
                ? VEHICLE_PRESETS[v.presetId].name
                : sections.indexOf(test.section) + 1 + ' / 7  ' + section[en]}
            </small>
            <div>{instruction}</div>
          </div>
          {!free && <b>{Math.round(Math.hypot(dx, dz))} m</b>}
        </div>
        <div class="dc-actions">
          <button onClick={retry}>{t('재시작', 'Retry')} · R</button>
          <button onClick={toggle}>{t('메뉴', 'Menu')} · P</button>
        </div>
      </header>
      <footer>
        <div class="dc-card">
          {practice ? (
            metrics
          ) : (
            <>
              <small>{t('현재 점수', 'Score')}</small>
              <b>{Math.max(0, test.score)} / 100</b>
            </>
          )}
        </div>
        {!modal && settings.scheme === 'mouse_steer' && (
          <SteeringGauge
            language={settings.language}
            mousePosition={mousePosition}
            frontWheelRad={v.wheels[0].steerAngleRad}
          />
        )}
        <DriveMeter
          kind="dc-speed"
          source={v}
          language={settings.language}
          warning={!free && v.speedKmh > test.limit}
        >
          <div class="dc-tires">
            <TireStatus cue={v.tireCue} language={settings.language} />
          </div>
          <small>
            {v.drivingMode} ·{' '}
            {
              surfaces[
                v.dominantSurface === 'cobblestone' || v.dominantSurface === 'trolley_rail'
                  ? v.dominantSurface
                  : 'asphalt'
              ][en]
            }
          </small>
          {!free && (
            <span>
              {t('제한', 'Limit')} {test.limit}
            </span>
          )}
        </DriveMeter>
      </footer>
      {modal && (
        <div class="dc-back">
          <section role="dialog" class="dc-card dc-panel">
            <small>
              {t('드라이빙 센터', 'Driving center')} / {VEHICLE_PRESETS[v.presetId].name} ·{' '}
              {v.drivingMode}
            </small>
            <h1>
              {test.fault
                ? faults[test.fault][en]
                : test.done
                  ? (practice
                      ? t('연습 완료', 'Practice complete')
                      : t('기능 합격', 'Skills passed')) +
                    ' · ' +
                    grade(test.score) +
                    ' ' +
                    test.score
                  : paused
                    ? t('일시정지', 'Paused')
                    : name}
            </h1>
            {practice && intro && (
              <p class="dc-license">
                {t('영업 면허', 'Driver license')} ·{' '}
                {actions.license === 'issued'
                  ? t('면허 보유', 'Licensed')
                  : actions.license === 'skills'
                    ? t('기능 합격 · 다음은 도로주행 시험', 'Skills passed · Next up, road test')
                    : t(
                        '기능 시험 1 / 2 · 도로주행 시험 2 / 2',
                        'Skills test 1 / 2 · Road test 2 / 2',
                      )}
              </p>
            )}
            {intro && (
              <p>
                {settings.scheme === 'mouse_steer'
                  ? t(
                      'W로 가속하고 S로 제동하세요. 마우스를 움직이거나 도로를 드래그해 조향하세요. 좌우 움직임을 멈추면 핸들이 돌아오고, 반대로 살짝 움직이면 더 빨리 돌아옵니다. 시간 제한은 없습니다.',
                      'Use W to accelerate and S to brake. Move the mouse or drag on the road to steer. Stop moving sideways to center the wheel, or nudge back to center it faster. No time limit.',
                    )
                  : t(
                      'W로 가속하고 S로 제동하세요. A와 D로 조향합니다. 시간 제한은 없습니다.',
                      'Use W to accelerate, S to brake and A/D to steer. No time limit.',
                    )}
              </p>
            )}
            {intro && !practice && (
              <p>
                {t(
                  '일곱 과목의 초록색 관문을 순서대로 통과하고 60점 이상 받으세요. 노란 구역에서는 감속하세요.',
                  'Clear all seven sections in order with at least 60 points. Slow for yellow boxes.',
                )}
              </p>
            )}
            {test.fault && (
              <p>
                {instruction}
                {test.retries > 0 && (
                  <>
                    <br />
                    {test.fault === 'slow'
                      ? t(
                          'W를 누른 채 50 km/h에 도달하면 가속 키를 놓으세요.',
                          'Hold W until you reach 50 km/h, then lift.',
                        )
                      : test.section === 'brake'
                        ? t(
                            '50 km/h로 접근해 노란 구역 직전부터 S를 길게 누르세요.',
                            'Approach at 50 km/h and hold S just before the yellow box.',
                          )
                        : test.section === 'platform'
                          ? t(
                              '중앙선을 따라 직진하며 20 km/h까지 감속하세요.',
                              'Follow the center line and slow to 20 km/h.',
                            )
                          : t(
                              '관문 20m 전부터 가속 키를 놓고 S를 짧게 누르세요.',
                              'Lift 20 m before the gate and tap S.',
                            )}
                  </>
                )}
              </p>
            )}
            {!intro && metrics}
            {test.passed && !practice && <ExamNotice issue={issue} en={!!en} />}
            {practice && (
              <div class="dc-grid">
                <label>
                  {t('차량', 'Vehicle')}
                  <select
                    value={v.presetId}
                    onChange={(e) => change('vehicle', e.currentTarget.value)}
                  >
                    {vehicles.map((id) => (
                      <option value={id}>{VEHICLE_PRESETS[id].name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('주행 모드', 'Mode')}
                  <select
                    value={v.drivingMode}
                    onChange={(e) => change('mode', e.currentTarget.value)}
                  >
                    {DRIVING_MODE_ORDER.map((m) => (
                      <option>{m}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('노면', 'Surface')}
                  <select
                    value={surface}
                    onChange={(e) => change('surface', e.currentTarget.value)}
                  >
                    {Object.entries(surfaces).map(([s, n]) => (
                      <option value={s}>{n[en]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('과목', 'Exercise')}
                  <select
                    value={test.subject}
                    onChange={(e) => change('subject', e.currentTarget.value)}
                  >
                    <option value="free">{t('자유 주행', 'Free drive')}</option>
                    <option value="all">{t('전체 코스', 'Full course')}</option>
                    {sections.map((s) => (
                      <option value={s}>{guide[s][en]}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <div class="dc-actions">
              {test.passed && !practice && (
                <button class="dc-main" onClick={() => actions.go('road')}>
                  {t('도로주행 시험', 'Road test')}
                </button>
              )}
              <button
                class={test.passed && !practice ? '' : 'dc-main'}
                onClick={intro ? begin : paused ? toggle : retry}
              >
                {intro
                  ? t('바로 시작 · Enter', 'Go · Enter')
                  : paused
                    ? t('계속', 'Resume')
                    : t('재도전 · R', 'Retry · R')}
              </button>
              {paused && <button onClick={retry}>{t('재시작', 'Restart')}</button>}
              {practice && actions.license !== 'learner' && (
                <button onClick={() => actions.go('road')}>{t('도로주행', 'Road test')}</button>
              )}
              <button onClick={() => actions.go(practice ? 'skills' : 'practice')}>
                {practice ? t('기능 시험', 'Skills test') : t('연습', 'Practice')}
              </button>
              <button onClick={() => actions.go('home')}>
                {actions.pausedShift
                  ? t('운행으로 복귀', 'Return to shift')
                  : t('첫 화면', 'Main menu')}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
