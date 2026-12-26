# 단계별 개발 로드맵 및 실행 전략 (AI 협업 최적화)

본 로드맵은 프론티어 AI의 보조를 받는 1인 개발 환경의 특성을 고려하여 **고전적인 달력 기반 시간 예측을 배제**하고, 각 단계의 **명확한 산출물(Deliverables)과 다음 단계 진입을 위한 통과 기준(Pass Gate)** 중심으로 설계되었다.

---

<a id="av"></a>

## Phase 63~77 · 이름 없이 알아보는 차와 주행 세계

[1.84.1 감사](vehicle-av-audit.md) · [공통 Pass Gate](av-direction.md#criteria) · [차량과 Blender](av-production.md) · [38개 세부 계획](av-slices.md) · [판정 장부](av-results.md)

포르자 호라이즌 6 구매층이 동급 이상으로 느낄 시청각 품질을 최우선으로 둔다. 62A를 기준으로 아래 순서대로 진행한다. 매 설계·구현·수정에서 서로 다른 가정의 두 안을 독립 제작해 비교하고, 우마무스메와 실제 화면을 대조해 우위를 확보한다. 사람에게 입력이나 결정을 요구하거나 기다리지 않는다. 최적화는 77에서만 수행한다. 통과 기록은 [판정 장부](av-results.md)와 각 이슈에서 확인한다.

| Phase | 선행 순서와 이슈 | 종합 Pass Gate |
| --- | --- | --- |
| [63 · 기준 장면과 판정 도구](av-slices.md#phase-63) | [✓ 63A #249](https://github.com/SaehwanPark/drive-lets-drive/issues/249) → [✓ 63B #250](https://github.com/SaehwanPark/drive-lets-drive/issues/250) | 1.84.1의 같은 입력에서 장면·음원·차량 정답을 분리하고 가짜 개선을 검출한다. |
| [64 · Blender 원본과 게임 연결](av-slices.md#phase-64) | [✓ 64A #251](https://github.com/SaehwanPark/drive-lets-drive/issues/251) → [✓ 64B #252](https://github.com/SaehwanPark/drive-lets-drive/issues/252) | 깨끗한 환경에서 원본을 재출력하고 손상된 모델·재질·음원으로도 기존 차로 주행을 복구한다. |
| [65 · 차량을 크게 보여 주는 카메라](av-slices.md#phase-65) | [✓ 65A #253](https://github.com/SaehwanPark/drive-lets-drive/issues/253) → [✓ 65B #254](https://github.com/SaehwanPark/drive-lets-drive/issues/254) | 현행과 후보를 같은 차로 비교해 고속 차폭이 커지고 오르막 출구·앞차·신호·정차선이 더 늦게 보이지 않는다. |
| [66 · R32와 NSX의 독립 차체](av-slices.md#phase-66) | [✓ 66A #255](https://github.com/SaehwanPark/drive-lets-drive/issues/255) → [✓ 66B #256](https://github.com/SaehwanPark/drive-lets-drive/issues/256) → [66C #257](https://github.com/SaehwanPark/drive-lets-drive/issues/257) | 두 대 모두 차량 기준 V를 통과하고 Broad St Coupe와도 무채색·후면·측면에서 혼동되지 않는다. |
| [67 · 이름 없이 듣는 두 엔진](av-slices.md#phase-67) | [67A #258](https://github.com/SaehwanPark/drive-lets-drive/issues/258) → [67B #259](https://github.com/SaehwanPark/drive-lets-drive/issues/259) | R32·NSX가 각각 음향 기준 S를 통과하고 같은 4,000rpm에서도 가속·타력과 공간 위치가 구별된다. |
| [68 · 하루나산 대표 추격전](av-slices.md#phase-68) | [68A #260](https://github.com/SaehwanPark/drive-lets-drive/issues/260) → [68B #261](https://github.com/SaehwanPark/drive-lets-drive/issues/261) → [68C #262](https://github.com/SaehwanPark/drive-lets-drive/issues/262) | R32와 NSX의 양쪽 역할에서 옹벽·숲·계곡이 화면과 소리에 동시에 반응한다. 대표 장면이 두 작품의 기준을 모두 넘긴 뒤 확장한다. |
| [69 · 산길 일본차 5대](av-slices.md#phase-69) | [69A #263](https://github.com/SaehwanPark/drive-lets-drive/issues/263) → [69B #264](https://github.com/SaehwanPark/drive-lets-drive/issues/264) → [69C #265](https://github.com/SaehwanPark/drive-lets-drive/issues/265) | 각 차 V·S와 운전석을 통과한다. GC8·에보 VI의 상호 혼동과 AE86·NSX의 팝업 의존을 해소한다. |
| [70 · Legends 5대](av-slices.md#phase-70) | [70A #266](https://github.com/SaehwanPark/drive-lets-drive/issues/266) → [70B #267](https://github.com/SaehwanPark/drive-lets-drive/issues/267) → [70C #268](https://github.com/SaehwanPark/drive-lets-drive/issues/268) → [70D #269](https://github.com/SaehwanPark/drive-lets-drive/issues/269) | 차별 V·S와 기록 호환을 확인한다. 911 세대, 두 프로토타입 및 하이브리드의 에너지 단계가 섞이지 않는다. |
| [71 · 일반차 8대와 도심 차고](av-slices.md#phase-71) | [71A #270](https://github.com/SaehwanPark/drive-lets-drive/issues/270) → [71B #271](https://github.com/SaehwanPark/drive-lets-drive/issues/271) → [71C #272](https://github.com/SaehwanPark/drive-lets-drive/issues/272) → [71D #273](https://github.com/SaehwanPark/drive-lets-drive/issues/273) | 각 차의 시각·음향 참조와 게임 사양 차이를 명시한다. 8대 각각 V·S, 구매·부품·저장·선택 이미지를 통과한다. |
| [72 · 조명과 접촉음](av-slices.md#phase-72) | [72A #274](https://github.com/SaehwanPark/drive-lets-drive/issues/274) → [72B #275](https://github.com/SaehwanPark/drive-lets-drive/issues/275) | 한낮·노을·심야에서 차체·노면·공간을 구분한다. 소리와 빛이 물리 이벤트를 앞서거나 뒤늦게 남지 않는다. |
| [73 · 하루나산 전 구간과 뉘르부르크링](av-slices.md#phase-73) | [73A #276](https://github.com/SaehwanPark/drive-lets-drive/issues/276) → [73B #277](https://github.com/SaehwanPark/drive-lets-drive/issues/277) → [73C #278](https://github.com/SaehwanPark/drive-lets-drive/issues/278) | 다섯 경로마다 HUD 없이 장소가 구별된다. 기존 입력으로 출구·기준점과 판정 틱을 보존한다. |
| [74 · 필라델피아와 운전 연습](av-slices.md#phase-74) | [74A #279](https://github.com/SaehwanPark/drive-lets-drive/issues/279) → [74B #280](https://github.com/SaehwanPark/drive-lets-drive/issues/280) | 차에서 본 거리와 도보 높이의 근접부가 일관된다. 도심 영업과 연습에서 필요한 정보를 놓치지 않는다. |
| [75 · 첫 화면부터 경기 결과까지](av-slices.md#phase-75) | [75A #281](https://github.com/SaehwanPark/drive-lets-drive/issues/281) → [75B #282](https://github.com/SaehwanPark/drive-lets-drive/issues/282) | 이름 없이 차량을 고를 수 있고 주행 중 중복 계기와 전환 방해가 없다. 우마무스메와의 장면별 우위를 확인한다. |
| [76 · 최적화 전 품질 확정](av-slices.md#phase-76) | [76A #283](https://github.com/SaehwanPark/drive-lets-drive/issues/283) → [76B #284](https://github.com/SaehwanPark/drive-lets-drive/issues/284) | 차종별 V·S와 통합 주행에서 FH6 동급 이상, 우마무스메 비교 우위를 독립 판정한다. 미달 장면을 수정한 뒤 같은 빌드로 확정한다. |
| [77 · 마지막 최적화와 배포 후보](av-slices.md#phase-77) | [77A #285](https://github.com/SaehwanPark/drive-lets-drive/issues/285) → [77B #286](https://github.com/SaehwanPark/drive-lets-drive/issues/286) | 76B의 품질을 지키면서 최종 예산을 점검한다. 결과가 부족하면 품질 원본과 배포 후보 상태를 분리한다. |

---

<a id="drive"></a>

## Phase 51~62 · 운전하자운전

**[1.84.1 통합 검증](drive-candidate.md)** · [단계별 검증 기록](drive-results.md) · [상세 계획과 공통 Pass Gate](drive.md#criteria) · [차량과 트로피 규칙](drive.md#rules) · [리브랜딩 전환표](drive.md#rename)

필라델피아 도심·뉘르부르크링 서킷·하루나산을 동등한 주행 모드로 제공하고 운전 연습을 분리한다. [1.67.1 후보](haruna-candidate.md)를 기준으로 아래 순서대로 검증한다. 각 행의 모든 슬라이스가 통과해야 다음 단계에 진입한다.

| Phase | 목표 | 구현 순서 |
| --- | --- | --- |
| [51](drive.md#phase-51) | 배틀 승패와 역할 교대 | [✓ 51A #203](https://github.com/SaehwanPark/drive-lets-drive/issues/203) · [✓ 51B #204](https://github.com/SaehwanPark/drive-lets-drive/issues/204) |
| [52](drive.md#phase-52) | 결승 뒤 대기 설정 | [✓ 52A #205](https://github.com/SaehwanPark/drive-lets-drive/issues/205) · [✓ 52B #206](https://github.com/SaehwanPark/drive-lets-drive/issues/206) |
| [53](drive.md#phase-53) | 전방 시야와 계기판 | [✓ 53A #207](https://github.com/SaehwanPark/drive-lets-drive/issues/207) · [✓ 53B #208](https://github.com/SaehwanPark/drive-lets-drive/issues/208) |
| [54](drive.md#phase-54) | 산길과 서킷 미니맵 | [✓ 54A #209](https://github.com/SaehwanPark/drive-lets-drive/issues/209) · [✓ 54B #210](https://github.com/SaehwanPark/drive-lets-drive/issues/210) |
| [55](drive.md#phase-55) | 세 주행과 운전 연습 | [✓ 55A #211](https://github.com/SaehwanPark/drive-lets-drive/issues/211) |
| [56](drive.md#phase-56) | 공용 차량 목록과 가명 | [✓ 56A #212](https://github.com/SaehwanPark/drive-lets-drive/issues/212) |
| [57](drive.md#phase-57) | 서킷·산길 차량 통합 | [✓ 57A #213](https://github.com/SaehwanPark/drive-lets-drive/issues/213) · [✓ 57B #214](https://github.com/SaehwanPark/drive-lets-drive/issues/214) · [✓ 57C #215](https://github.com/SaehwanPark/drive-lets-drive/issues/215) |
| [58](drive.md#phase-58) | 무충돌 완주 판정 | [✓ 58A #216](https://github.com/SaehwanPark/drive-lets-drive/issues/216) · [✓ 58B #217](https://github.com/SaehwanPark/drive-lets-drive/issues/217) |
| [59](drive.md#phase-59) | 트로피 진열장 | [✓ 59A #218](https://github.com/SaehwanPark/drive-lets-drive/issues/218) |
| [60](drive.md#phase-60) | 운전석 시점 | [✓ 60A #219](https://github.com/SaehwanPark/drive-lets-drive/issues/219) · [✓ 60B #220](https://github.com/SaehwanPark/drive-lets-drive/issues/220) |
| [61](drive.md#phase-61) | 운전하자운전 리브랜딩 | [✓ 61A #221](https://github.com/SaehwanPark/drive-lets-drive/issues/221) · [✓ 61B #222](https://github.com/SaehwanPark/drive-lets-drive/issues/222) · [✓ 61C #223](https://github.com/SaehwanPark/drive-lets-drive/issues/223) · [✓ 61D #224](https://github.com/SaehwanPark/drive-lets-drive/issues/224) |
| [62](drive.md#phase-62) | 통합 후보 판정 | [✓ 62A #225](https://github.com/SaehwanPark/drive-lets-drive/issues/225) |

<a id="mountain-pass"></a>

## Phase 41~50 · Mountain Pass — 하루나산 배틀

**50A 통과 · [검증 기록](mountain-results.md) · [1.67.1 통합 후보](haruna-candidate.md)** 1.55.0을 기준으로 하루나산 9.307km에서 양방향 배틀을 검증하고 순정 일반차 8대에 일본차 5대를 추가했다. [공통 기준](mountain-pass.md#criteria)에 따라 15개 이슈를 순서대로 처리했다. Phase 45~47에는 [차량별 기준](mountain-pass.md#cars)을 적용하고 [추가 검사](mountain-pass.md#expand)는 변경 범위와 실패에 따라 선택했다. 같은 ZIP으로 심야 다운힐 Classic과 주간 업힐 Breakaway에서 두 차량의 완주와 성능을 확인했다.

| 단계 | 산출물 | 통과 기준 요약 | 수직 슬라이스 |
| --- | --- | --- | --- |
| [41](mountain-pass.md#phase-41) | 비순환 시험로 | 양 끝의 연결 오류 없이 양방향으로 완주하고 기존 GP 입력 1개를 재현한다. | [#173](https://github.com/SaehwanPark/drive-lets-drive/issues/173) |
| [42](mountain-pass.md#phase-42) | 하루나산과 개인 기록 | 실제 선형과 충돌면을 대조하고 연습 2구간과 고스트 1개를 확인한다. | [#174](https://github.com/SaehwanPark/drive-lets-drive/issues/174) · [#175](https://github.com/SaehwanPark/drive-lets-drive/issues/175) |
| [43](mountain-pass.md#phase-43) | 경사별 AI와 코너 안내 | 일반차 2대의 양방향 Pro 4회에서 이탈과 벽 접촉이 없다. | [#176](https://github.com/SaehwanPark/drive-lets-drive/issues/176) |
| [44](mountain-pass.md#phase-44) | 1대1 추격전 | 기동 4건과 2라운드, Classic 교대와 Breakaway 3초 경계를 확인한다. | [#177](https://github.com/SaehwanPark/drive-lets-drive/issues/177) · [#178](https://github.com/SaehwanPark/drive-lets-drive/issues/178) |
| [45](mountain-pass.md#phase-45) | Subaru Impreza WRX STi GC8 | Schuylkill AWD와 방향 전환·재가속을 비교한다. | [#179](https://github.com/SaehwanPark/drive-lets-drive/issues/179) |
| [46](mountain-pass.md#phase-46) | Mitsubishi Lancer Evolution VI GSR | GC8과 헤어핀 탈출을 비교하고 좌우 구동력과 총 토크를 검증한다. | [#180](https://github.com/SaehwanPark/drive-lets-drive/issues/180) |
| [47](mountain-pass.md#phase-47) | Skyline GT-R R32 · AE86 · NSX NA1 | 세 차의 구동 배분·관성 주행·미드십 하중 이동과 차종별 공통 검사를 통과한다. | [#181](https://github.com/SaehwanPark/drive-lets-drive/issues/181) · [#182](https://github.com/SaehwanPark/drive-lets-drive/issues/182) · [#183](https://github.com/SaehwanPark/drive-lets-drive/issues/183) |
| [48](mountain-pass.md#phase-48) | 왕복과 라이벌 | 솔로 1회와 4구간 대회 1회, 승점 81조합과 재접속을 확인한다. | [#184](https://github.com/SaehwanPark/drive-lets-drive/issues/184) · [#185](https://github.com/SaehwanPark/drive-lets-drive/issues/185) |
| [49](mountain-pass.md#phase-49) | 산림과 심야 시야 | 주간·심야 2장면의 경계·등화·가림과 음향을 대조한다. | [#186](https://github.com/SaehwanPark/drive-lets-drive/issues/186) |
| [50](mountain-pass.md#phase-50) | 통합 후보 판정 | 같은 ZIP에서 두 렌더러 각 1경기의 결과·60초 표본과 기존 모드 회귀를 확인한다. | [#187](https://github.com/SaehwanPark/drive-lets-drive/issues/187) |

<a id="track-duel"></a>

## Phase 34~40 · 서킷 추격전과 주행 안내, 사운드

**Phase 40 통과.** [1.47.1 대회 후보](competition-release.md)를 기준으로 Phase 34~39의 변경을 순서대로 검증했다. [1.52.1 ZIP](track-duel-results.md#night)에서 S1 심야 추격전, GP 교대와 2대 레이스를 확인했다. [세부 판정과 촬영 조건](track-duel.md)에 따라 첫 주행을 녹화하고 배경음악 없이 원본과 45초 공유본, 모바일용 축소본을 만들었다. 외부 공개는 별도 결정이다.

| 단계 | 산출물 | 통과 기준 |
| --- | --- | --- |
| [34](track-duel-results.md#finish) | 1.48.0 완주 후 판정 | 추월·재추월 후 결승 순서와 Breakaway 3초 경계를 확인한다. |
| [35](track-duel-results.md#roster) | 1.49.0 상대 차량과 AI 난이도 | 같은 차와 다른 차의 선후행을 바꿔도 설정과 추월 여유가 맞는다. |
| [36](track-duel-results.md#limits) | 1.49.1 차량과 세팅별 한계 측정 | 같은 물리와 사양으로 횡가속·제동 측정을 재현한다. |
| [37](track-duel-results.md#guide) | 1.50.0 맞춤 코너 안내 | 별도 코너에서 안내 속도와 제동 시점을 대조하고 운전 입력과 기록을 보존한다. |
| [38](track-duel-results.md#effects) | 1.51.0 주행 효과음 | 화면과 소리의 시점, 반복 경계, 음량과 보이스 예산을 확인한다. |
| [39](track-duel-results.md#music) | 1.52.0 대회용 오리지널 유로비트 | 교대 중 연속 재생, 음소거와 복귀, 지연 로딩을 확인한다. |
| [40](track-duel-results.md#night) | 1.52.1 통합 확인과 심야 S1 영상 | [짧은 확인 세 건](track-duel.md#phase-40)과 원본·공유본·축소본의 화면, 주행음과 재생을 확인한다. |

<a id="competition"></a>

## Phase 26~33 · 뉘르부르크링 서킷 대회 계획

**Phase 33 통과.** 세 코스와 차량 13대로 [공통 기준](competition.md#criteria)과 각 단계를 검사하고 [1.47.1 ZIP](competition-release.md)을 대회 후보로 채택했다. [Phase 25 후보](legends-release.md)는 기존 기록과 고스트의 이전 기준이다. [실시간 성능표](competition-performance.md)와 [재현 절차](competition-release-replay.md)를 함께 확인한다. 외부 배포는 별도 결정이다. 피트스탑과 온라인 대전은 범위에서 제외한다.

| 단계 | 산출물 | Pass Gate 요약 | 이슈 |
| --- | --- | --- | --- |
| [Phase 26](competition.md#phase-26) · [1.41.0](competition-selection.md) | 13대 공통 메뉴 | 39조합에서 기존 사양과 기록 보존 | [#152](https://github.com/SaehwanPark/drive-lets-drive/issues/152) |
| [Phase 27](competition.md#phase-27) · [1.42.0](competition-ghosts.md) | 순정 기준 24개 추가 | 39개 재생 및 실패 복구 | [#153](https://github.com/SaehwanPark/drive-lets-drive/issues/153) |
| [Phase 28](competition.md#phase-28) · [1.43.0](competition-live.md) | 공유 물리와 경쟁 AI | 117회 대결 주행과 접촉·복구 검증 | [#154](https://github.com/SaehwanPark/drive-lets-drive/issues/154) |
| [Phase 29](competition.md#phase-29) · [1.44.0](competition-battle.md) | Classic과 선택형 Breakaway | 교대·유효 추월·무제한 반복 판정 | [#155](https://github.com/SaehwanPark/drive-lets-drive/issues/155) |
| [Phase 30](competition.md#phase-30) · [1.45.0](competition-race.md) | 정지 출발과 순위·완주 | 기본 대회 117회와 랩 경계 검증 | [#156](https://github.com/SaehwanPark/drive-lets-drive/issues/156) |
| [Phase 31](competition.md#phase-31) · [1.46.0](competition-grids.md) | 2·4·6·8대와 네 난이도 | 대수별 예산과 난이도 순서 검증 | [#157](https://github.com/SaehwanPark/drive-lets-drive/issues/157) |
| [Phase 32](competition.md#phase-32) · [1.47.0](competition-events.md) | 3전 종합 순위와 배틀 도전 | 득점·동률·저장 복구 검증 | [#158](https://github.com/SaehwanPark/drive-lets-drive/issues/158) |
| [Phase 33](competition.md#phase-33) · [1.47.1](competition-release.md) | 동일 ZIP의 회귀와 재현 자료 | 모든 필수 조건 통과 후 후보 채택 | [#159](https://github.com/SaehwanPark/drive-lets-drive/issues/159) |

<a id="legends"></a>

## Phase 18~25 · Nürburgring Legends 계획

서킷 전용 5대를 기록 주행 사양으로 제공한다. 세 코스에서 연습과 타임 어택을 지원하고, 북쪽 20.832km에서 역사적 기록에 도전한다. 기존 도심 8대와 서킷 물리 3의 기록은 보존한다.

**[Phase 18](legends-reference.md)·[19](legends-physics.md)·[20](legends-manthey.md)·[21](legends-electric.md)·[22](legends-hybrid.md)·[23](legends-sprint.md)·[24](legends-challenge.md)·[25](legends-release.md) 통과** · [공통 판정 기준](legends.md#criteria)에 따라 1.40.1 ZIP을 출시 후보로 채택했다. 북쪽 검증 15랩의 [차량별 중앙값](legends-sectors.md)은 실차 대비 오차가 최대 0.432%로 모두 ±3%와 ±1% 목표를 충족했다. [같은 ZIP의 재현 절차](legends-release-replay.md)와 [별도로 결정할 외부 배포 범위](legends-release.md#scope)를 확인한다.

| 단계 | 산출물 | 다음 단계 진입 또는 후보 채택 기준 | 이슈 |
| --- | --- | --- | --- |
| [Phase 18](legends.md#phase-18) | 실차 자료와 코스 기준선 | 5대 × 10지점의 자료와 결측, 독립 검증 구간·허용폭·권리 범위를 확정한다. | [#135](https://github.com/SaehwanPark/drive-lets-drive/issues/135) |
| [Phase 19](legends.md#phase-19) | 서킷 물리와 한계 주행 AI | 400km/h 시험과 물리 3의 기존 24개 입력 재생을 통과한다. | [#136](https://github.com/SaehwanPark/drive-lets-drive/issues/136) |
| [Phase 20](legends.md#phase-20) | 포르쉐 911 만타이 두 대 | GT2 RS와 GT3 RS의 공력과 구간 성능, 실차 2.089초 차이를 대조한다. | [#137](https://github.com/SaehwanPark/drive-lets-drive/issues/137) |
| [Phase 21](legends.md#phase-21) | Volkswagen ID.R | 모터 출력·회생 한계·가변 윙과 기준 랩을 검증한다. | [#138](https://github.com/SaehwanPark/drive-lets-drive/issues/138) |
| [Phase 22](legends.md#phase-22) | Mercedes-AMG ONE | Race Plus 차고·하이브리드 배분·공력 전환과 기준 랩을 검증한다. | [#139](https://github.com/SaehwanPark/drive-lets-drive/issues/139) |
| [Phase 23](legends.md#phase-23) | Porsche 919 Hybrid Evo | 369.4km/h 실측값과 최고속도·정상부 접지·기준 랩을 대조한다. | [#140](https://github.com/SaehwanPark/drive-lets-drive/issues/140) |
| [Phase 24](legends.md#phase-24) | Legends 선택과 기록 도전 | 메달 경계, 세 입력, 한영 화면과 개인·기준 고스트 격리를 확인한다. | [#141](https://github.com/SaehwanPark/drive-lets-drive/issues/141) |
| [Phase 25](legends.md#phase-25) | 통합 검증과 출시 후보 | 동일 후보의 신규 225랩, 기존 72조건, 도심 회귀와 성능·배포 예산을 확인한다. | [#142](https://github.com/SaehwanPark/drive-lets-drive/issues/142) |

<a id="post-launch"></a>

## Phase 12~17 · 도심과 서킷 주행 품질 개선 완료

[1.39.0 최종 판정](art-release.md)에서 [20개 작업의 근거와 직접 선행관계 24개](art-release.md#issues)를 대조했다. 다음 비교는 [공개 사이트](https://saehwanpark.github.io/drive-lets-drive/)와 내용이 일치한 **1.39.0 ZIP**을 기준으로 삼는다. [게임 소스와 SHA-256](art-release.md#baseline)으로 판본을 확인한다.

[Phase 12 기준선](art-baseline.md)을 1.26.0에서 확정했다. [고정 장면 10곳과 공통 판정 기준](artwork.md#criteria)을 사용한다. 시각 변경마다 실제 주행 스크린샷을 비교하고 영상은 Phase 17의 최종 검토에만 사용한다. 충돌·접지·시야·성능 기준을 모두 지켜야 한다.

[Phase 13 차량과 바퀴](art-vehicles.md)에서 1.27.0의 FF 시안 세 가지와 8차종의 제동·연석·뱅크·이륙을 대조했다. 같은 물리 버전에서 차종별 기록과 고스트를 유지한다.

방호벽을 스칠 때 급정지하는 현상을 [1.27.1 별도 물리 변경](art-rails.md)에서 수정했다. Phase 14부터 서킷 접촉과 고스트에 물리 3을 적용했다.

[Phase 14 노면·시설·숲](art-circuits.md)에서 1.28.0의 경계 접지, 전체 방호벽 이음매와 원경 전환, 144조건 완주와 192쌍의 연습을 검증했다.

[Phase 15 필라델피아 거리](art-city.md)에서 1.29.0의 구역별 상점과 가시성, 3,897개 소품, 대기열 재출발과 44개 앵커, 두 언어의 면허 발급부터 정산·복원을 대조했다.

[Phase 16 조명과 카메라](art-light.md)에서 1.30.0의 야간 승차와 제동판·코너 출구를 비교했다. 카메라와 조명을 나눠 바꾼 후 합쳐서 주야간, 동작 줄이기, 동적 해상도와 HUD를 검증했다.

[1.31.0 강변과 교량](art-waterfront.md)에서 1.30.1 검사 중 발견한 수면 주행과 도심 재시작 문제를 수정했다. 새 도심 접촉 기록과 기존 서킷 물리 3을 함께 사용한다.

[1.32.0 노면과 안내](art-streets.md)는 차로가 이어지는 135곳의 도색, 실제 교차로의 정지선, 전차 선로와 포트홀 위치, 서킷의 원거리 안내를 다룬다. 도심과 서킷의 물리·기록은 그대로다.

[1.33.0 승하차 제동](art-braking.md)은 자동 정차 때의 급가속과 멈춰 있던 타이어를 고쳤다. 정렬이 길어진 두 장면의 기존 입력과 새 비교 입력을 따로 보관한다. 서킷 기록은 계속 물리 3을 사용한다.

[1.34.0의 시계탑과 광장](art-depth.md)에서 네 시간대의 시계 바늘, 상층 창에 비치는 맞은편 지붕, 현관과 광장의 마감을 확인했다. 승하차 제동과 고스트 기록 조건은 유지한다.

[1.35.0의 출발선과 갓길](art-track-wear.md)은 72랩의 바퀴 경로, 출발 칸과 계측선의 높이, 풀 구역 전환과 카루셀의 명암을 확인했다. 1.27.1부터 쓰는 서킷 물리와 시간 기록은 그대로다.

[1.36.0의 차체와 뒷유리](art-coat.md)에는 실제 도시의 하늘과 가까운 외벽·등화를 반영했다. 8차종에서 입력·교통·가림이 같은 64쌍으로 검사했다.

[1.36.1의 도심 접지](art-stance.md)는 첫 틱 전 바퀴가 도로에 잠기던 현상과 그늘이 노면 아래로 가려지던 현상을 고쳤다. 여덟 차종의 처음 두 자세와 노면별 표시 순서를 검증했다.

[1.37.0의 원경과 창 조명](art-skyline.md)에서 WebGL2에 빠진 강변 철교와 건물을 복원하고, 올드 시티에서 같은 방과 그 반사에 불이 들어오는지 확인했다. 1.36.2 후보를 철회하고 #114에서 새 배포본을 검증했다.

[1.38.0 후보 검증](art-candidate.md)에서 세 가지 조작과 고스트, 도심·북쪽의 장거리 주행, 두 렌더러의 10장면과 실시간 예산을 대조했다. [재현 절차](art-candidate-replay.md)에는 철회한 후보와 실패 입력을 분리해 뒀다.

[1.39.0 주행 영상](art-motion.md)에서 1.38.0의 구역 경계와 남쪽 오르막에서 드러난 등화와 그림자 문제를 수정했다. [촬영 절차](art-motion-replay.md)에 따라 각 프레임을 조작, 접지와 게임 음향에 맞췄다. [열 장면 비교](art-release.md#views)와 [일곱 영상의 확인 시점](art-release.md#clips)을 함께 기록했다.

| 단계 | 범위 | 단계 통과 조건 | 통과한 검증 이슈 |
| --- | --- | --- | --- |
| [Phase 12](artwork.md#phase-12) | 비교 도구와 충돌 기준선 | 10장면 반복 촬영과 접촉 감사에서 정상 사례와 실패 사례를 구별한다. | [#100](https://github.com/SaehwanPark/drive-lets-drive/issues/100) |
| [Phase 13](artwork.md#phase-13) | 차량과 바퀴의 움직임 | 8차종의 외관과 접지 표현을 개선하고 동일 입력의 차체 반응을 유지한다. | [#103](https://github.com/SaehwanPark/drive-lets-drive/issues/103) |
| [Phase 14](artwork.md#phase-14) | 세 서킷의 노면과 주변 환경 | 6장면, 144조건 완주, 192건 연습 재시작과 고스트 검증을 통과한다. | [#107](https://github.com/SaehwanPark/drive-lets-drive/issues/107) |
| [Phase 15](artwork.md#phase-15) | 필라델피아 거리와 교통 | 4장면과 기둥 파손·교통·면허·정산을 확인한다. | [#110](https://github.com/SaehwanPark/drive-lets-drive/issues/110) |
| [Phase 16](artwork.md#phase-16) | 빛과 카메라 | 주야간 가독성과 HUD를 보존하고 양쪽 렌더러에서 프레임 예산을 지킨다. | [#113](https://github.com/SaehwanPark/drive-lets-drive/issues/113) |
| [Phase 17](artwork.md#phase-17) | 최종 후보와 검증 보고서 | 동일 후보의 화면·장거리 회귀·음향 포함 영상과 배포 자료를 대조한다. | [#116](https://github.com/SaehwanPark/drive-lets-drive/issues/116) |

## 1. 마일스톤 기반 6단계 로드맵

**v1.0.0 · 데스크톱 Chrome** — [Phase 4](phase-4.md)와 [Phase 5](phase-5.md)를 마쳤다. [GitHub Pages](https://saehwanpark.github.io/drive-lets-drive/)에서 실행할 수 있다. [출시 검증](validation-1.0.0.md)은 WebGPU·WebGL2의 주행과 정산, [릴리스](https://github.com/SaehwanPark/drive-lets-drive/releases/tag/v1.0.0)는 배포 파일과 공개 주소의 대조 결과를 담는다.

**출시 이후 변경 사항**은 [주행·설정·언어 개선 검증](quality.md)과 [차체·거리·야간 조명 전후 비교](visual-comparison.md)에 기록했다. [1.9.1 통합 검증](validation-1.9.1.md)에서 기존 저장 파일과 전체 경로, 실제 시간 주행 결과를 확인할 수 있다. [1.10.0~1.13.0 도심 주행 검증](road-tests.md)에 #40~#43의 키보드 회전, 위험 접근 대응, 화면 내 교통 유지와 기둥 파손 결과를 정리했다.

**1.14.1~1.18.1**에서 [접지와 드라이빙 센터](driving-center.md)를 추가했다. 신규 운전자는 기능 시험과 필라델피아 도로주행을 통과하면 영업을 시작한다. 기존 정상 저장과 백업은 면허를 인정한다. 휠스핀 개선과 연습·시험, 진행 저장을 검증하고 같은 코스에서 8차종의 72개 조건을 비교했다.

**1.19.0**에서 [저속 접지와 키보드 가속](driving-center.md)을 조정했다. 드라이빙 센터와 시내에서 계기판 65km/h까지 네 바퀴가 구르도록 하고 W·↑를 계속 누르면 코너 진입과 탈출에 맞춰 가속량을 조절한다. 순정과 전 부품 2단계의 576조건, 순정 코스 72조건과 Chrome 두 렌더링 경로에서 검증했다.

**1.19.1**에서 [직선 가속과 접지 회복](driving-center.md)을 보완했다. W·↑를 유지한 채 변속하거나 자갈과 선로를 통과할 때 바퀴별 접지 여유에 맞춰 페달을 조절한다. 탄성 범위 안에서 작동하는 구동륜은 접지 이용률이 높아도 마찰 경고를 내지 않는다.

**1.20.0**에서 [코너 재가속과 마우스 복귀](driving-center.md)를 조정했다. 주행 중 다시 가속할 때 가볍게 밟고, 앞이 밀리거나 뒤가 돌아가는 움직임을 줄였다. 마우스를 멈추면 중립으로 돌아오고 반대 방향으로 살짝 움직이면 더 빨리 풀린다. 연습과 두 시험에서도 시내와 같은 마우스·앞바퀴 눈금을 보여 준다.

[솔로 서킷 초기 계획](circuit-roadmap.md)에서 Phase 6~11의 통과 기준과 구현 이슈 19건을 확인할 수 있다. 아래는 단계별 실제 결과다.

**Phase 11 · 1.25.0 완료** · [144회 완주와 720회 기동 기준선, 조정 전후](circuit-tuning.md)에 따라 급제동과 코너 탈출 시 접지를 개선했다. [통합 검증](circuit-release.md)에서 세 종류 입력의 조정 전후 432쌍, 별도 시드의 연속 720랩, 두 Chrome 경로의 기록과 고스트, 주야간 성능, 면허와 영업 저장을 확인했다.

**Phase 10** · [세 코스의 코너와 섹터 연습, 고스트, 코너 안내와 보닛 시점](circuit-driving.md)을 추가하고 [재시작·기록 격리 및 주야간 성능](circuit-validation.md)을 확인했다.

**Phase 9** · [1968년 남쪽 코스](circuit-sources.md)를 복원하고 [급경사 복구](circuit-validation.md)를 확인했다.

**Phase 8** · [북쪽 코스의 T13 계측과 구간별 하중](circuit-validation.md)을 확인했다.

**Phase 7** · [GP 자유 주행과 타임 어택](circuit-validation.md)을 첫 화면에 연결했다.

**Phase 6** · [3D 시험장과 AI 실입력 검증](circuit-validation.md)을 통과했다.

**v0.4.1 당시 판정** — Phase 3에서 게임 시스템을 동결했다. 미니 시티 27건, 필라델피아 256조건과 전체 1,892쌍의 순정 FF·혼합 조건 주행, 자연 배차 24회에서 684건 정산, 실제 정산 기반 최종 차량 구매와 재접속을 확인했다. [검증 기록](validation-0.4.1.md)에 조건·수치·반례·재현 명령을 남겼다. 아래 버전별 수치는 각 버전 당시의 기록이다.

**Chrome v1.0 범위** — [개발 기록과 PR](https://github.com/SaehwanPark/drive-lets-drive/issues/6)을 공개했다. 데스크톱 Google Chrome의 WebGPU 기본 경로와 WebGL2 폴백, GitHub Pages 및 동일한 정적 ZIP을 대상으로 한다. Safari·Firefox는 별도 호환성 작업이다. itch.io 배포·스토어 자료·플랫폼 QA는 제품이 충분히 성숙한 뒤 별도로 검토한다.

**사람 주행 평가는 비동기·선택 사항이다.** 직접 주행, 외부 참가자 평가, 차종·영상 비교와 주관적 손맛·재미·멀미는 [선택 기록지](human-playtest.md)에 따로 남긴다. 미실시 상태로도 다음 Phase 진입·병합·v1.0 배포가 가능하다. 자동 검사를 사람 평가로 집계하지 않는다. 과거 버전의 `Human Check`는 당시 기록이다.

**Phase 4 진입 근거** — 위 범위에서 Phase 0~3의 자동 검증과 배포 기준을 충족했다. 이후에는 시청각 개선, 첫 진입·설정·복구, 패키징과 검증에 집중했다.

### Phase 0: 엔진 스캐폴딩 및 자동 배포 환경
> **목표:** 프로젝트의 뼈대, 성능 원칙, 헤드리스 실행 경계, 오픈소스 관리 및 자동 배포 파이프라인을 최초에 확립한다.

* **핵심 산출물:**
  * Vite + TypeScript + Three.js(`WebGPURenderer` + WebGL2 폴백) + Rapier 싱글스레드 WASM 초기화.
  * 120Hz 고정 타임스텝 루프, 제로 할당 유틸리티, 분리형 DOM HUD 레이어.
  * DOM·렌더러·오디오 없이 Node.js에서 동일 120Hz 루프를 구동할 수 있는 **헤드리스 시뮬레이션 코어 경계** 및 결정론적 시드/입력 로그 기반 최소 스모크 러너(개발 전용, 프로덕션 번들 제외).
  * `LICENSE`(MIT), `assets-manifest.json`, GitHub Actions 기반 GitHub Pages 자동 배포 파이프라인.
* **Pass Gate (통과 기준):** 빈 3D 씬에서 물리 박스가 120Hz로 안정 작동하고, 동일 시뮬레이션 코어가 헤드리스 스모크 러너에서도 브라우저 없이 안정 스텝을 완료하며, `main` 푸시 시 GitHub Pages에 1분 내 자동 배포되고 FPS/메모리 디버그 오버레이가 정상 출력됨.
  * *당시 상태 (`v0.2.0`):* 로컬 코드·120Hz 물리 박스/헤드리스 스모크·실브라우저(`WebGPU→WebGL2`) FPS/드로우 콜/메모리 오버레이·배포 워크플로(`.github/workflows/deploy-pages.yml`) 구현 완료. 원격 `main` 푸시 및 GitHub Pages 활성화(Actions 소스) 후 실배포 시간 확인 필요.

**v0.4.1 확인 결과** — Phase 0 배포 기준을 충족했다. [PR #4](https://github.com/SaehwanPark/drive-lets-drive/pull/4)의 `main` 반영 후 [Pages 공개 주소](https://saehwanpark.github.io/drive-lets-drive/)에서 Chrome으로 42.8초에 호출 수락, 46.6초에 21km/h 주행을 확인했다. [배포 작업](https://github.com/SaehwanPark/drive-lets-drive/actions/runs/50581419635)은 48초에 끝났다. [배포 기록](validation-0.4.1.md#공개-배포와-chrome-주행)에 빌드와 시각, 전송량을 남겼다.

---

### Phase 1: 화이트박스 '손맛' 프로토타입
> **목표:** 도시 그래픽 없이 회색 테스트 트랙 위에서 **포르자–포르셰 언리시드급 주행감**만 집요하게 완성하고, AI 자동 검증 하네스를 연결한다.

* **핵심 산출물:**
  * 4륜 레이캐스트 서스펜션, 가감속 하중 이동(피치/롤 1.3~1.5배 시각 과장), Wide Slip Plateau 타이어 그립 곡선, 충돌 전복 방지 댐핑.
  * 키보드 속도 감응형 조향, 자동 카운터스티어, 마우스 스티어링/프리룩, Gamepad API 기본 입력.
  * 2단계 타이어 마찰음(Scrubbing → Skid) 및 다중 레이어 RPM 엔진음 프로토타입.
  * 노면 마찰계수 테스트 패드(아스팔트 / 자갈길 / 트롤리 선로).
  * **최소 헤드리스 MCP 서버(개발 전용 `stdio`) 및 리플레이 로그:** `reset`, `step`, `get_snapshot`, `get_events`, `load_preset`, `capture_replay`를 노출해 AI 테스트 플레이어가 가감속·정속 코너링·풀브레이킹·노면 전환·연석 충돌 시나리오를 자동 주행하고 이상치(NaN·전복·비정상 스핀/속도 폭주)를 사전 검출.
* **Pass Gate (통과 기준):** AI 테스트 플레이어(`.agents/skills/ai-playtest`)의 회색 트랙 자동 시나리오(3종 노면·구동계 프리셋 스위프 포함)에서 치명적 물리 이상 0건.
  * 선택 평가에서 한 차량으로 10분 이상 주행해 키보드와 마우스의 제동·하중 이동·코너 탈출 감각을 기록할 수 있다.
  * *당시 상태 (`v0.2.0`):* 헤드리스/MCP 도구 6종 및 AI 자동 시나리오 18/18 통과(치명적 물리 이상 0건). 주관적 '손맛'·10분 연속 주행(키보드/마우스) 판정은 `Human Check`로 대기.

---

### Phase 2: 코어 루프 버티컬 슬라이스
> **목표:** 4×4 블록 규모의 임시 미니 시티에서 게임의 처음부터 끝까지 한 사이클이 돌아가는 상태를 자동 주행으로 검증한다.

* **핵심 산출물:**
  * 방향성 도로 그래프(Road Graph) + 유턴 페널티가 적용된 동적 A* 내비게이션 + 이탈 재탐색 + 3D 바닥 가이드 라인.
  * 간소화 IDM 기반 5종 NPC 아키타입(방향지시등 예고 포함), 시분할 AI(10Hz), 하이브리드 물리 전환, 교착 방지 타이머.
  * 자동 커브 정차 시퀀스(Kinematic 보간 + 비상등 점멸 + 진입 방식 판정 + 가속 키 딜레이 캔슬).
  * 승객 티어 3종(일반/VIP, 지각 임박, 스릴 선호)의 호출 수락 → 운송 → G-force/위험 배율 정산 루프.
  * **MCP 코어 루프 시나리오 확장:** `list_scenarios`, `spawn_call`, `trigger_trouble`, 내비 경로/정산 이벤트 스냅샷을 추가해 AI 테스트 플레이어가 승객 티어별 연속 운송, 이탈 재탐색(유턴 강요 방지), 자동 정차(`Smooth`/`Skid`/`Stylish` 및 `W` 캔슬), 정차 중 추돌 면제, 교착 해제 타이머를 헤드리스로 자동 검증.
* **Pass Gate (통과 기준):** AI 헤드리스/MCP 테스트에서 3종 승객 티어 각 3회 이상 연속 호출 완주·교착/재탐색 회귀 0건.
  * 선택 평가에서 첫 방문자가 도움 없이 3건을 완주하는지와 재미에 관한 의견을 기록할 수 있다.
  * *당시 상태 (`v0.3.0`):* 4×4 미니 시티·공유 도로 그래프·동적 A*·IDM 5종 NPC·자동 커브 정차·승객 티어 3종·3계층 내비게이션 HUD/오디오 및 MCP 9종 도구 구현 완료. 멀티 시드(`20261219`, `1337`, `99999`) AI 헤드리스 스위트에서 3종 티어 각 3회 정산(위치 보정 허용) 및 교착/재탐색/정차 면제/스마트 우회 8/8 통과(Phase 1 18/18 포함, 치명적 물리 이상 0건). 외부 공유 플레이테스트("별도 설명 없이 3회 이상 연속 호출 완주 + 재미 피드백") 및 Phase 1 주관적 손맛·Phase 0 원격 배포 확인은 `Human Check`로 대기.

---

### Phase 3: 필라델피아 압축 맵 및 콘텐츠 확장 (Feature Freeze)
> **목표:** 임시 맵을 실제 필라델피아 2×2km 무대로 교체하고 차량 성장·동적 도시 시스템을 완성한 뒤 **기능 추가를 동결(Feature Freeze)**한다.

* **핵심 산출물:**
  * 직접 설계한 OSM 태그 GeoJSON 기반 필라델피아 4대 구역(센터 시티/브로드 St, 파크웨이/켈리 드라이브, 올드 시티/사우스 필리, I-676 일부) 및 핵심 랜드마크 5~6종 배치.
  * 200m×200m 공간 청크 분할 및 도시 데이터 팩(City Data Pack) 구조 분리.
  * FF / FR / AWD / RR 개성이 뚜렷한 차량 8종 및 성능 대 승차감 트레이드오프 튜닝 시스템.
  * 4단계 시간대(출근·주간·퇴근·심야) 순환, 시간대별 교통 밀도, 랜덤 트러블(사고·공사·정체) 및 스마트 우회 보상.
  * **헤드리스 전 구역 소크(Soak) & 밸런스 스위프:** MCP/CLI 러너로 4대 구역×4시간대×차종/튜닝 조합에 걸쳐 대량 호출·랜덤 트러블·청크(3×3) 경계 통과를 자동 실행해 도달 불가 호출, 끼임/맵 이탈, 영구 교착, 비정상 경제·ETA 편차를 조기 검출.
* **Pass Gate (통과 기준):** AI 헤드리스 소크 스위프에서 4개 구역 전 범위의 도달 불가 호출·끼임/낙하·NaN·영구 교착 0건을 통과하고, 스타터 차량에서 엔드게임 차량까지의 경제·성장 루프가 끊김 없이 작동함. **이 시점 이후 신규 기능 추가 금지.**
  * *당시 상태 (`v0.4.0`, Feature Freeze):* `uv` 기반 오프라인 OSM 파이프라인(`tools/osm-pipeline/`)으로 2×2km 압축 필라델피아 City Data Pack(234노드·552방향성 엣지·44커브 앵커·199건물·6랜드마크·28포트홀·10×10 200m 청크)을 생성하고, 3×3 정적 콜라이더 청크 활성화·8차종(`FF/FR/AWD/RR` 각 2종)·성능 대 승차감 튜닝 트레이드오프·스타터→엔드게임 경제/세이브·4단계 시간대 순환·랜덤 트러블·Garage UI·MCP `scene: "philly"` 확장을 구현 완료. `npm run soak` 7/7 통과(1,892/1,892 앵커 쌍 도달 가능, 3×3 활성 콜라이더 7~40/243, 4구역×4시간대 16개 표본 통과(표본 전체에 8차종 분산), 치명적 이상 0건), Phase 1 30/30 및 Phase 2 8/8 회귀 통과, 실브라우저(`WebGPU→WebGL2`) 71~73 드로우 콜/20,717 삼각형 확인. **이 시점 이후 v1.0까지 신규 기능 추가 동결(Feature Freeze).** 주관적 손맛·실기기 GPU 60fps·외부 공유 플레이테스트·원격 GitHub Pages 배포 확인은 `Human Check`로 대기.

#### Phase 2~3 검증 보완 결과

| v0.4.0에서 확인한 한계 | v0.4.1 확인 결과 | 재현 경로 |
|---|---|---|
| 미니 시티와 필라델피아에서 위치 보정 뒤에도 정산 가능 | 기존 검사에서 보정한 정산을 별도 집계한다. 연속 운송은 최초 배치 뒤 차량 이동 API 호출, 리셋, 시간 초과, 끼임, 물리 이상과 정산 불일치를 실패로 기록한다. 미니 시티는 3시드×3티어×연속 3건을 통과했다. | [공통 판정](../dev/headless/continuous.ts) · [보정 후 정산 반례](../tests/continuous.test.ts) |
| 1,892쌍은 그래프만 검사하고 16개 표본은 자동 트러블을 끔 | 서로 다른 44개 앵커의 1,892개 순서쌍을 주간 순정 FF로 모두 완주했다. 같은 경로에 차종·시간대·모드·승객·부품 864조건을 분산해 다시 1,892건을 정산했다. 구역 간 4경로×4시간대×8차종×2세팅 256회도 자동 트러블을 켜고 완주했다. 세 검사 모두 미해결 교착은 0건이었다. | [전체 경로](../dev/headless/anchors.ts) · [세팅 비교](../dev/headless/matrix.ts) |
| 모의 수입만으로 성장 검사 | 잔액 $0에서 20건 정산으로 $2,017을 벌어 터보와 최종 RR을 구매했다. 저장 후 잔액 $27에서 다음 호출까지 마쳐 $136을 확인했다. [Chrome 기본 배차](validation-0.4.1.md#chrome에서-빈-지갑으로-시작해-최종-차량-구매하기)는 FF 9건으로 $2,018을 벌고 같은 두 구매 뒤 재접속해 RR로 1건을 더 정산했다. | [성장·복원](../dev/headless/journeys.ts) · [브라우저 차고](../dev/browser/smoke.ts) |

[장거리 검사](../dev/headless/long-journeys.ts)는 자동 시간대 순환과 자연 배차를 함께 켰다. 기본 시작 위치에서 각 2시간 이상 달린 24회에서 승객 684명을 운송했다. 585건이 ETA 안에 도착했다. 위치 보정·리셋은 없었고 한 번은 운전 입력으로 후진해 빠져나왔다.

[별도 승객 비교](validation-0.4.1.md#같은-경로에서-승객과-가감속을-바꾼-경우)에서는 동일한 조건에서 운전 방식과 승객만 바꿔 768건을 주행했다. 이 중 765건이 수락 후 240초 안에 정산됐다. 같은 FF 한 경로에서 세 승객이 시간 초과했으며, 최초 입력을 대조한 연장 관찰에서 265.12초에 정산했다. 가감속을 제한한 같은 경로에서는 충돌 없이 136.45초에 정산했다.

실패 시 커밋·시드·호출 ID·출발/도착 앵커·최초 실패 틱·입력 로그를 보관한다. [독립 표본 검사](../dev/headless/soak.ts)의 보정 정산과 모의 수입은 연속 운송·실제 구매 통계에서 제외한다.

**기존 렌더링 예산 점검** — 21대9 화면에서 기존 100회 한도를 초과한 사례를 수정했다. 6건 운송 중 41,405프레임의 최고치는 WebGPU에서 112회에서 76회로 줄었고 WebGL2도 76회였다. [로컬 계측 기록](validation-0.4.1.md#드로우-콜과-프레임-간격)은 기준 기기에서의 Phase 4 성능 판정과 구분한다.

#### 차량 선택·업그레이드 체감 검증

[8차종 × 3모드 검사](../dev/headless/scenarios.ts)와 [부품 계약 테스트](../tests/upgrades-progression.test.ts)에 [동일 입력 측정](../dev/headless/handling.ts) 및 [승객 감점 대조](../dev/headless/comfort.ts)를 추가했다. 아래 1~3의 자동 검사 결과와 4의 선택적 사람 판정을 구분한다.

1. **차종 비교** — [제안서 §7.1](project-proposal.md#71-같은-조작에서-달라지는-차량-반응)의 순정 8대를 같은 모드·노면·진입 속도에서 동일한 120Hz 입력으로 비교한다. 일정 조향, 좌우 전환, 코너 탈출 가속, 선회 중 가속 해제 순으로 앞바퀴 조향각과 차체 반응(회전 반경·요 각속도·슬립각·탈출 속도)을 함께 기록한다.
2. **부품별 비교** — 각 차에서 순정과 한 부품만 1단계·2단계로 바꾼 설정을 비교한다(차당 9개, 총 72개). [제안서 §7.2](project-proposal.md#72-부품-하나를-바꿨을-때)의 항목을 측정하고, 차고 설명과 실제 효과가 일치하는지 확인한다. 특히 선로 보정값과 최종 접지력, 스프링과 안티롤 강성 수치를 구분한다.
3. **차고·저장 회귀** — A차 강화 → B차 선택 → A차 재선택 → 저장 후 재접속 순으로 진행한다. B차의 기존 설정이 유지되고 A차의 강화 효과가 중복 없이 복원되는지 같은 입력으로 대조한다.
4. **사람 판정(비동기·선택)** — 차명과 점수를 가리고 같은 구동 방식 두 차의 순서를 바꿔 반복 주행한다. 운전자가 어느 구간에서 조향·제동·가속을 어떻게 바꿨는지 설명하고 관측값과 일치하면 해당 차이의 체감을 확인한 것으로 기록한다. 구분하기 어려운 차종 쌍이나 부품은 따로 남겨 기존 프리셋 조정과 차고 설명 수정을 검토한다.

---

### Phase 4: AA급 체감 시청각 폴리싱 및 최적화

**v0.8.1 · Chrome 통과** — [시청각·프레임·전송량과 할당 기록](phase-4.md). M3 Max의 통합 GPU에서 WebGPU·WebGL2 기본 주행과 DRS 조절 주행 총 43,204프레임의 p95·p99가 모두 16.8ms 이내였다. 최대 73콜, 첫 전송량 약 2.09MB, 동시 음원 최대 16개, HUD 48쌍 일치. 주관적 체감은 미판정이며 힙 할당은 남아 있다.

> **목표:** 완성된 기능을 '오픈소스 데모'에서 **상업 인디 게임 수준의 시청각적 퀄리티와 60fps 안정성**으로 끌어올린다.

* **핵심 산출물:**
  * **실경과 주행 영상 비교:** [제안서 §5.3](project-proposal.md#53-실제-필라델피아-거리에서-살릴-단서)의 사진을 네 장면의 비교표에 붙이고 구역마다 닮은 점과 어색한 점을 하나씩 기록한다. 브로드 스트리트와 파크웨이에서 같은 차량으로 60km/h를 유지한 영상을 먼저 비교해 풍경이 주는 속도감 차이를 확인한다. 물리와 카메라를 고정해 주변 배치를 비교한 뒤, 같은 입력으로 시야각과 추적 거리를 각각 조정해 제동 지점·코너 출구의 가림을 확인한다. 체감과 멀미는 선택 평가로 둔다.
  * **스크린샷 비교표:** [제안서 §8.1](project-proposal.md#81-주행-스크린샷으로-비교하는-시각적-완성도)의 네 장면을 폴리싱 전에 캡처한다. *Forza Horizon 5*와 나란히 보고 장면별로 재질 반사·접지 그림자·노을의 거리감·야간 명암을 점검한다. *Motor Town*과는 주행 가독성과 매력을 비교한다. 같은 조건에서 다시 촬영해 전후 화면과 판정 근거를 함께 남긴다.
  * NPC 블롭 섀도우, 야간 가로등 라이트 풀 데칼, 건물 창문 인테리어 매핑 쉐이더, 젖은/마모된 아스팔트 거칠기 대비, 시간대별 HDRI 및 거리 안개 컬러 그레이딩.
  * 오디오 보이스 가상화, 턴바이턴 오디오 큐, 라디오 채널 스트리밍 BGM, 승객 탑승/정산 사운드 폴리싱.
  * `gltfpack`(Meshopt) + KTX2 텍스처 일괄 압축, `BatchedMesh`/`InstancedMesh` 정리, 기존 [DRS](../src/renderer/create-renderer.ts)의 부하 대응과 복귀 검증.
  * **개발용 실브라우저 어댑터 연계 점검(선택):** 헤드리스가 검증할 수 없는 렌더링·UX 항목(드로우 콜, DRS 동작, 시간대별 명도 대비, DOM HUD 가독성, 3D 쉐브론/커브 존 시인성)을 Playwright/CDP 등 개발 전용 브라우저 브리지로 자동 캡처·계측해 실기기 프로파일링과 병행.
* **Pass Gate (통과 기준):** 내장 GPU 노트북에서 혼잡 시간대 60fps 목표, 프레임당 드로우 콜 최대 100회, 첫 진입 전송량 20MB 이하. DRS 작동 중에도 같은 기준을 적용한다.
  * **측정안:** 기기·브라우저·해상도·DPR·시드를 고정하고 WebGPU와 WebGL2 각각에서 예열 후 퇴근길 도심→청크 경계→승하차를 3분씩 주행한다. 60Hz 화면 기준 프레임 간격 p95 ≤17ms, p99 ≤33.4ms를 제안한다. [HUD 평균](../src/renderer/perf-stats.ts#L35)은 500ms 초과 프레임을 제외하므로 원본 프레임 간격에서 최댓값과 끊김 위치도 기록한다. 콜드 로드 전송량과 [dist 전체 20MiB 검사](../scripts/check-boundaries.mjs)는 따로 보고한다.
  * **할당 점검** — v0.4.1에서 [매 틱 시간대 갱신](../src/core/city-simulation.ts#L275)에 [출력 버퍼](../src/shared/time-cycle.ts#L173)를 쓰고 [매 프레임 렌더 입력](https://github.com/SaehwanPark/drive-lets-drive/blob/652c882/src/main.ts#L662)을 재사용한다. 강체 물리와 교통 처리를 수정한 뒤 [동일 입력 36,000틱의 Node 측정](validation-0.4.1.md#물리와-교통의-할당-비용)에서 틱당 할당량 중앙값은 190,841바이트에서 16,144바이트로 줄었다. 차량 상태와 거리 계산을 추가로 정리한 [별도 비교](validation-0.4.1.md#차량-상태-재사용과-교통-거리-계산)에서 15,921바이트에서 13,905바이트로 줄었다. [브라우저 표본](validation-0.4.1.md#브라우저에서-발생한-할당)에서 렌더링·HUD·오디오를 포함한 할당이 여전히 관측된다.
  * **시각적 비교:** 네 장면의 가독성과 매력을 제안서 §8.1 제안 기준으로 각각 판정한다. 포르자에서 참고한 표현이 개선됐는지 전후 화면으로 확인한다. 사람의 선호도와 조건이 다른 비교는 미판정으로 두고 가독성 결함은 우선 수정한다. 개선 컷을 얻은 설정에서 프레임·드로우 콜 예산도 다시 확인한다.
  * **속도감 비교:** [제안서 §3.4](project-proposal.md#34-풍경과-시야로-전달하는-속도감)의 기준으로 같은 구간의 40·80·120km/h 영상을 같은 시점·배속으로 녹화한다. 선택 평가에서는 속도계를 가리고 무음으로 순서를 섞어 체감 속도 순위와 근거를 묻는다. 음향을 켠 10분 이상 직접 주행에서 가속·제동·코너 탈출·저속 정차를 반복한다. 변경 전보다 제동 지점을 더 자주 놓치거나 조향 보정·시야 가림·멀미가 늘면 해당 연출을 재조정한다.
  * **시청각 판정:** 자동 주행에서 같은 시점의 주간·노을·심야 화면을 남긴다. DRS 최저 배율에서도 HUD가 선명하고, 혼잡 시 공간 음원은 최대 16개 이내이며 타이어 한계·회전 안내가 각각 동작하고 엔진·교통음에 묻히지 않도록 믹스를 점검한다. [제안서 §9.1](project-proposal.md#91-사람-주행에서-확인할-품질-기준)의 체감 판정은 선택 사항이다.

---

### Phase 5: Chrome v1.0 패키징 및 GitHub Pages 공개

**v1.0.0 · Chrome 통과** — [출시 검증](validation-1.0.0.md) · [PR #19](https://github.com/SaehwanPark/drive-lets-drive/pull/19). 회귀 검사 113개, 기본·혼합 전체 경로 각각 1,892건, 장기 주행 24회와 MCP 9개 도구가 통과했다. 출시 ZIP 4,080,834바이트에서 WebGPU 34분 33.698초, WebGL2 34분 33.424초 동안 실제 시간으로 주행했다. 각각 6건의 정산·저장과 새로고침 후 상태가 일치했다. [측정 기기에서 43,204프레임](validation-1.0.0.md#퇴근길-실시간-성능)의 p99는 16.8ms였다. 힙 할당과 보급형 기기 성능은 별도로 추적한다.

> **목표:** 첫인상, 편의성, Chrome 호환성과 출처 표시를 마무리하고 재현 가능한 정적 패키지를 공개한다.

* **핵심 산출물:**
  * 브로드 스트리트를 실시간으로 비추는 라이브 타이틀 화면 + 설명창 없이 자연스럽게 조작을 익히는 첫 인트로 콜.
  * 그래픽 프리셋·조작 감도·오디오 믹서 설정 메뉴, 리스폰(끼임 탈출) 버튼, 세이브 백업, `assets-manifest.json` 연동 자동 크레딧/라이선스 모달.
  * **릴리즈 전 AI 회귀 스위트 및 프로덕션 격리 확인:** 헤드리스/MCP 시나리오 회귀 테스트와 실브라우저 스모크(인트로 콜, 리스폰, 세이브 내보내기/불러오기, 크레딧 모달)를 실행하고, 최종 빌드/ZIP에 MCP·테스트 브리지 코드가 포함되지 않았음을 확인.
  * Chrome 두 렌더링 경로에서 타이틀·주행·복구를 검사하고, 공개 주소 및 압축 해제본으로 배포 누락을 확인한다. 조작 가이드와 검증 기록을 저장소에 남긴다.
* **Pass Gate (통과 기준):** AI 회귀 스위트 통과, 최종 ZIP 50MB 이하, 라이선스 대조와 프로덕션 격리 확인. 배포용 빌드를 데스크톱 Chrome에서 실제 시간으로 30분 이상 연속 재생해 치명적 오류 없이 정산·저장·재접속을 확인한다. 가속 재생은 이 시간을 대체하지 않는다.
  * v0.4.1에서 [디버그 튜닝 패널](https://github.com/SaehwanPark/drive-lets-drive/blob/652c882/src/main.ts#L437)과 단축키를 개발 환경으로 한정했다. [브라우저 검사](../dev/browser/smoke.ts)에서 프로덕션의 패널 부재와 정상적인 차고 구매·튜닝 경로를 계속 확인한다.
  * Chrome에서 잠금 해제 즉시 일시정지, 클릭 복귀 후 입력·음향 재개, 리스폰과 저장 복구를 확인한다. 손상된 백업을 불러와도 기존 진행 상태가 유지되어야 한다.

---

## 2. 프론티어 AI 보조 개발 최적화 전략

AI의 빠른 코드 생성 속도가 오히려 아키텍처 오염이나 스코프 폭발로 이어지지 않도록 다음 5가지 규칙을 적용한다.

1. **문서 기반 컨텍스트 고정(Docs-as-Context):** 본 `docs/` 폴더의 3개 문서를 단일 진실 공급원(SSOT)으로 유지하고, AI에게 구현을 요청할 때 항상 관련 문서 섹션과 TypeScript 인터페이스 계약을 먼저 제시한다.
2. **물리 튜닝은 인터랙티브 디버그 UI로:** AI가 코드로 작성한 물리 수식(그립 곡선, 서스펜션 댐핑, 어시스트 곡선)은 숫자만 봐서는 손맛을 알 수 없다. Phase 1 시작과 동시에 **Tweakpane / lil-gui 디버그 패널**을 붙이고 JSON 프리셋 내보내기 기능을 만들어, AI 헤드리스 스위프와 별도로 원하는 시점에 운전자가 손맛을 기록할 수 있다.
3. **자동화 스크립트 적극 위임:** OSM GeoJSON → 도로 그래프 변환기, `gltfpack`/KTX2 일괄 압축 스크립트, `assets-manifest.json` → `ASSETS_LICENSE.md` 생성기 같은 파이프라인 도구는 AI에게 위임해 제작 시간을 극단적으로 단축한다.
4. **엄격한 모듈 경계 유지:** `Physics`, `Traffic`, `Navigation`, `Audio`, `Renderer`, `HUD` 모듈 간 직접 참조를 금지하고 경량 이벤트 버스 또는 읽기 전용 상태 스냅샷으로 통신하게 강제하여 AI가 수정할 때 사이드 이펙트를 최소화한다.
5. **헤드리스/MCP 기반 AI 테스트 플레이 적극 도입:** Phase 1부터 개발 전용 헤드리스 시뮬레이션·MCP 인터페이스([`docs/technological-considerations.md`](technological-considerations.md) §1.2)와 [`.agents/skills/ai-playtest/SKILL.md`](../.agents/skills/ai-playtest/SKILL.md) 스킬을 사용해 **물리 이상치·교착·이탈 재탐색·자동 정차·맵 도달성·밸런스**를 결정론적 시드·리플레이로 반복 검증한다. 실브라우저 QA는 자동 회귀를 보완한다. 손맛과 재미는 선택적 사람 평가에서만 기록한다.

---

## 3. 핵심 리스크 및 대응 매트릭스

**Minor · 유지보수:** [차량 물리 단계](../src/physics/vehicle-rig.ts#L595)가 약 450줄에 걸쳐 여러 계산을 수행한다. 해당 구간을 수정할 때만 계산 단위로 분리하고, 동일 입력 리플레이로 결과와 연산 순서를 대조한다. 이 과정에서 틱마다 임시 객체가 생기지 않도록 한다.

| 리스크 항목 | 발생 가능성 | 영향도 | 사전 대응 전략 |
|---|---|---|---|
| **스코프 크립 (기능 무한 확장)** | 높음 | 치명적 | Phase 3 종료 시점 **Feature Freeze** 강제. 타 도시 추가나 멀티플레이는 v1.0 이후로 완전 격리. |
| **심케이드 물리 튜닝 지옥** | 높음 | 높음 | Phase 1 Pass Gate에서 타 시스템과 분리해 단독 검증. *DrivePhysicsLab* 구조 참고, AI 이상치 스위프 + 실시간 튜닝 UI 활용. |
| **에셋 플립(이질감) 발생** | 중간 | 높음 | 모든 외부 에셋에 Blender 10분 정규화 규칙 적용 + 통일된 시간대별 HDRI·포스트프로세싱·안개로 색감 통합. |
| **교통 AI 교착 및 억울한 사고** | 중간 | 높음 | 모든 NPC 행동에 1.5~2초 사전 예고 의무화 + 8~10초 교착 해제 타이머 + 정차 중 추돌 페널티 면제 + 헤드리스 소크 스위프로 조기 검출. |
| **AI 테스트 플레이 맹신 / 헤드리스–브라우저 괴리** | 중간 | 높음 | 수치 통과와 선택적 사람 평가를 따로 기록. 렌더링·오디오·iframe 동작은 실브라우저 점검으로 보완하고 MCP 코드는 개발 전용으로 격리. |
| **브라우저 입력·저장 제한** | 중간 | 중간 | 싱글스레드 Rapier WASM 고정, Pointer Lock 해제 시 자동 일시정지, Chrome에서 잠금 거부·저장 실패와 복귀 확인. |
