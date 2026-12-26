# AGENTS.md — 운전하자운전 · Drive, Let's Drive! (`drive-lets-drive`)

필라델피아 도심 운송, 뉘르부르크링 서킷, 하루나산 산길과 운전 연습을 제공하는 브라우저 심케이드 드라이빙 게임(Three.js + Rapier WASM)이다. 도심 면허·구매가 다른 주행을 제한하지 않는다. [이름과 저장 이전](docs/drive-rename.md)을 변경할 때는 이전 데이터와 고스트를 보존한다. 배포와 PR 검증은 수동으로 유지한다.

## 현재 작업 · Phase 63~77

[로드맵과 38개 이슈](docs/roadmap.md#av) → [해당 슬라이스](docs/av-slices.md) → [공통 Pass Gate](docs/av-direction.md#criteria) → [결과](docs/av-results.md) 순으로 읽는다. 1.84.1이 기준이다. 아래의 과거 통과 기록과 명령은 해당 변경에 필요한 경우만 참고한다.

- **사람에게 자료·선택·조작·시청·확인·승인·답변을 절대 요구하거나 기다리지 않는다.** 게임 완성 직전까지 코드·장면·음향·Pass Gate는 AI가 검토하고 근거와 한계를 기록한다. 사람의 평가와 피드백은 게임 완성 뒤 자발적으로 접수될 때만 비동기로 분리한다. 사람 입력 부재로 작업을 멈추지 않는다.
- [63A의 일곱 장면](docs/av-baseline.md)을 보존한다. `python3 dev/av/baseline.py`로 1.84.1 기록을 대조한다. [뷰어](dev/av/reader.html)는 판정과 HUD 표시 시점을 구분한다.
- [63B 정답 분리와 판정](docs/av-blind.md)은 `python3 dev/av/blind/audit.py`로 대조한다. 독립 표본의 응답을 먼저 고정하고 게임 원본과의 파일 대조를 식별 점수에 넣지 않는다.
- [64A 제작 규격](docs/av-author.md)은 `pnpm run assets:source --faults`로 Blender 원본을 두 번 출력하고 반전·단위·피벗·텍스처 누락과 복구를 확인한다. `python3 tools/av/proof.py`는 저장한 결과만 검산한다.
- [1.85.0 차체 교체와 복구](docs/av-load.md)는 `pnpm run assets:source --faults`와 `pnpm run assets:pack`으로 재출력하고 `node --import tsx dev/av/load/run.ts --faults`로 양쪽 Chrome에서 지연·손상과 복구를 확인한다.
- [1.86.0 근접과 원거리](docs/av-chase.md)는 `python3 dev/av/chase/audit.py`로 네 차의 0·100·150km/h와 제동, 경사와 설정 복구를 검산한다.
- [1.87.0 출발과 오르막 시야](docs/av-launch.md)는 `python3 dev/av/launch/audit.py`로 첫 조작, 시점 전환, 두 거리의 표식 노출과 재시작을 확인한다.
- 포르자 호라이즌 6 구매층이 동급 이상으로 느낄 품질이 최우선이다. [av-direction](.agents/skills/av-direction/SKILL.md)을 사용한다. **매 설계·구현·수정 단계마다** 다른 가정에서 독립적으로 두 안을 만들고 같은 조건의 익명·역순 비교로 선택한다. 미달 둘은 새 가정으로 재생성한다.
- 매 단계 우마무스메 실제 장면과 시각 비교하여 열세 없이 한 축 이상 능가할 때까지 개선한다. FH6와도 직접 비교한다. [Blender 제작표](docs/av-production.md)와 [외형 V·음향 S](docs/av-direction.md#identity)를 적용한다. 자동 판정을 사람의 평가로 기록하지 않는다.
- 63~76의 품질 원본에는 하위 스킬의 선제 축소·성능 측정 지침보다 [품질 우선 범위](docs/av-direction.md#checks)가 우선한다. 변경 동작과 복구만 집중 확인한다. 성능 최적화와 예산 판정은 마지막 77에서 한다. 배포 검사를 삭제하지 않는다.

## 완료한 단계와 재현 자료

**도심 출시 기준 · Chrome v1.0.0 · Phase 5 완료**. [검증 기록](docs/validation-1.0.0.md), [로드맵](docs/roadmap.md), [릴리스](https://github.com/SaehwanPark/drive-lets-drive/releases/tag/v1.0.0)를 함께 확인한다. Phase 3 기능 동결을 유지한 채 Phase 4의 시청각 개선과 Phase 5의 출시 작업을 마쳤다.

출시 이후 #20~#28의 동작과 재현 조건은 [주행·설정·언어 개선 검증](docs/quality.md), [화면·성능 비교](docs/visual-comparison.md), [1.9.1 통합 검증](docs/validation-1.9.1.md)을 확인한다. #40~#43의 키보드 조향·교통·기둥 충돌과 1.13.0 통합 결과는 [도심 주행 검증](docs/road-tests.md)에 있다.

[드라이빙 센터와 면허 검증](docs/driving-center.md)에 #50~#60의 접지 측정·연습·시험·면허 이전과 첫 운행 조건, 1.19.0의 저속 접지와 키보드 가속 보정, 1.19.1의 직선 가속과 노면 전환 후 접지 회복, 1.20.0의 코너 재가속과 마우스 복귀를 기록한다.

Phase 6~11의 [솔로 서킷](docs/circuit-driving.md)은 영업과 독립된 주행 모드다. [검증 기록](docs/circuit-validation.md)에 세 코스의 계측·연습·고스트, [자료 대조](docs/circuit-sources.md)에 원자료와 역사 복원의 범위, 상업 출시 전에 확인할 사항을 기록한다. 1.25.0의 [코너 탈출과 제동 조정](docs/circuit-tuning.md)은 서킷에만 적용한다. 물리 버전이 다른 기록과 고스트는 섞지 않는다. [1.25.0 통합 검증](docs/circuit-release.md)에서 입력별 장거리 주행, 기록 호환성, 주야간과 두 해상도의 프레임 간격, 도심 회귀를 확인한다.

[주행 화면 개선 계획](docs/artwork.md)의 단계별 선행 조건을 따른다. [1.26.0 최초 기준선](docs/art-baseline.md)과 [1.27.0의 차량과 접지](docs/art-vehicles.md)는 같은 입력의 정지 화면과 물리 기록을 대조한다. Phase 14부터 [방호벽 수정 후 1.27.1의 물리 3](docs/art-rails.md)을 적용했다. [1.28.0의 노면·서킷 환경](docs/art-circuits.md)에서 보이는 면과 접촉면, 제동판 시야와 원경 전환을 대조한다. [1.29.0의 도심](docs/art-city.md)에서 점포 반복, 거리명과 표식의 가림, 소품의 충돌과 파손·복구 및 교통·운송 회귀를 확인한다. [1.30.0의 빛과 카메라](docs/art-light.md)에서 같은 조명과 시점으로 비교한 뒤 통합한 10장면, 주야간과 동적 해상도, 승차·서킷 안내를 확인한다. [강변과 교량](docs/art-waterfront.md)에서 1.31.0의 도심 충돌체와 재시작을 검증했다. 서킷 물리 3을 유지한다. [1.32.0 도로와 신호](docs/art-streets.md)는 교차로·선로·표식의 위치와 마모, 원거리 안내를 검사한다. [1.33.0 승하차](docs/art-braking.md)는 정렬 시간과 바퀴 이동량을 확인한다. 도심 합류와 파크웨이의 화면 비교에는 정차한 상태에서 시작하는 공통 입력을 사용한다. [1.34.0 시계탑과 상층 창](docs/art-depth.md)은 시각별 시계 바늘과 현관 조명, 길 건너 건물의 반사를 확인한다. [1.35.0의 출발선과 갓길](docs/art-track-wear.md)은 세 코스의 바퀴 경로, 콘크리트 이음매와 풀 구역 교체를 대조한다. [1.36.0의 도심 차량](docs/art-coat.md)은 도장과 유리에 비치는 하늘·건물·광원을 대조한다. [1.36.1의 첫 화면과 접지](docs/art-stance.md)는 도심의 출발 전후 바퀴와 노면별 깊이를 대조한다. [1.37.0의 원경과 창 조명](docs/art-skyline.md)은 두 렌더러의 철교·건물과 반사에 비치는 방을 대조한다.

[1.38.0 후보](docs/art-candidate.md)의 압축 파일과 화면, 교통·성능·기록은 [재현 절차](docs/art-candidate-replay.md)에서 대조한다. [1.39.0 주행 영상](docs/art-motion.md)에서 시야와 장거리 주행, 소품의 등장과 경사면의 그림자, 타이어와 충격음을 확인한다. [촬영 절차](docs/art-motion-replay.md)는 측정한 원본과 저장소의 재검사를 구분한다.

[Phase 12~17 최종 판정](docs/art-release.md#baseline)에서 다음 비교 기준을 **1.39.0 ZIP**으로 확정했다. [원본과 재현 방법](docs/art-release.md#replay)에서 게임 소스 `298b6f0`과 ZIP의 SHA-256을 대조한다. 1.26.0과 1.38.0은 이전 비교의 재현에 쓴다.

[Legends](docs/legends.md) 작업은 [독립 검증 구간과 시드](docs/legends-reference.md#holdout)를 튜닝에서 제외한다. [1.39.1 물리 검증](docs/legends-physics.md)은 시험 사양의 400km/h와 기존 물리 3의 24개 입력을 대조한다. [1.39.2 만타이 두 대](docs/legends-manthey.md), [1.39.3 전동 프로토타입](docs/legends-electric.md), [1.39.4 V6 하이브리드](docs/legends-hybrid.md)와 [1.39.5 V4 프로토타입](docs/legends-sprint.md)의 구간 기록·외형·접지·음향과 비용은 [차량별 재현 절차](docs/legends-replay.md)에 따라 확인한다. [1.40.0 기록 도전](docs/legends-challenge.md)은 고정 사양 1과 물리 4를 사용한다. 일반 차량은 물리 3을 유지한다.

[Phase 25 통합 판정](docs/legends-release.md)에서 **1.40.1 ZIP**을 출시 후보로 채택했다. 게임 소스는 `3de8b73`이다. [검증 절차](docs/legends-release-replay.md)에 따라 ZIP과 해제본이 같은지 먼저 확인한다. [북쪽 구간표](docs/legends-sectors.md)와 [실시간 52조건](docs/legends-performance.md)을 별도로 대조한다. 상업 출시와 외부 배포는 별도 결정이다.

[Phase 26~33 서킷 대회](docs/roadmap.md#competition)는 [공통 기준과 단계별 Pass Gate](docs/competition.md#criteria)를 순서대로 적용한다. 1.40.1 ZIP을 비교 기준으로 삼고 개인 기록·고스트와 대회 결과를 분리한다. 2대부터 참가 규모별 예산을 확인한다. Classic은 유효 추월 없이 라운드 수나 격차만으로 승패를 정하지 않는다.

[1.41.0 차량 필터](docs/competition-selection.md)에서 전체 13대와 이전 기록의 호환성을 확인했다. `node scripts/competition-selection.mjs`는 Chrome 주행 결과와 프레임 표본을 재검사한다.

[1.42.0 AI 고스트](docs/competition-ghosts.md)는 `node --import tsx dev/competition/references.ts --check`로 순정 일반차 24개의 입력을 재생한다. `dev/competition/ghosts.ts`는 Chrome에서 전체 39개의 파일 선택을 확인하고 `ghost-faults.ts`는 손상·지연과 재시도를 확인한다.

[1.43.0 실시간 상대](docs/competition-live.md)는 `DRIVE_VIEWS_DIR`를 정해 `python3 dev/competition/matrix.py`로 117회 입력과 재생을 대조한다. `node scripts/competition-live.mjs`로 두 차량의 게이트와 21개 기동, Chrome 주행과 프레임 간격을 재집계한다.

[1.44.0 배틀](docs/competition-battle.md)은 `python3 dev/competition/matrix.py --battle`로 12개 경로의 양쪽 역할을 대조한다. `node scripts/competition-battles.mjs`로 72조건, 100회 교대와 별도 추월·격차 판정 12건을 다시 확인한다.

[1.45.0 원메이크 레이스](docs/competition-race.md)는 `python3 dev/competition/matrix.py --race`로 117조건을, `--five`로 세 전동·하이브리드의 연속 5랩을 검사한다. `node scripts/competition-races.mjs`로 출발선·결승 틱과 순위, 충전량과 Chrome 두 경로를 대조한다.

[1.46.0 참가 차량과 난이도](docs/competition-grids.md)는 `DRIVE_VIEWS_DIR`을 지정한 뒤 `python3 dev/competition/matrix.py --grid --size=2,4,6,8`로 144경기를 확인한다. `--solo --validation`은 난이도별 검증, `--limits`는 5랩 상한이다. `node scripts/competition-grids.mjs`와 `node scripts/competition-grid-timing.mjs`로 보관한 결과와 규모별 실행 예산을 대조한다.

[1.47.0 챔피언십과 라이벌](docs/competition-events.md)은 `node --import tsx dev/competition/score.ts`로 세 경기의 순위 조합 3,375,000개를 확인한다. `node scripts/competition-events.mjs`로 시리즈 6개와 라이벌 90경기, 별도 저장과 접속 복구, 인접 회귀 333건을 대조한다.

[Phase 33 통합 판정](docs/competition-release.md)에서 게임 소스 `b5b31c9`의 **1.47.1 ZIP**을 대회 후보로 채택했다. [재현 절차](docs/competition-release-replay.md)에서 해제본과 Chrome 응답부터 대조한다. `node scripts/competition-headless.mjs`와 `node scripts/competition-solo.mjs`로 대회·솔로 주행과 1.40.1 기록 이전을 확인한다. `node --import tsx scripts/competition-performance.mjs`로 [실시간 48조건, 대수별 14조건, 30분 연속 경기와 복귀](docs/competition-performance.md)를 검산한다. 외부 배포는 별도 결정이다.

[Phase 34~40 추격전](docs/track-duel.md)의 [단계별 기록](docs/track-duel-results.md)은 1.47.1을 기준으로 판정·상대 편성, 사양별 코너 안내, 주행음과 대회 음악을 검증한다. 일반차 물리 3과 Legends 물리 4·고정 사양 1을 유지한다. [1.52.1 통합 확인](docs/track-duel-results.md#night)은 같은 ZIP의 S1 Classic, GP S2 Breakaway와 2대 레이스다. `node scripts/duel-night.mjs`로 보관한 계측을 대조한다. [촬영과 재현](docs/track-duel-results.md#night-replay)에서 S1은 심야, 대회 음악 끄기, 게임 주행음만 사용한다. 외부 공개는 별도 결정이다.

[1.53.0 서킷 대회](docs/circuit-driving.md)의 이탈 감속과 복귀는 `tests/race.test.ts`에서 확인한다. `node --import tsx dev/duel/legends-pace.ts`로 세 코스 S1에서 Pro ID.R과 GT3 RS의 양쪽 역할을 비교한다.

[1.54.0 서킷 감속](docs/circuit-driving.md)은 `node --import tsx dev/duel/penalties.ts`로 GP 아레나 진입과 탈출 200m 뒤까지 비교한다. 시드 71, Sport, 129.6km/h 진입에서 정상 21.70초, 이탈·접촉 10건 22.02~24.93초다. `tests/driving-penalty.test.ts`는 중첩·밀착·출력 복구를 확인한다.

[1.55.0 도심 감속](docs/project-proposal.md)은 `tests/city-penalty.test.ts`에서 필라델피아의 비주행 구역, 건물, 승하차 위치와 후방 추돌을 확인한다. `pnpm run test:contacts`의 기둥 전용 활주로에는 도심 경계가 없다.

[Phase 41~50 하루나산 배틀](docs/roadmap.md#mountain-pass)은 [단계별 계획과 공통 Pass Gate](docs/mountain-pass.md#criteria)를 따른다. 1.55.0을 기준으로 양방향 배틀을 검증하고 일반차 8대와 산길 전용 일본차 5대를 지원한다. 해당 슬라이스의 필수 검사만 실행하고 [추가 검사](docs/mountain-pass.md#expand)는 변경 범위와 실패에 따라 선택한다. 성공 결과는 한 줄로 요약한다. 일본차 5대에는 [차량별 기준](docs/mountain-pass.md#cars)을 적용한다. 검증 시드 41001~41003과 방향별 지정 헤어핀은 튜닝에서 제외한다.

[Phase 50 통합 판정](docs/haruna-candidate.md)에서 게임 소스 `7b4e69c`의 **1.67.1 ZIP**을 하루나산 통합 후보로 채택했다. `node --import tsx dev/mountain/audit.ts`로 보관한 두 경기와 저장 호환성, 1440×900 각 60초의 실시간 표본을 다시 집계한다. [재현 절차](docs/haruna-candidate.md#재현)와 [차량별 사양](docs/haruna-cars.md)을 확인한다.

[Phase 51~62 운전하자운전](docs/drive.md)은 [단계별 검증 기록](docs/drive-results.md)을 확인하고 순서대로 진행한다. 1.67.1과 직전 통과본을 구분한다. [1.84.1 통합 검증](docs/drive-candidate.md)에서 이전 사용자 복원, 90개 무충돌 트로피와 두 렌더러의 심야 8대 레이스·산길 배틀을 대조한다. `python3 dev/drive/candidate.py`와 [프레임 재집계](docs/drive-candidate.md#replay)로 보관한 결과를 확인한다.

[1.78.0 혼합 편성](docs/drive-results.md#mixed)은 서킷 3개와 산길 양방향에서 18대를 확인한다. `python3 dev/drive/aggregate.py`로 솔로·배틀·레이스의 관문과 승패·순위·에너지를, `node --import tsx dev/competition/classes.ts --archive`로 동급 기준을 재검산한다.

**사람 주행 평가는 게임 완성 후 비동기·선택 사항이다.** 직접 주행·외부 참가자·차종 비교·체감 평가는 Phase 진입, PR 병합, 배포의 선행 조건이 아니다. 자동 회귀로 주관적 결과를 대신 기록하지 않는다. itch.io 배포는 제품 성숙 후 별도 검토한다.

## SSOT 문서

작업 전 관련 문서 섹션만 먼저 읽는다.

- 기획·주행 감각·승객 루프·월드 설계: [`docs/project-proposal.md`](docs/project-proposal.md)
- 마일스톤·Pass Gate·Feature Freeze: [`docs/roadmap.md`](docs/roadmap.md)
- 기술 스택·최적화 예산·에셋 파이프라인: [`docs/technological-considerations.md`](docs/technological-considerations.md)
- 차량·튜닝은 제안서 §7의 순정값과 체감 가설을 구분한다. 시각 품질은 §5.3의 필라델피아 실경과 §8.1의 게임 화면을 참고하고, 속도감은 §3.4의 주행 영상으로 확인하고 체감 평가는 선택적으로 기록한다.

## 핵심 불변식

- **스택 고정:** Vite + TypeScript(`strict`) + Three.js(`WebGPURenderer` + WebGL2 폴백, TSL) + 싱글스레드 Rapier WASM(COOP/COEP 비의존) + 분리형 DOM HUD + Web Audio API.
- **모듈 경계:** `Physics`, `Traffic`, `Navigation`, `Audio`, `Renderer`, `HUD` 간 직접 import 금지. 경량 이벤트 버스 또는 읽기 전용 스냅샷으로만 통신하고, 도시 데이터는 City Data Pack으로 분리한다.
- **런타임 원칙과 최종 배포 예산:** 120Hz 고정 타임스텝 + 보간, 메인 루프 제로 할당, 드로우 콜 ≤100, 초기 로딩 ≤20MB, 최종 ZIP ≤50MB.
- **AI 테스트 플레이(개발 전용):** 시뮬레이션 코어는 DOM·렌더·오디오 없이 헤드리스(Node + MCP `stdio`)로 실행 가능하게 경계를 유지하고, MCP/브라우저 브리지는 프로덕션 번들·모듈 의존에서 완전히 분리한다. AI 자동 플레이는 회귀·교착·밸런스 검증에 적극 활용하되, 손맛·재미는 선택적 사람 평가로 구분한다.
- **스코프 가드:** 현재 Phase의 Pass Gate를 통과한 뒤 다음 단계로 진행한다. Phase 3 종료 시점부터 v1.0까지 Feature Freeze.
- **기본 규칙:** 들여쓰기 **2스페이스**. 코드베이스·런타임 행동 변화가 없는 문서/설정 작업에서는 테스트·CI를 실행하지 않고 `CHANGELOG.md` 버전도 올리지 않는다.

## 브라우저 검증 순서

주 대상은 데스크톱 Google Chrome이다. Chrome 기본 동작과 WebGL2 폴백을 v1.0 기준으로 검증하고 Safari·Firefox·WebKit 호환성 검사 및 보강은 별도 작업으로 남긴다. 공개 배포 대상은 [GitHub Pages](https://saehwanpark.github.io/drive-lets-drive/)다.

## 명령어

패키지 관리자: **`pnpm`** (`pnpm-lock.yaml` 고정).

- `pnpm run dev` — Vite 개발 서버 실행
- `pnpm run build` — `typecheck` + 프로덕션 `vite build` + 지도·라이선스 동봉 + 모듈 경계/번들 격리 검사(`check:boundaries`)
- `pnpm run package:release` — 같은 검사를 거쳐 `artifacts/drive-lets-drive-<버전>.zip`과 SHA-256을 생성한다. `DRIVE_BUILD_DIR`에 압축 해제 경로를 지정하고 `pnpm run check:pages`로 공개 응답과 대조한다.
- `pnpm run package:qa` — 빌드 후 Python 3 표준 라이브러리로 파일 목록과 내용을 대조한 QA용 ZIP과 SHA-256 파일 생성
- `pnpm run typecheck` — 프로덕션(`tsconfig.json`) 및 개발/테스트(`tsconfig.dev.json`) 타입 체크
- `pnpm run art:city` / `pnpm run art:circuit` / `pnpm run art:contacts` — `DRIVE_VIEWS_DIR`에 두 Chrome 경로의 10장면과 충돌 1,056조건을 저장한다. `art:compare -- <이전> <이후>`로 대조하고 [성능 계측과 검증](docs/art-vehicles.md#replay) 뒤 `art:gate`와 `art:package`를 실행한다.
- `pnpm run art:waterfront` / `pnpm run art:water-contacts` / `pnpm run art:water-contacts -- --stress` — [교량과 건물의 접촉 검사](docs/art-waterfront.md#replay)에서 8차종의 통행과 14,528회 충격 전후의 겹침을 대조한다. `art:quay`와 `-- --halls`, `-- --mirrors`는 강변·차이나타운·역·미술관 및 야간 반사 비교다.
- `pnpm run art:quay -- --clocks` — [시계탑 검증](docs/art-depth.md#replay) 5개 시점의 네 시간대와 두 렌더러를 기록한다. `node scripts/art-depth.mjs`로 80쌍의 입력·궤적, 시계 바늘의 명암과 표식 가림을 대조한다.
- `pnpm run art:tyre-lines` / `pnpm run art:grid` / `pnpm run art:transitions -- --verges` / `pnpm run art:verges` — [출발선·갓길 검증](docs/art-track-wear.md#replay)의 72랩 자국, 도색 1,760점과 최대 구역 교체, 남쪽 고정 화면 1,920프레임을 검사한다. `pnpm run art:verges -- --stress`는 남쪽에서 6,240프레임을 더 확인하고 `--bank --stress`는 북쪽 카루셀에서 같은 횟수를 검사한다. `node --import tsx dev/art/verge-detail.ts`는 지형과 사면의 세부 명암을 대조할 화면을 기록한다. `art:tyre-lines -- --check`는 기존 표본과 코드의 압축 자료를 대조한다.
- `pnpm run art:city -- --lineup --lights --reflections` — [도심 차체의 반사](docs/art-coat.md#replay)를 확인한다. 순정 8차종의 도장과 창을 구분해 하늘·벽·등화별 차이와 이동 전후 후보 목록을 대조한다. `node scripts/art-coat.mjs`는 보관한 64쌍을 확인한다. `node scripts/art-urban-sampling.mjs 1.36.0`은 시곗바늘과 주행 중 반사 갱신의 힙 표본을 대조한다.
- `pnpm run art:parked -- <배포본 검증 폴더>` · `pnpm run art:city -- --shops --depth` — [첫 화면과 도심 접지](docs/art-stance.md#replay)에서 8차종의 타이어 아래쪽, 그림자와 104개 시점의 도로·선로·차선 순서를 대조한다.
- `node --import tsx dev/art/skyline.ts <검증 폴더>` · `node --import tsx dev/art/rooms.ts <검증 폴더>` — [강변과 창 조명](docs/art-skyline.md#replay)의 철골·건물과 올드 시티의 외벽·차체 반사를 분리해 확인한다. 두 번째 명령을 실행하기 전에 같은 ZIP의 도심 입력을 생성한다.
- `pnpm run art:candidate -- <결과 폴더>` / `pnpm run art:zip-views -- <결과 폴더>` — [후보 검증 절차](docs/art-candidate-replay.md)에 따라 ZIP·빌드·응답 바이트를 대조하고 배포 파일에서 10장면을 재생한다. `--repeat`로 두 번째 브라우저에서 같은 틱을 다시 그린다.
- `node scripts/art-motion-stills.mjs` / `node scripts/art-motion.mjs` / `node scripts/art-reel-pair-checks.mjs` — [정지 화면·영상·음향](docs/art-motion-replay.md)을 저장한 자료로 재검사한다. 마지막 명령은 FFmpeg와 ffprobe로 일곱 비교 영상의 시계와 음향 트랙을 대조한다.
- `node --import tsx dev/art/ramp.ts <후보 폴더> <기준선 폴더>` · `--lamps` — [교통 차량의 근접 통과와 등화](docs/art-traffic.md)를 같은 입력으로 확인한다. `--lamps`는 기준선 폴더 대신 지정해 낮과 심야의 등화를 별도로 확인한다.
- `pnpm run test:curb-braking` — [정차 회귀](docs/art-braking.md#replay)에서 2,816개 진입과 바퀴 회전, 공회전 복귀, 대기와 조작 인계를 검사한다. `node scripts/art-curb-drives.mjs`로 경로·장거리·구매 검사를 재집계한다.
- `pnpm run art:paint` / `pnpm run art:streets` / `pnpm run art:quay -- --stripes` — [1.32.0 노면 검증](docs/art-streets.md#replay)에서 234개 연결점, 아스팔트 겹침과 전차 레일 간격, 포트홀 테두리와 7개 주행을 확인한다. `art:circuit -- --drs --lights --mesh`는 색상 면과 테두리, 안내를 숨긴 배경을 따로 기록한다.
- `pnpm run art:wheels` / `pnpm run art:fleet` — 8차종의 타이어·펜더 간격과 주야간 추적·보닛 화면을 확인한다. `art:fleet -- --mounts`는 4개 기동의 전후 틱과 접지 그림자를 점검한다.
- `pnpm run lint` — ESLint 검사
- `pnpm run format` / `pnpm run format:check` — Prettier 포맷 / 검사
- `pnpm run test` — Vitest 유닛/계약 테스트 (`tests/**/*.test.ts`)
- `pnpm run check:names -- artifacts/drive-lets-drive-<버전>.zip` — 추적 파일·생성 원본·배포 ZIP에서 호환용 표기와 기록 자료를 제외한 이전 이름을 확인한다.
- `pnpm run check:boundaries` — 모듈 경계·개발 전용 패키지/MCP 번들 격리·COOP/COEP·초기 번들 예산(≤20MiB) 검사
- `pnpm run licenses:generate` — `assets-manifest.json` → `ASSETS_LICENSE.md` 생성
- `node scripts/legends-browser-laps.mjs` · `node scripts/legends-interface.mjs` · `node scripts/legends-budget.mjs` · `node --import tsx scripts/legends-media.mjs` — [통합 자료 재검사](docs/legends-release-replay.md#저장소에-보관한-결과-확인)에서 Chrome 양쪽의 랩·고스트, 면허·크레딧·복구, 실제 프레임 간격과 화면·소리·차량 교체를 대조한다.
- `node --import tsx dev/legends/references.ts --check` · `node --import tsx dev/legends/drills.ts` · `node --import tsx dev/legends/controls.ts` · `node --import tsx dev/legends/storage.ts` — [기록 도전 재현](docs/legends-challenge.md#replay)에서 AI 고스트 15개, 구간 반복과 Chrome 두 경로의 세 입력, 저장 손상·용량 부족·연결 복구를 확인한다.
- `pnpm run test:circuit -- --track=north --all --diagnose --record --repeat` — [구간별 하중과 슬립](docs/circuit-tuning.md), 조향과 회전 오차를 수집하고 입력 재생과 재주행을 비교한다. `--device=analog|keyboard|mouse`로 조작을 선택하고 `--laps=5 --seed=14729`로 연속 랩을 확인한다. `pnpm run test:circuit:diagnostics -- --case=exit`로 세 장치의 별도 기동을 검사한다.
- `pnpm run compare:circuits` — 저장소의 계측 자료로 차종별 허용폭과 별도 검증 구간의 개선 폭을 다시 계산한다. [1.25.0의 장치별 주행](docs/circuit-release.md) 432쌍, 연속 5랩 144조건, 브라우저 입력 9개와 화면 갱신 속도 검사 24건도 대조한다.
- `node --import tsx dev/circuit/versions.ts <1.24.0 폴더> <1.25.0 폴더>` — 두 배포 ZIP을 푼 경로를 지정해 같은 탭의 물리 버전별 기록과 고스트를 대조한다.
- `pnpm run art:pavement` / `pnpm run art:rail-surface` / `pnpm run art:forest` — 세 코스의 표면·바퀴와 접촉음, 모든 방호벽 이음매, 수관 반경과 주행 공간을 대조한다. [재현 절차](docs/art-circuits.md#replay)에 필요한 원본과 환경 변수를 정리했다.
- `pnpm run art:architecture` / `pnpm run art:fixtures` — 전체 점포의 돌출과 통행 공간, 도시 소품 3,897개의 위치·형상과 근접 통과를 대조한다. [도심 검증](docs/art-city.md#replay)의 `art:city -- --shops`는 같은 시점의 간판과 안내 가림, `test:browser:poles -- --stills`는 주야간 그림자·등화·충격과 복구를 확인한다.
- `pnpm run art:city -- --mesh --lights --boarding --shops` / `pnpm run art:circuit -- --mesh --lights` — [빛과 카메라 검증](docs/art-light.md#replay)의 실제 차체 가림과 조명·승차를 확인한다. 두 명령에 `--drs`를 쓰면 100%와 80%를 비교한다. 이때 `--boarding`과 `--shops`는 빼고 실행한다. `test:browser:streets -- --camera --pins`는 승차 아이콘을, `art:circuit -- --drs --mesh --lights --hold S2`는 고정된 카메라에서 화면 갱신 사이의 밝기 변화를 검사한다.
- `pnpm run art:transitions` — 주행 중 지형·수목 묶음을 바꾸는 틱의 픽셀과 제동판·안내·고스트 가림을 검사한다. `art:circuit -- --sites`와 `--boards`는 피트·계곡 6곳과 보조 표지 16곳이다. `test:browser:allocations -- --circuit`은 북쪽 패드 입력 3,920프레임을 표집한다.
- `pnpm run art:skims -- --stress` — 세 코스의 직선 방호벽에서 3,456조건의 접촉점과 이음매 통과를 대조한다. `node --import tsx dev/circuit/versions.ts --rails <1.27.0 폴더> <1.27.1 폴더>`로 물리 2·3의 기록 격리를 확인한다.
- `pnpm run test:browser:circuit-production -- --track=gp --refresh` — 100ms마다 갱신한 패드 입력을 20·30·60·120Hz에서 재생하고 전체 기록과 고스트를 120Hz 물리 기준 주행과 대조한다.
- `pnpm run circuit:cars` — 게임에 쓰는 차체와 바퀴로 서킷 선택 화면의 8차종 WebP를 다시 만든다. 고정 사양 5대씩은 `-- --legends`와 `-- --sports`로 각각 생성한다. 같은 Chrome·GPU의 원본 바이트와 대조할 때는 파일을 쓰지 않는 `-- --check`를 덧붙인다.
- `pnpm run test:circuit:practice -- --all` — 24개 코너·섹터와 8차종에서 재시작 후 시간·속도·초기 접지를 대조한다.
- `pnpm run test:browser:circuit-controls` — 프로덕션 빌드에서 가상 표준 패드, 키보드와 마우스로 첫 화면부터 주행·복구·종료, 패드만 연결한 첫 방문의 소리 켜기와 차량별 부품 수치를 검사한다. `-- --repeat`는 렌더러별 코스 재진입 48회와 메모리 점검을 추가한다.
- `pnpm run test:browser:circuit-production -- --track=north --minutes=30` — 배포용 빌드에서 Chrome 두 경로의 [랩과 섹터, 개인 최고 궤적과 고스트 바이트](docs/circuit-release.md)를 대조한다. `--device=pad|keyboard|mouse`로 가상 패드, 키, 드래그를 고른다. `--minutes` 생략 시 첫 유효 랩까지 빠르게 재생한다. `DRIVE_BUILD_DIR`에 ZIP을 푼 경로를 지정할 수 있다.
- `pnpm run test:browser:circuit-budget` — Chrome 주야간 두 경로에서 고스트와 음향을 켠 북쪽 코스 3분씩의 프레임·힙·로딩·콜을 기록한다. `-- --quick`은 10초 사전 검사, `-- --1080p`는 1920×1080이다.
- `pnpm run capture:circuit` — Chrome과 FFmpeg로 세 코스 8차종의 AI 주행과 게임 음향을 60fps로 녹화한다. `-- --1080p`로 1920×1080을 선택하고 `-- --quick`으로 장면별 24프레임만 확인할 수 있다.
- `pnpm run test:browser:circuit` — [서킷 주행](docs/circuit-validation.md) 800×500에서 무효 랩, 정상 기록, 재접속과 저장 격리를 검증한다. 두 서킷 명령에 `--track=gp|north|south`로 코스를 지정한다. 남쪽에서 방호벽 충돌과 경사 복구도 확인한다. `--storage`는 IndexedDB 손상·용량 초과와 패드 결과 메뉴를 추가한다.
- `pnpm run test:circuit -- --record` — [솔로 서킷 검증](docs/circuit-validation.md) 개발용 시험장 24조건의 120Hz 입력을 저장하고 재생한다.

- `node --import tsx dev/legends/crests.ts` · `node --import tsx dev/legends/pursuit.ts` — [V4의 검증 입력과 Chrome 촬영](docs/legends-replay.md#v4-프로토타입)을 바탕으로 네 바퀴의 하중과 복귀, 차체 여유와 고속 추적 시야를 대조한다.
- `node --import tsx dev/legends/hybrid.ts` · `node --import tsx dev/legends/energy.ts one` — [앞뒤 차고·속도 제한·전력 배분](docs/legends-replay.md#v6-하이브리드)과 윙·벤트, 57랩의 에너지 수지를 대조한다.
- `node --import tsx dev/legends/brake.ts` · `node --import tsx dev/legends/energy.ts idr` — 충전 상한에서의 마찰 제동 보충과 [일반·연속 57랩의 잔량](docs/legends-replay.md#전동-프로토타입)을 대조한다.
- `node --import tsx dev/legends/matrix.ts gt2 north validation` · `node --import tsx dev/legends/holdout.ts gt2` — 북쪽 한계 주행 세 랩과 구간별 검증이다. `validation` 대신 `inputs`는 아날로그·키·마우스 완주, `endurance`는 각각 5랩 연속 주행이다.
- `pnpm run headless:smoke` — Phase 0 헤드리스 120Hz 스모크 러너 (`dev/headless/smoke.ts`)
- `pnpm run playtest` — Phase 1 화이트박스 + Phase 2 미니 시티 AI 테스트 플레이어 스위프 (`dev/headless/playtest.ts`, `--phase=1|2|all`)
- `pnpm run soak` — Phase 3 필라델피아 2×2km 구역·시간대 16개 표본(8차종 분산)·청크(3×3)·모의 경제·트레이드오프 검사 (`dev/headless/soak.ts`)
- `pnpm run test:grip` — [순정 시빅 접지 측정과 재생](docs/driving-center.md). 개발 서버에서는 `/dev/browser/grip.html`을 연다.
- `pnpm run test:reaccel -- --stress` — 8차종·3모드·3노면·순정과 2단계의 코너 재가속 1,296건을 확인한다. `--balance`를 추가하면 일정한 조향의 앞뒤 슬립각 차이와 회전 오차를, `--repeat`를 추가하면 두 번 가속 키를 놓는 4,320건을 확인한다.
- `pnpm run test:steering` / `pnpm run test:browser:steering` — 같은 앞바퀴 각도에서 키·가상 아날로그 축·마우스의 좌우 복귀를 비교하고 Chrome 두 경로에서 드라이빙 센터의 눈금과 회전 중 재가속을 확인한다. `test:steering -- --all`은 8차종·3모드 576조건을 비교한다.
- `pnpm run test:straight` — [직선 키 가속·재가속](docs/driving-center.md) 144건과 자갈·선로 진입 후 회복 96건에서 바퀴별 슬립률, 경고와 가속 시간을 확인한다. `-- --stress`는 서스펜션·터보·타이어 27개 조합을 포함한 직선 1,944건을 40초씩 주행하고 노면 전환을 8개 진입 지점의 768건으로 늘린다.
- `pnpm run test:low-speed` — 순정과 전 부품 2단계에서 차종·모드·노면·조작·좌우 576조건의 바퀴별 슬립률·슬립각·회전과 경고를 검사한다. `-- --stress`로 계기판 65km/h 경계, 연속 전타·후진·핸드브레이크와 고속 미끄러짐 후 저속 복귀를 추가한다.
- `pnpm run test:browser:pedal` — 자유 연습에서 Chrome 두 경로와 화면 갱신 20·30·60·120Hz의 W·↑ 출발·회전·탈출·제동, 14초간 직선 가속과 타이어 경고를 비교한다. 60Hz에서는 자갈과 선로도 검사한다.
- `pnpm run test:skills` / `pnpm run test:browser:center` — [기능 시험과 연습](docs/driving-center.md)의 관문·정차·재시작과 보유 차량·저장 격리를 확인한다.
- `pnpm run test:road` / `pnpm run test:browser:road` — [도로주행](docs/driving-center.md)의 경유지·재시작·자동 정차와 정산 격리를 확인한다.
- `pnpm run test:courses` — [시험장 72조건](docs/driving-center.md)의 120Hz 입력과 계측을 저장하고 재생한다. `-- --compare=artifacts/courses`로 기존 입력을 다시 비교한다.
- `pnpm run test:license` — 순정 시빅으로 두 시험에서 실패 후 다시 응시하고, 발급한 면허를 백업에서 복원해 첫 운송과 정산을 확인한다.
- `pnpm run test:cornering` — 50km/h 좌우 조향·도심 코너와 70/90/120km/h 원호·차선 변경·역조향 28건을 확인한다.
- `pnpm run test:browser:turns` — [키보드 코너링](docs/road-tests.md)을 Chrome 두 경로에서 검증한다. `test:cornering`은 디지털 좌우 10건과 전 차종·모드의 유턴·S자·반전도 확인한다.
- `pnpm run test:conflicts` / `pnpm run test:browser:conflicts` — [NPC 위험 접근](docs/road-tests.md) 88건과 차로 변경 예고·제동등을 재생한다.
- `pnpm run test:continuity` / `pnpm run test:browser:continuity` — [시드 1의 교통 연속성](docs/road-tests.md), 시야 밖 복구와 밀도 전환을 검증한다. 초기 배치 2,000회에서 차체 겹침도 검사한다. 브라우저 검사에 `-- --routes`를 추가하면 8차종 × 8시드의 16:9·21:9 카메라 투영과 건물 뒤 생성·제거 전후 픽셀을 대조한다.
- `pnpm run test:queues` — 첫 호출을 받은 뒤 75초간 조작하지 않는 192회와 교통 단독 128시드에서 대기 행렬의 차간거리·재출발을 확인한다.
- `pnpm run test:density` — 시간대를 고정한 192회 주행에서 100m·350m 안의 차량과 전방 화면에 투영되는 대수를 4Hz로 기록한다.
- `pnpm run test:assists` — 8차종과 세 주행 모드에서 개인 보조 설정의 응답 변화를 검사한다.
- `pnpm run test:variety` / `pnpm run test:browser:distribution` — 8차종의 구간별 중복률과 두 Chrome 경로의 첫 호출 분포를 검사한다. `test:variety`에 `-- --seed=0`처럼 0~4294967295 사이의 정수를 지정할 수 있다.
- `pnpm run test:contacts` — 도시 소품·연석, 후방 추돌과 청크 경계 고속 접근, 기둥의 접촉·파손·복구와 8차종 파손 경계를 확인한다. `-- --all-poles`를 더하면 실제 지도에 표시되는 모든 신호등·가로등에 저속·고속으로 접근한다.
- `pnpm run test:browser:poles` — Chrome 두 렌더링 경로의 주간·심야에서 신호등과 가로등의 파손·복구 영상, 등화·조명·효과음·카메라 반응을 대조한다.
- `pnpm run test:driving` — `test:handling`(8차종×9설정×3노면·VIP 감점), `test:journeys`(연속 운송·구매·저장), `test:matrix`(256회), `test:anchors`(44회). 기존 위치 보정·모의 수입 검사와 분리한다.
- `pnpm run test:anchors -- --all` — 필라델피아 44개 앵커의 서로 다른 순서쌍 1,892개를 실제 입력으로 주행한다. 첫 배치 이후 보정·리셋·시간 초과를 실패로 기록한다.
- `pnpm run test:anchors -- --mixed` — 1,892개 경로에 차종·시간대·모드·승객 티어·부품의 864조건을 분산한다.
- `pnpm run test:long-journeys` — 기본 시작점·자연 배차로 8차종×3시드에서 각 2시간 이상 연속 주행한다.
- `pnpm run test:browser:languages` — 두 Chrome 경로의 한국어 기본값, 영어 전환·저장, 800×500의 차고·설정·백업·호출을 확인한다. `test:browser:rides -- --ko`로 한국어 정산을 확인한다.
- `pnpm run test:browser:license -- --full` — 신규 운전자로 800×500 한영 화면에서 기능·도로주행·발급·첫 정산을 확인한다. `--full` 대신 `--quota`로 저장 실패 시 같은 탭의 진행을 확인한다.
- `pnpm run test:browser:license-mouse` — Chrome 두 경로에서 마우스 드래그와 W·S로 두 시험의 점수, 발급과 첫 정산을 확인한다.
- `pnpm run test:browser:first` — 기취득 상태에서 Chrome 두 경로의 시작 전 26초 대기, 모션 줄이기, 조작 안내와 첫 호출을 확인한다. [첫 운송 검증](docs/phase-5.md)에 근거 화면을 남긴다.
- `pnpm run test:browser:idle` — 동작 줄이기, 창 크기 변경, 일시정지·메뉴와 복귀 시 그리기와 정지 화면을 검사한다.
- `pnpm run test:browser:credits` — Chrome 두 경로에서 에셋별 출처, 고지문과 지도 다운로드를 원본과 대조한다. `DRIVE_BUILD_DIR`로 압축 해제 경로를 지정할 수 있다.
- `pnpm run test:browser:backups` — `test:journeys`에서 생성한 두 저장 파일을 비교하고 실제 다운로드·불러오기·손상·용량 부족·탭 간 변경·이전 기록 복원을 검사한다.
- `pnpm run test:browser:settings` — 프리셋별 캔버스와 HUD, 실측 조향 반응, 음소거·복귀·리스폰·설정 저장을 확인한다.
- `pnpm run test:browser -- chrome fallback` / `pnpm run test:browser:rides` — 프로덕션 빌드와 `test:journeys`의 저장 파일로 UI·입력·정산을 확인한다. 개발 서버 `/dev/browser/blind.html`은 사람의 차종 비교 전용이다.
- `pnpm run test:browser:streets` — [Phase 4](docs/phase-4.md)의 네 장면을 Chrome 두 렌더링 경로에서 같은 입력으로 재현한다.
- `pnpm run compare:streets -- <이전 폴더> <이후 폴더>` — `DRIVE_VIEWS_DIR`로 남긴 두 빌드의 기본 장면과 차량 위치·카메라를 맞춰 픽셀과 비용을 대조한다. FFmpeg가 필요하다. `--markers`는 신호·거리명·승차 표식, `--light`는 조명 변경 전후의 심야·주간 픽셀을 검사한다.
- `pnpm run test:browser:streets -- --camera` — 4개 장면의 기본·시야각·추적 거리·방향 추종별 안내 가림을 대조한다.
- `pnpm run test:browser:pace` — Chrome과 FFmpeg(`ffmpeg`, `ffprobe`)로 거리별 60km/h와 구간별 40·80·120km/h 영상을 만든다.
- `pnpm run test:browser:audio` — Chrome 임시 빌드에서 음원 수·좌우 신호·일시정지·재개·라디오 지연 전송을 확인한다. `pnpm run radio:render`는 FFmpeg와 libopus로 원곡을 다시 합성한다.
- `pnpm run test:browser:visibility` — Chrome 두 렌더링 경로의 네 시간대 화면과 명암을 대조한다.
- `pnpm run test:browser:budget` — 임시 빌드에서 퇴근길 두 렌더러의 첫 180초와 첫 정산을 포함한 210초의 실제 프레임 간격과 드로우 콜을 기록한다.
- `pnpm run test:browser:budget -- --drs` — DRS에만 부하 신호를 보내 80%부터 100%까지의 실제 프레임 간격과 캔버스·HUD 크기를 확인한다.
- `pnpm run test:browser:streets -- --drs` — 같은 장면에서 100%와 80%의 속도계·회전 안내·미니맵 픽셀을 대조한다. `--hidpi`는 DPR 2다.
- `pnpm run test:browser:cold` / `pnpm run test:browser:allocations` — 캐시 없는 첫 화면의 전송량과 첫 정산까지의 힙 할당을 별도로 확인한다.
- `pnpm run assets:pack` — `assets/normalized/`에 원본이 있는 경우 매니페스트의 GLB·KTX2를 일괄 압축한다. 게임 빌드는 압축 도구 없이 동봉 매체의 형식과 등록을 검사한다.
- `pnpm run test:browser:endurance -- chrome` — 다른 출처의 iframe에서 Chrome으로 30분 이상 같은 키 입력을 재생한다. `--webgl2`를 추가하면 폴백을 검사한다. `--fast`는 별도 사전 검사다. 브라우저 이름을 생략하면 세 엔진이 모두 실행된다.
- `pnpm run test:browser:local` — 별도 호환성 검사에서 Safari 등 설치된 브라우저의 새 비공개 창에서 임시 로컬 주소를 열어 동일한 정산·재접속을 확인한다.
- `pnpm run test:mcp` — 실제 stdio 연결로 MCP 도구 9종 확인
- `pnpm run mcp:server` — 개발 전용 `stdio` MCP 서버 기동 (`dev/mcp/server.ts`)
- `pnpm run verify` — `format:check` + `lint` + `typecheck` + `test` + `build:dist` 일괄 검증(`build`와 동일한 번들·경계 검사)
- `cd tools/osm-pipeline && uv run --no-sync python generate_source_geojson.py && uv run --no-sync python convert_osm.py` — 오프라인 OSM GeoJSON → `src/data/generated/philly-pack.json` 재생성 (`uv` 관리)

## 조건부 문서

- 코드 설계·타입·함수형·테스트·도구·TS/Rust 규칙: [`docs/guides/engineering.md`](docs/guides/engineering.md)
- 엔드유저 UI·HUD·설정·내비게이션 UX 원칙: [`docs/guides/interface-design.md`](docs/guides/interface-design.md)

## 재사용 스킬 (`.agents/skills/`)

| 스킬 | 언제 사용하는가 |
| --- | --- |
| [`av-direction`](.agents/skills/av-direction/SKILL.md) | Phase 63~77 Blender 제작·시청각 설계, 두 안의 독립 제작·비교, 이름 없는 차종 식별과 판정 |
| [`vertical-slice-ship`](.agents/skills/vertical-slice-ship/SKILL.md) | 수직 슬라이스 WIP PR, GitHub 이슈 처리·종료, 문서/체크리스트 동기화, `CHANGELOG.md` `a.b.c` 버전 갱신 |
| [`simcade-physics-tuning`](.agents/skills/simcade-physics-tuning/SKILL.md) | 차량 물리, 하중 이동, 타이어 그립, 구동계, 입력 어시스트, 노면 마찰, 자동 정차, 디버그 튜닝 UI |
| [`traffic-nav-system`](.agents/skills/traffic-nav-system/SKILL.md) | 공유 도로/차선 그래프, 동적 A* 내비게이션, IDM 교통 AI, 랜덤 트러블, 승객 호출·정산 루프 |
| [`city-data-pack`](.agents/skills/city-data-pack/SKILL.md) | City Data Pack 스키마, 200m 청크 분할, OSM GeoJSON → 도로 그래프 오프라인 변환 |
| [`asset-pipeline`](.agents/skills/asset-pipeline/SKILL.md) | 3D/텍스처/오디오 정규화, `gltfpack`/KTX2/Opus 압축, `assets-manifest.json`, `ASSETS_LICENSE.md`, 용량 예산 |
| [`render-perf-budget`](.agents/skills/render-perf-budget/SKILL.md) | 실경·게임 화면 비교, 속도감·카메라, WebGPU/TSL 최적화, 그림자/라이트 풀/인테리어 매핑, DRS, 오디오 가상화, 제로 할당, itch.io 호환성 |
| [`ai-playtest`](.agents/skills/ai-playtest/SKILL.md) | 헤드리스 시뮬레이션/MCP·개발용 브라우저 브리지 기반 AI 자동 주행, 회귀·교착·밸런스·도달성 플레이테스트 |
| [`phase-gate-audit`](.agents/skills/phase-gate-audit/SKILL.md) | 모듈 경계 위반, 코드·테스트 부채/리팩토링, Phase Pass Gate·Feature Freeze 감사 |

[1.55.1부터의 산길 검증](docs/mountain-results.md)은 단계별 명령과 실측값을 기록한다. `node --import tsx dev/mountain/check.ts`는 경사 시험로, `node --import tsx dev/competition/references.ts --gp-civic`은 기존 GP 기준이다.
