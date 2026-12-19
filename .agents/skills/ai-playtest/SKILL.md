---
name: ai-playtest
description: >-
  헤드리스 시뮬레이션/MCP 서버(개발 전용) 또는 개발용 실브라우저 브리지를 통해 Philly Fare를 AI 테스트 플레이어로
  자동 주행·검증하고, 물리 이상·교착·자동 정차·내비 재탐색·승객/경제 밸런스·맵 도달성·UX 회귀 리포트를 작성할 때 사용한다.
  물리 수식/튜닝 파라미터 수정은 simcade-physics-tuning, 교통/A* 구현은 traffic-nav-system,
  정적 코드/모듈 경계 감사는 phase-gate-audit을 사용한다.
---

# AI Test Player (`ai-playtest`)

*Philly Fare*를 사람 플레이어에 앞서 반복 주행하며 결정론적 불변식, 회귀, 교착, 밸런스, 도달성 문제를 증거 기반으로 찾아낸다.

## 현재 상태 가드

- Phase 0~1 스캐폴딩 전에는 헤드리스 러너와 MCP 서버가 아직 없다.
- 대상 러너/MCP 도구가 존재하지 않으면 가짜 주행 결과를 만들지 말고 즉시 `Blocked (미구현)`으로 보고한다. 러너/MCP 구현 자체가 요청된 경우에만 [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §1.2 계약을 따른다.

## SSOT 참조

- 헤드리스/MCP 인터페이스·프로덕션 격리: [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §1.2
- 단계별 AI 테스트 게이트·리스크 대응: [`docs/roadmap.md`](../../../docs/roadmap.md) §1, §2, §3
- 승객 티어·물리·자동 정차·교통·검증 역할 분리: [`docs/project-proposal.md`](../../../docs/project-proposal.md) §2~§4, §6~§7, §9
- HUD/시인성/복구 동선 기준: [`docs/guides/interface-design.md`](../../../docs/guides/interface-design.md)

## 실행 모드 선택

1. **Headless Sim / MCP (기본):** 브라우저 없이 Node.js에서 120Hz 고정 타임스텝 + 싱글스레드 Rapier WASM으로 구동한다. 도구 계약(`reset`, `step`, `get_snapshot`, `get_events`, `load_preset`, `capture_replay`, Phase 2+ `list_scenarios`/`spawn_call`/`trigger_trouble`)을 사용해 빠른 배속으로 물리·교통·루프·소크(Soak) 스위프를 수행한다.
2. **Dev Browser Bridge (선택):** Playwright/CDP 등 개발 전용 브라우저 브리지가 있을 때만 사용한다. 드로우 콜(≤100), DRS 동작, 주야/노을 명도 대비, DOM HUD 가독성, 3D 쉐브론/커브 존 시인성, Pointer Lock 해제·일시정지, 리스폰/세이브/크레딧 모달 접근성을 확인한다.

## 테스트 스위트 (플레이어 성향별)

요청된 Phase와 변경 범위에 해당하는 스위트만 실행한다.

- **물리·노면 안전성 (Phase 1+):** 직선 가감속, 풀브레이킹, 정속 코너링, `asphalt`/`cobblestone`/`trolley_rail` 노면 전환, 연석 충돌 전복 방지, FF/FR/AWD/RR 프리셋 비교. 감시 지표: `NaN`/`Infinity`, 비정상 속도 폭주, 전복 각도 지속, 회복 불가능한 스핀.
- **승객 티어·자동 정차 (Phase 2+):**
  - *일반/VIP:* 저 G-force·무충돌 주행 및 *Smooth Stop* 팁 보너스·별점 유지.
  - *지각 임박:* ETA 내 도착·*Skid Stop*·경미한 페널티 완화.
  - *스릴/심야:* `Sport`/`Drift` 모드 드리프트·위험 배율·*Stylish Stop*.
  - *공통:* 커브 존 진입 정렬(0.5~0.7초), 비상등 이벤트, 가속 키(`W`) 즉시 딜레이 캔슬.
- **교통·내비·트러블 (Phase 2+):** 경로 이탈 시 유턴(180°) 강요 없는 대안 재탐색, 히스테리시스(15~20m/0.8~1초 쿨다운) 깜빡임 방지, NPC 1.5~2초 사전 예고, 신호 대기 외 8~10초 교착 해제, 정차 중 추돌 페널티 면제, 랜덤 트러블 스폰 및 스마트 우회 보너스.
- **전 구역 소크·경제 밸런스 (Phase 3+):** 4대 구역×4시간대×차종/튜닝 조합 대량 호출. 감시 지표: 도달 불가 호출, 3×3 청크 경계 누락·끼임·낙하, 영구 교착, 스타터→엔드게임 경제/ETA 극단 편차.
- **브라우저 UX/성능 스모크 (Phase 4~5, 실브라우저 전용):** 드로우 콜/DRS, 야간·노을 대비, 인트로 콜, 리스폰(끼임 탈출), 세이브 내보내기/불러오기, 크레딧 모달.

## 실행 절차

1. **범위·시드 고정:** 목표 Phase, 실행 모드, 시나리오, 결정론적 시드(`seed`), 차량/튜닝 프리셋, 시간대를 먼저 고정한다.
2. **연결·상태 확인:** MCP 서버/브라우저 브리지 응답과 현재 코드/프리셋 상태를 확인한다. (미구현·연결 실패 시 즉시 중단하고 원인을 보고한다.)
3. **요약 중심 실행:** 컨텍스트 낭비를 막기 위해 매 틱 원시 상태를 덤프하지 않는다. 기동 단위(수십~수백 틱)로 `step`을 호출하고 **요약 스냅샷과 핵심 이벤트**만 수집한다.
4. **이상 현상 재현·증거 보존:** 실패·이상치가 나오면 `capture_replay`(또는 동일 `seed` + 프리셋 + 입력 로그)로 최소 1회 재현을 확인하고 재현 키를 남긴다.
5. **역할 경계 준수:** 테스트 플레이어는 기본적으로 프로덕션 코드나 물리 프리셋을 무단 수정하지 않는다. 수정이 별도로 요청된 경우에만 해당 도메인 스킬을 적용한다.
6. **판정 분리:** 시뮬레이션 불변식·회귀·밸런스는 `Pass`/`Fail`로 판정하고, 주관적 '손맛'·재미·색감·오디오 체감은 반드시 `Human Check`로 남긴다.

## 리포트 형식

- **실행 메타:** 모드, Phase, 시드, 차량/프리셋, 시간대, 실행 틱(가상 주행 시간)
- **스위트 결과 표:** 시나리오명 | 상태(`Pass` / `Fail` / `Human Check` / `Blocked`) | 핵심 관측 지표
- **발견 이슈 (심각도 순 `Blocker` / `Major` / `Minor`):** 재현 절차(`seed`·프리셋·입력 요약), 기대값 vs 관측값, 의심 모듈 경계
- **밸런스 & 사람 주행 확인 포인트:** 수치로 드러난 편차와 사람이 Tweakpane/실브라우저에서 직접 확인할 항목
