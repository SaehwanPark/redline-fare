import { penaltyText } from './penalty';
import type { ContestPanels } from './BattleHud';
import { focusPrimary } from './circuit-focus';
import { LapAward, legendNames } from './LegendChallenge';
import { ghostChoice, targetCar } from '../shared/circuit/challenge';
import { legends, records } from '../shared/circuit/legends';
import { Icon } from './Icons';
import { Sectors, LapTable, SplitNotice } from './LapFeedback';
import type { CornerGuide } from '../shared/circuit/guide';
import type { PracticeTimer } from '../shared/circuit/practice';
import { PracticeResult } from './PracticeResult';
import type { VehicleSnapshot } from '../shared/types';
import type { DriverSettings } from '../shared/driver-settings';
import { formatTime, type Fault, type LapClock } from '../shared/circuit/timing';
import { courses, type Setup } from '../shared/circuit/setup';
import { CourseMap } from './CircuitMenu';
import { SteeringGauge } from './SteeringGauge';
import { TireStatus } from './TireStatus';

interface Props {
  contest?: ContestPanels | undefined;
  setup: Setup;
  practice: PracticeTimer | null;
  guide: Readonly<CornerGuide>;
  referenceTime: number | undefined;
  ghostReady: boolean;
  ghostFailed: boolean;
  retryGhost: () => void;
  ghostUnsaved: boolean;
  toggleGhost: () => void;
  toggleView: () => void;
  toggleGuide: () => void;
  toggleMute: () => void;
  enableAudio: (() => void) | undefined;
  muted: boolean;
  previous: PracticeTimer | null;
  attackNow: () => void;
  settings: DriverSettings;
  clock: LapClock;
  v: Readonly<VehicleSnapshot>;
  paused: boolean;
  idle: boolean;
  gamepad: boolean;
  unsaved: boolean;
  backup: boolean | null | undefined;
  mouse: number;
  toggle: () => void;
  recover: () => void;
  restart: () => void;
  leave: () => void;
}
export function CircuitHud({
  contest,
  setup,
  practice,
  guide,
  referenceTime,
  ghostReady,
  ghostFailed,
  retryGhost,
  ghostUnsaved,
  toggleGhost,
  toggleView,
  toggleGuide,
  toggleMute,
  enableAudio,
  muted,
  previous,
  attackNow,
  settings,
  clock: c,
  v,
  paused,
  idle,
  gamepad,
  unsaved,
  backup,
  mouse,
  toggle,
  recover,
  restart,
  leave,
}: Props) {
  const en = settings.language === 'en',
    t = (ko: string, eng: string) => (en ? eng : ko);
  const faults: Record<Fault, string> = {
    outside: t('네 바퀴 이탈', 'All wheels out'),
    reverse: t('역주행', 'Wrong way'),
    shortcut: t('게이트 누락', 'Missed gate'),
    height: t('코스 높이 이탈', 'Off course'),
    recovery: t('차량 복구', 'Recovery'),
  };
  const { loc, track } = c;
  const delta = c.delta;
  const recent = c.last > 0 && v.tick - c.lastTick < 720;
  const course = courses.find((s) => s.id === setup.id)!;
  let next = track.landmarks.find(([_, i]) => track.points[i]!.s > loc.s);
  next ??= track.landmarks[0]!;
  const remaining = (track.length + track.points[next[1]]!.s - loc.s) % track.length;
  const attack = setup.attack;
  const live = setup.live && !attack && !practice;
  const fixed = setup.group === 'legends',
    target = targetCar(setup);
  const mode = v.drivingMode;
  const source = ghostChoice(setup);
  const ghostLabel =
    source === 'ai'
      ? t('게임 AI', 'Game AI')
      : source === 'personal'
        ? t('개인 최고', 'Best')
        : t('끄기', 'Off');
  const hint = idle
    ? t('W / ↑ 가속  S / ↓ 제동  A · D 조향', 'W / ↑ Throttle  S / ↓ Brake  A · D Steer')
    : null;
  return (
    <div class="ct-live">
      <div class="ct-hud ct-clock">
        {contest ? (
          contest.status
        ) : (
          <>
            <small>
              {course.name} ·
              {attack
                ? c.lap
                  ? 'LAP ' + String(c.lap).padStart(2, '0')
                  : t('준비 주행', 'Out lap')
                : practice
                  ? t('구간 연습', 'Practice')
                  : live
                    ? t('AI와 함께 주행', 'Drive with AI')
                    : t('자유 주행', 'Free drive')}
            </small>
            {practice && (
              <>
                <strong>{formatTime(practice.elapsed)}</strong>
                <div class="ct-best">{practice.section.name}</div>
                {practice.started && (
                  <small>
                    {t('진입', 'Entry')} {Math.round(practice.entry)} · {t('최저', 'Min')}{' '}
                    {Math.round(practice.minimum)}
                  </small>
                )}
              </>
            )}
            {attack && (
              <>
                <strong>{formatTime(c.elapsed)}</strong>
                <div class="ct-best">
                  <small>{t('개인 최고', 'Best')}</small>
                  {formatTime(c.best?.time ?? Infinity)}
                </div>
                {target && (
                  <>
                    <div class="ct-best ct-historic">
                      <small>{t('실차 기록', 'Real record')}</small>
                      {formatTime(records[target])}
                    </div>
                    {c.best && <LapAward car={target} seconds={c.best.time} en={en} />}
                  </>
                )}
                <Sectors clock={c} />
                {c.sector > 0 && (
                  <div class="ct-best">
                    <small>
                      {t('누적 구간', 'Split')} {c.sector}
                    </small>
                    {formatTime(c.split)}
                  </div>
                )}
                {delta !== null && (
                  <b class={delta > 0 ? 'ct-loss' : 'ct-gain'}>
                    Δ {delta > 0 ? '+' : ''}
                    {delta.toFixed(3)}
                  </b>
                )}
              </>
            )}
            {attack && source !== 'off' && (
              <small class="ct-ghost-source" role="status">
                {ghostFailed
                  ? t('AI 고스트 불러오기 실패', 'AI ghost unavailable')
                  : source === 'ai' && referenceTime !== undefined
                    ? ghostReady
                      ? (fixed ? ghostLabel : t('순정 AI', 'Stock AI') + ' · Comfort') +
                        ' · ' +
                        formatTime(referenceTime)
                      : t('게임 AI 준비 중…', 'Loading game AI…')
                    : ghostReady
                      ? t('개인 최고 고스트', 'Personal ghost')
                      : c.best
                        ? t('개인 고스트 없음', 'Personal ghost unavailable')
                        : t('첫 유효 랩부터 표시', 'After a valid lap')}
              </small>
            )}
            {backup !== undefined && (
              <small role="alert">
                {backup === null
                  ? t('보조 저장 중…', 'Saving backup…')
                  : backup
                    ? t('기록은 보조 저장소에 저장됨', 'Lap saved to backup')
                    : t('기록 저장 실패 · 이번 주행만 유지', 'Lap not saved · session only')}
              </small>
            )}
            {attack && ghostUnsaved && !unsaved && backup !== false && (
              <small>{t('고스트 저장 불가', 'Ghost not saved')}</small>
            )}
          </>
        )}
        {v.penalty && <b class="ct-loss">{penaltyText(v, en)}</b>}
        {unsaved && (
          <small role="alert">
            {fixed
              ? t('서킷 설정 저장 실패', 'Setup not saved')
              : t('저장 불가 · 이번 주행에만 유지', 'Storage unavailable · session only')}
          </small>
        )}
      </div>
      <div class="ct-buttons" inert={paused || !!practice?.done || !!contest?.over}>
        <div class="ct-tools">
          {ghostFailed && (
            <button class="ct-retry" onClick={retryGhost}>
              {t('AI 재시도', 'Retry AI')}
            </button>
          )}
          {enableAudio ? (
            <button
              key="enable"
              class="ct-sound ct-enable"
              onMouseDown={(event) => event.stopPropagation()}
              onClick={enableAudio}
            >
              <Icon name="muted" />
              {t('클릭해 소리 켜기', 'Click for sound')}
            </button>
          ) : (
            <button
              class="ct-sound"
              title={muted ? t('소리 켜기', 'Unmute') : t('음소거', 'Mute')}
              aria-pressed={muted}
              aria-keyshortcuts="M"
              onClick={toggleMute}
            >
              <Icon name={muted ? 'muted' : 'audio'} />
              {gamepad ? 'RS' : 'M'}
            </button>
          )}
          <button
            class="ct-nav"
            title={t('코너 안내', 'Corner guide')}
            aria-pressed={guide.enabled}
            aria-keyshortcuts="N"
            onClick={toggleGuide}
          >
            <Icon name="right" />
            {gamepad ? 'RB' : 'N'}
          </button>
          <button
            class="ct-view"
            onClick={toggleView}
            aria-pressed={setup.hood}
            aria-keyshortcuts="V"
            title={t('보닛 시점', 'Hood camera')}
          >
            <svg aria-hidden="true" viewBox="0 0 20 16" width="16" height="14">
              <path
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                d="M2 4h4l2-2h4l2 2h4v10H2z"
              />
              <circle cx="10" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="1.6" />
            </svg>
            {gamepad ? 'LB' : 'V'}
          </button>
        </div>
        {attack && (
          <button
            class="ct-ghost"
            aria-label={t('고스트 전환', 'Cycle ghost') + ' · ' + ghostLabel}
            aria-pressed={source !== 'off'}
            onClick={toggleGhost}
            title={t('고스트 전환', 'Cycle ghost') + ' · ' + ghostLabel}
          >
            {ghostLabel} {gamepad ? 'X' : 'G'}
          </button>
        )}
        {!contest && (
          <button onClick={recover}>
            {practice || live ? t('재시작', 'Retry') : t('복구', 'Recover')} {gamepad ? 'Y' : 'R'}
          </button>
        )}
        <button aria-label={t('일시정지', 'Pause')} onClick={toggle}>
          Ⅱ {gamepad ? 'Start' : 'Esc'}
        </button>
      </div>
      <div class="ct-banner" role="status">
        {contest ? (
          contest.banner
        ) : practice ? (
          <div class={practice.fault ? 'ct-fault' : ''}>
            {practice.fault ? (
              faults[practice.fault] + ' · ' + t('다시 시작 ', 'Retry ') + (gamepad ? 'Y' : 'R')
            ) : (
              <>
                {practice.started ? t('남은 거리', 'To finish') : t('계측 시작까지', 'Timing in')}{' '}
                {Math.max(0, Math.ceil(practice.remaining))} m
              </>
            )}
          </div>
        ) : attack && c.fault ? (
          <div class="ct-fault">
            {faults[c.fault]} · {t('무효 랩', 'Invalid lap')}
            <small>
              {t('다음 출발선에서 다시 계측합니다', 'Timing restarts at the next crossing')}
            </small>
          </div>
        ) : attack && recent ? (
          <div>
            {c.lastFault
              ? t('이전 랩 무효', 'Last lap invalid')
              : c.personal
                ? t('개인 최고 기록', 'Personal best')
                : t('이전 랩', 'Last lap')}{' '}
            {formatTime(c.last)}
            {target && !c.lastFault && <LapAward car={target} seconds={c.last} en={en} />}
          </div>
        ) : attack && !c.lap ? (
          <div>
            {t('출발선까지', 'Flying start in')} {Math.ceil(track.length - loc.s)} m
          </div>
        ) : attack ? (
          <SplitNotice clock={c} />
        ) : null}
      </div>
      <div class="ct-hud ct-mini">
        <CourseMap
          section={contest?.section ?? practice?.section ?? null}
          id={setup.id}
          x={v.position.x}
          z={v.position.z}
        />
        <b>
          {next[0]} {Math.round(remaining)} m
        </b>
        <small>
          {(loc.s / 1000).toFixed(2)} / {(track.length / 1000).toFixed(3)} km
        </small>
      </div>
      <div class="ct-instruments">
        {guide.enabled && guide.direction !== 0 && !idle && !contest?.over && (
          <div class={guide.brake ? 'ct-coach ct-brake' : 'ct-coach'}>
            <svg
              viewBox="0 0 40 40"
              aria-label={guide.direction > 0 ? t('우회전', 'Right') : t('좌회전', 'Left')}
              style={{ transform: guide.direction > 0 ? 'none' : 'scaleX(-1)' }}
            >
              <path
                d="M8 35V23Q8 14 17 14H34M25 5L34 14L25 23"
                fill="none"
                stroke="currentColor"
                stroke-width="5"
                stroke-linejoin="round"
                stroke-linecap="round"
              />
            </svg>
            <div>
              <small>
                {guide.brake ? t('감속', 'Brake') : t('권장', 'Target')} · {guide.distance} m
              </small>
              <b>{guide.targetKmh}</b> km/h
            </div>
          </div>
        )}
        <div class="ct-hud ct-speed">
          <TireStatus language={settings.language} cue={v.tireCue} />
          <small>
            {v.drivetrain} · {mode}
          </small>
          <div>
            <i>{v.gear === -1 ? 'R' : v.gear || 'N'}</i> <strong>{Math.round(v.speedKmh)}</strong>{' '}
            km/h
          </div>
          <div class="ct-revs">
            <div style={{ width: Math.min(100, (v.engineRpm / v.maxRpm) * 100) + '%' }} />
          </div>
        </div>
      </div>
      {hint ? (
        <div class="ct-hint">
          {contest
            ? gamepad
              ? t('RT로 출발', 'RT to start')
              : t('W 또는 ↑로 출발', 'W or ↑ to start')
            : gamepad
              ? t('RT 가속  LT 제동  Y 복구  RB 안내', 'RT Throttle  LT Brake  Y Reset  RB Guide')
              : settings.scheme === 'mouse_steer'
                ? t('W 가속  S 제동  드래그 조향', 'W Throttle  S Brake  Drag to steer')
                : hint}
        </div>
      ) : (
        settings.scheme === 'mouse_steer' && (
          <SteeringGauge
            language={settings.language}
            mousePosition={mouse}
            frontWheelRad={v.steeringAngleRad}
          />
        )
      )}
      {practice?.done && (
        <PracticeResult
          en={en}
          pad={gamepad}
          run={practice}
          previous={previous}
          fault={practice.fault ? faults[practice.fault] : null}
          leave={leave}
          restart={restart}
          attack={attackNow}
        />
      )}
      {contest
        ? contest.dialog
        : paused && (
            <div class="ct-stop">
              <section role="dialog" aria-modal="true" aria-label={t('일시정지', 'Paused')}>
                <small>
                  {course.name} / {fixed ? legendNames[legends.indexOf(setup.legend)] : mode}
                </small>
                <h2>{t('일시정지', 'Paused')}</h2>
                {target && (
                  <div class="ct-podium">
                    <span>
                      {t('실차 기록', 'Real record')} · {formatTime(records[target])}
                    </span>
                    {c.last > 0 && !c.lastFault ? (
                      <>
                        <span>{t('직전', 'Last')}</span>
                        <LapAward car={target} seconds={c.last} en={en} />
                      </>
                    ) : null}
                  </div>
                )}
                {attack && <LapTable clock={c} en={en} />}
                <button class="ct-go" onClick={toggle} ref={focusPrimary}>
                  {t('계속 주행', 'Resume')} <span>{gamepad ? 'B' : 'Esc'}</span>
                </button>
                {practice ? (
                  <>
                    <button onClick={restart}>
                      {t('구간 다시 시작', 'Retry section')} {gamepad ? 'Y' : 'R'}
                    </button>
                    <button onClick={attackNow}>{t('타임 어택으로', 'Time attack')}</button>
                  </>
                ) : (
                  <>
                    {!live && (
                      <button onClick={recover}>
                        {t('가까운 지점으로 복구', 'Recover nearby')} {gamepad ? 'Y' : 'R'}
                      </button>
                    )}
                    <button onClick={restart}>{t('처음부터 다시 시작', 'Restart session')}</button>
                  </>
                )}
                <button onClick={leave}>{t('서킷 선택으로', 'Circuit menu')}</button>
              </section>
            </div>
          )}
    </div>
  );
}
