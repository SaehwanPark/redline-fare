import { DriveMeter } from './hud/DriveMeter';
import { SteeringGauge } from './hud/SteeringGauge';
import { TireStatus } from './hud/TireStatus';
import { ExamNotice } from './hud/ExamNotice';
import type { SchoolActions } from './driving-school';
import type { SaveIssue } from './shared/phase2-types';
import { render } from 'preact';
import { runCenter } from './center-session';
import { RoadExam, roadDistance, checkpoints, type RoadFault } from './core/road-exam';
import { grade } from './core/skills-test';
import { RendererController } from './renderer';
import type { DriverSettings } from './shared/driver-settings';
import { evaluateSignalAspect } from './shared/road-graph';

const errors: Record<RoadFault, [string, string]> = {
  collision: ['강한 충돌', 'Heavy collision'],
  speed: ['위험한 과속', 'Dangerous speed'],
  route: ['필수 경로 이탈', 'Missed a checkpoint'],
  score: ['60점 미만 · 처음부터 재도전', 'Below 60 · Repeat the route'],
  stop: ['정차 구역을 지나쳤습니다', 'Missed the stop'],
};
const arrows = { left: '←', right: '→', straight: '↑', uturn: '↶', arrive: '◆' };

export async function openRoad(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  actions: SchoolActions,
) {
  const exam = await RoadExam.create();
  const { city } = exam;
  const renderer = await RendererController.create(
    canvas,
    city.sim.layout,
    city.sim.getPreset(),
    city.roadGraph,
  );
  const scene = {
    npcs: city.syncNpcRenderBuffer(),
    guidePoints: city.navigation.getGuidePoints(),
    curbZone: city.getCurbZoneVisual(),
    troubles: city.traffic.getActiveTroubles(),
    timeOfDay: 'midday' as const,
    nav3dEnabled: settings.guide,
  };
  const en = settings.language === 'en';
  const t = (ko: string, english: string) => (en ? english : ko);
  function instructions() {
    if (exam.passed)
      return t(
        '시험관 하차 완료 · 영업 기록은 유지됩니다.',
        'Examiner dropped off. Your shift record is unchanged.',
      );
    if (exam.fault === 'score')
      return t(
        '재도전하면 시험관 승차부터 다시 시작합니다.',
        'Retry the full route, starting with the examiner pickup.',
      );
    if (!exam.onboard)
      return t(
        '파란 구역에서 시험관을 태우세요. 신호와 차간거리를 지키며 안내를 따라가세요. 대기 시간은 감점하지 않습니다.',
        'Pick up the examiner in the blue zone. Follow the route, obey signals and leave space. Waiting costs no points.',
      );
    if (exam.fault)
      return exam.count
        ? t(
            `시험관은 탑승 중입니다. 재도전하면 ${exam.count}번째 경유지에서 이어집니다.`,
            `Retry from checkpoint ${exam.count} with the examiner on board.`,
          )
        : t(
            '재도전하면 시험관을 태운 채 승차 지점에서 이어집니다.',
            'Retry from the pickup point with the examiner on board.',
          );
    return t(
      '시험관이 탑승했습니다. 경유지를 순서대로 지나 목적지에 정차하세요.',
      'The examiner is on board. Follow the checkpoints in order and stop at the destination.',
    );
  }
  let introduced = false;
  function accept() {
    exam.accept();
    if (exam.accepted && !introduced) {
      renderer.beginLaunch(city.getVehicleSnapshot());
      introduced = true;
    }
    session.input.clearKeys();
    session.input.requestPointerLockIfNeeded();
  }
  let issue: SaveIssue = null;
  let recorded = false;
  function draw(paused: boolean) {
    if (exam.passed && !recorded) {
      recorded = true;
      issue = actions.complete('road');
    }
    const v = city.getVehicleSnapshot(),
      nav = city.navigation.getSnapshot();
    const edge = city.roadGraph.edges[nav.currentEdgeIndex]!;
    const node = city.roadGraph.nodes[edge.toNodeIndex]!;
    const left = (node.x - v.position.x) * edge.dirX + (node.z - v.position.z) * edge.dirZ;
    const stop =
      node.hasSignal &&
      left > 8 &&
      left < 40 &&
      evaluateSignalAspect(node, edge, v.simTimeSec) !== 'green';
    const stopping = city.dispatch.isAutoStopping();
    const arrive = nav.nextTurn === 'arrive';
    const label = !exam.onboard
      ? t('시험관 승차', 'Pick up examiner')
      : exam.count === checkpoints.length
        ? t('시험관 하차', 'Drop off examiner')
        : t('경유지', 'Checkpoints') + ' ' + exam.count + ' / ' + checkpoints.length;
    const advice = stopping
      ? t('자동 정차 중', 'Stopping automatically')
      : exam.tooClose
        ? t('앞차와 간격을 두세요', 'Leave more space')
        : stop
          ? t('신호 대기', 'Wait for green')
          : exam.returning
            ? t('경유지로 복귀', 'Rejoin route') + ' · ' + checkpoints[exam.count]?.name
            : arrive
              ? t('30 km/h 이하로 진입', 'Enter at 30 km/h or less')
              : nav.nextStreetName || nav.currentStreetName;
    const modal = !exam.accepted || paused || exam.fault || exam.passed;
    render(
      <main class="dc" data-road={city.dispatch.getPhase()}>
        <header>
          <div class="dc-card dc-guide">
            <strong>{arrows[nav.nextTurn]}</strong>
            <div>
              <small>
                {label} · {nav.currentStreetName}
              </small>
              <div>{advice}</div>
            </div>
            <b>{Math.round(arrive ? nav.distanceRemainingM : nav.nextTurnDistanceM)} m</b>
          </div>
          <div class="dc-actions">
            <button onClick={session.restart}>{t('재시작', 'Retry')} · R</button>
            <button onClick={session.toggle}>{t('메뉴', 'Menu')} · P</button>
          </div>
        </header>
        <footer>
          <div class="dc-card">
            <small>{t('도로주행', 'Road test')}</small>
            {Math.max(0, exam.score)} / 100
          </div>
          {!modal && settings.scheme === 'mouse_steer' && (
            <SteeringGauge
              language={settings.language}
              mousePosition={session.input.mousePosition}
              frontWheelRad={v.wheels[0].steerAngleRad}
            />
          )}
          <DriveMeter
            kind="dc-speed"
            source={v}
            language={settings.language}
            warning={exam.speeding}
          >
            <div class="dc-tires">
              <TireStatus cue={v.tireCue} language={settings.language} />
            </div>
            <small>{nav.currentStreetName}</small>
            <span>
              {t('제한', 'Limit')} {exam.limit}
            </span>
          </DriveMeter>
        </footer>
        {modal && (
          <div class="dc-back">
            <section class="dc-panel dc-card" role="dialog">
              <small>
                {t('도로주행', 'Road test')} · Philadelphia · {Math.round(roadDistance)} m
              </small>
              <h1>
                {!exam.accepted
                  ? t('시험관 호출', 'Examiner request')
                  : exam.fault
                    ? errors[exam.fault][en ? 1 : 0]
                    : exam.passed
                      ? t('도로주행 합격', 'Road test passed') +
                        ' · ' +
                        grade(exam.score) +
                        ' ' +
                        exam.score
                      : t('일시정지', 'Paused')}
              </h1>
              <p>Kimmel Center → Market West Towers</p>
              <p>{instructions()}</p>
              {exam.passed && (
                <>
                  <h2>
                    {actions.license === 'issued'
                      ? t('영업 면허 유지', 'Driver license retained')
                      : t('영업 면허 발급 완료', 'Driver license issued')}
                  </h2>
                  <ExamNotice issue={issue} en={en} />
                </>
              )}
              <div class="dc-actions">
                {exam.passed && !actions.pausedShift && (
                  <button class="dc-main" onClick={() => actions.go('shift')}>
                    {t('운행 시작', 'Start shift')}
                  </button>
                )}
                {!exam.accepted ? (
                  <button class="dc-main" onClick={accept}>
                    {t('수락', 'Accept')} · F
                  </button>
                ) : paused ? (
                  <button class="dc-main" onClick={session.toggle}>
                    {t('계속', 'Resume')}
                  </button>
                ) : (
                  <button onClick={session.restart}>{t('재도전', 'Retry')} · R</button>
                )}
                <button onClick={() => actions.go('home')}>
                  {actions.pausedShift
                    ? t('운행으로 복귀', 'Return to shift')
                    : t('첫 화면', 'Main menu')}
                </button>
              </div>
            </section>
          </div>
        )}
      </main>,
      hud,
    );
  }
  const session = runCenter(settings, {
    sim: city.sim,
    renderer,
    draw,
    step: (raw) => exam.step(raw),
    blocked: () => !exam.accepted || !!exam.fault || exam.passed,
    menu: (e) => {
      if (exam.accepted) return false;
      if (e.code === 'KeyF' && !e.repeat) accept();
      return true;
    },
    restart: () => exam.restart(),
    city: () => {
      scene.npcs = city.syncNpcRenderBuffer();
      scene.curbZone = city.getCurbZoneVisual();
      scene.guidePoints = city.navigation.getGuidePoints();
      return scene;
    },
  });
  draw(false);
  return session;
}
