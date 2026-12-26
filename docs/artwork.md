# 운전하자운전 주행 화면과 몰입도 개선 계획

**후속 계획** · [Phase 63~77](roadmap.md#av)은 1.84.1과 직전 통과본을 비교한다. 아래 기준은 12~17의 재현용이다.

**Phase 12~17 완료** · [1.39.0 최종 판정](art-release.md) · [열 장면 비교](art-release.md#views) · [주행 영상과 소리](art-release.md#clips) · [장면별 참고 화면과 관찰 기록](art-reference.md)

[전체 로드맵](roadmap.md#post-launch) · [도심 전후 비교](visual-comparison.md) · [도심 충돌 검증](road-tests.md) · [서킷 통합 검증](circuit-release.md) · [코스 복원 범위](circuit-sources.md)

[Phase 12 기준선과 재현 명령](art-baseline.md) · [Phase 13 차량과 바퀴](art-vehicles.md) · [방호벽 수정 후 물리 3 기준선](art-rails.md) · [Phase 14 노면과 서킷 환경](art-circuits.md) · [Phase 15 필라델피아 거리](art-city.md) · [Phase 16 조명과 카메라](art-light.md)

운전자가 어디서 제동하고 어느 경계까지 차를 붙일 수 있는지 화면에서 읽고, 그 예상대로 차가 반응하게 한다. 1.26.0을 기준으로 같은 비례의 두 시안을 비교해 1.27.0에서 반사와 재질을 구분하는 쪽을 선택했다.

## 무엇을 비교할까

| [브로드 개선 후](images/quality/28/broad-webgpu.webp) | [북쪽 카루셀](images/circuits/karussell.webp) |
| --- | --- |
| ![시청을 향해 달리는 FF](images/quality/28/broad-webgpu.webp) | ![경사진 콘크리트 노면을 도는 RR](images/circuits/karussell.webp) |
| 시청과 차선이 잘 보인다. 상가의 긴 창문 반복을 줄이면서 이 시야를 유지할 수 있을까? | 콘크리트 경사가 뚜렷하다. 숲에 깊이를 더하면서도 잔디 경계와 탈출 방향을 읽을 수 있을까? |

두 사진은 기존 자료로 빌드와 조건이 다르다. [주야간 고스트 화면](images/circuits/comparison-1.25.0.jpg)도 함께 참고한다. #20~#28의 [구현 결과](quality.md)를 반영한 기준선은 Phase 12에서 같은 빌드로 촬영했다.

| ID | 고정 장면 | 참고할 표현 | 유지할 주행 단서 |
| --- | --- | --- | --- |
| C1 | 브로드 12:30 | 점포 깊이와 도장 반사 | 시청·신호·횡단보도 |
| C2 | I-676 18:00 | 난간과 인접 차량의 거리 | 합류 차선과 NPC 윤곽 |
| C3 | 파크웨이 18:00 | 역광 속 수관과 원경 | 차선과 후미등 |
| C4 | 올드 시티 01:00 | 보도와 점포에 번지는 빛 | 승객·승차 위치·연석 |
| S1 | GP 피트 직선 낮 | 시설물의 크기와 재질 | 계측선·피트 경계 |
| S2 | GP 헤어핀 진입 낮 | 고무 흔적과 런오프 | 제동 표지·정점·출구 |
| S3 | 북쪽 고속 숲길 낮 | 사면과 숲의 깊이 | 정상 너머 진행 방향 |
| S4 | 북쪽 카루셀 낮 | 뱅크·콘크리트 이음새 | 바퀴와 경계의 상대 위치 |
| S5 | 북쪽 11km 부근 심야 | 전조등과 반사 표지 | 고스트 뒤 차선·방호벽 |
| S6 | 1968년 남쪽 급경사 낮 | 목재 시설과 계곡 | 도로 폭·경사·복귀 경로 |

[기존 네 장면의 원본 링크](phase-4.md#시간대와-정차-표식)에서 Forza Horizon 5의 재질과 Motor Town의 가독성을 이어서 본다. Taxi Life는 보행 공간, ACC와 Gran Turismo 7은 서킷 경계와 접지 그림자, Art of Rally와 Slow Roads는 형태 생략과 원경의 후보 자료다. 현대 시설을 1968년의 근거로 쓰지 않는다. 사진과 실경은 배치·비례, 주행 화면은 운전 중 가독성에 쓴다.

## 비교 절차

1. **처음 한 번** 장면별로 출처 URL, 촬영 조건, 확인일, 참고 영역, 관찰한 차이와 목표를 기록한다. 외부 이미지는 링크로 남긴다. 원본이 바뀌거나 목표를 재검토할 때 다시 확인한다.
2. **작업 중** 영향받는 장면만 참고작 관찰 기록·기준·후보 순서로 본다. HUD 포함 무손실 원본은 보관하고 검토에는 폭 480px 축소본부터 쓴다. 차이가 있거나 판단하기 어려운 부분만 원본 크기로 확대한다. 영상은 만들지 않는다.
3. **구현 PR 마감** 시 10장면의 축소 비교표를 갱신한다. 동일 입력을 재생해 바뀐 장면과 실패만 상세 검토한다. 각 장면에 목표, 전후 관찰값, 보호 지표, 판정과 근거 경로를 남긴다. 외부 작품과 다른 날씨·화각·차량 크기는 직접 비교에서 제외한다.
4. **Phase 17 최종 후보**에서만 짧은 영상과 게임 음향으로 프레임 사이의 변화와 동기를 확인한다. 기존 `capture:circuit`과 `test:browser:pace`의 지원 범위를 확인하고 빠진 장면·음향은 개발용 도구로 보완한다. 사람의 손맛·재미 평가는 선택 사항이다.

### 재현에 필요한 값

- 빌드 커밋과 패키지 해시, 물리·팩 버전, Chrome·GPU·백엔드, 해상도·DPR·DRS, 그래픽 설정, HUD 언어와 동작 줄이기를 저장한다. 기본 비교는 1280×720, DPR 1, DRS 100%, 같은 렌더러끼리 수행한다.
- 차량·부품·모드·보조·장치·시드·입력 해시, 틱·위치·방향·속도, 시각·교통·운송·고스트 상태와 카메라 변환을 기록한다. [도심 촬영 틱](visual-comparison.md)과 [서킷 입력](metrics/1.25.0-inputs)을 출발점으로 삼는다. 카메라 변경은 고정 시점 대조와 실제 변경 시점 평가를 분리한다.
- `art:city`와 `art:circuit`으로 재생하고 `art:compare`로 10장면 통합표를 만든다. `art:gate -- <이전> <이후> --preflight`는 접촉·시야 사전 검사다. 성능과 배포 검사는 [전체 재현 절차](art-vehicles.md#replay)를 따른다.

<a id="criteria"></a>

## 공통 판정 기준

**주행과 성능을 먼저 확인한다.** 필수 항목이 하나라도 실패하거나 미실행이면 단계 통과를 보류한다. 목표 영역 개선을 설명할 수 없으면 기존 표현을 유지한다. 변경 픽셀 수나 평균 밝기만으로 개선을 선언하지 않는다.

- **시야** — 제동점·회전 출구·승차점의 최초 가시 거리, 표식 가림 면적과 배경 대비를 고정 경로의 여러 틱에서 잰다. 같은 빌드 반복 편차를 기준으로 허용폭과 방향을 후보 제작 전에 기록한다. 새로 가려진 필수 단서는 실패다.
- **접촉** — 충돌면에 수직인 방향으로 보이는 표면과 실제 접촉점의 거리(m)를 잰다. 속도·접근각·좌우·대상별 최대치와 최초 접촉 틱, 충격량, 이후 속도·각속도·피치·롤·바퀴별 접지와 슬립을 보관한다. [공용 단면](../src/shared/circuit/ribbon.ts)과 [노면 판정](../src/physics/circuit-terrain.ts)을 함께 점검한다. 기존 관통·허공 충돌도 허용 오차로 흡수하지 않는다.
- **물리** — 120Hz 고정 입력과 같은 버전에서 시각 변경 전후의 궤적·접촉 이벤트·기록이 같아야 한다. 보정·리셋으로 실패를 숨기지 않는다. 실제 물리 수정이 필요하면 별도 변경으로 분리하고 [기동별 비교](circuit-tuning.md), 도심 회귀와 기록·고스트 버전 분리를 검증한 뒤 기준선을 다시 만든다.
- **비용** — 데스크톱 Chrome WebGPU와 WebGL2에서 실제 프레임 간격 p95 ≤17ms, p99 ≤33.4ms, 최대 100드로우를 각각 지킨다. 도심 퇴근길과 북쪽 주야간을 조건별 180초씩 측정한다. 북쪽은 1440×900과 1920×1080을 포함한다. 최대 간격·삼각형·힙·DRS도 공개한다. 가상 시계 재생은 성능 판정에서 제외한다.
- **배포** — 첫 전송 ≤20MB, 정적 파일 ≤20MiB, ZIP ≤50MB. 메인 루프 신규 할당과 모듈 경계 위반을 막고 개발용 촬영 도구를 배포본에서 격리한다. Three.js 생성기를 먼저 검토한다. 복잡한 곡면 때문에 Blender가 필요하면 한 대의 품질·재생성 비용·전송량을 비교하고 [에셋 절차](technological-considerations.md)를 따른다.

## 단계별 작업과 통과 조건

직접 선행 이슈가 모두 끝나야 작업을 시작한다. 각 단계의 마지막 이슈는 해당 단계 전체의 근거를 확인하고 다음 단계 진입을 결정한다. 아래 명령은 기존 검사 출발점이며 각 작업에서 부족한 검사를 추가한다.

<a id="phase-12"></a>

### Phase 12 · 비교 도구와 충돌 기준선

**통과 조건** — 10장면 반복 촬영과 접촉 감사에서 정상 사례와 실패 사례를 구별한다.

기존 검사 · `npm run test:browser:streets` · `npm run compare:streets -- artifacts/quality/base artifacts/quality/candidate` · `npm run test:contacts -- --all-poles` · `npm run test:circuit -- --one --fault`

#### [#97](https://github.com/SaehwanPark/drive-lets-drive/issues/97) · 참고작과 실제 주행 10장면의 비교 기준 확정

직접 선행 · 없음

도심 4곳과 서킷 6곳에 장면 ID를 부여하고 참고작 원본 URL·출처·시점·시간대·관찰 목표와 보호할 주행 단서를 기록한다.

- 10곳 모두 비교 가능한 실게임 화면을 연결하거나 대체 출처를 확보한다. 포토 모드·홍보 렌더는 제외한다.
- 조건이 다른 항목은 미판정으로 표시한다. 남쪽 코스의 1968년 자료와 창작 범위를 구분한다.

#### [#98](https://github.com/SaehwanPark/drive-lets-drive/issues/98) · 동일 입력으로 도심과 서킷 스크린샷 재현

직접 선행 · [#97](https://github.com/SaehwanPark/drive-lets-drive/issues/97)

기존 streets와 서킷 배포본 입력 재생기를 확장해 HUD 포함 무손실 화면과 촬영 조건을 저장한다. 기준 빌드와 후보를 나란히 보는 축소 비교표와 영역 확대를 지원한다.

- 10장면 × Chrome 두 경로를 각각 두 번 재생해 틱·차량 상태·카메라·입력 일치를 확인하고 픽셀 편차를 남긴다.
- 시드나 시점을 의도적으로 바꾼 입력을 비교에서 거부한다. 개발용 캡처 코드가 배포본에 포함되지 않는다.

#### [#99](https://github.com/SaehwanPark/drive-lets-drive/issues/99) · 도심 소품과 서킷 경계의 충돌·접지 기준선 감사

직접 선행 · 없음

고정물·파손물·노면·접근 불가 장식을 분류하고 렌더 외곽과 충돌면의 거리, 최초 접촉 틱과 충격 후 차체 반응을 기록한다.

- 기둥·나무·연석·벽·방호벽에 저속·고속, 정면·비스듬한 접근·근접 통과를 재생한다. 청크 경계와 고저차 교차부를 포함한다.
- 차종별 반복 편차와 물체별 허용 오차를 근거와 함께 고정한다. 관통·허공 충돌·잘못된 노면 판정은 재현 입력을 남기고 해소한다.

#### [#100](https://github.com/SaehwanPark/drive-lets-drive/issues/100) · 기준 빌드와 시각·주행·성능 판정 절차 확정

직접 선행 · [#98](https://github.com/SaehwanPark/drive-lets-drive/issues/98), [#99](https://github.com/SaehwanPark/drive-lets-drive/issues/99)

1.25.0의 기존 자료와 신규 촬영을 구분하고 10장면 원본, 입력, 접촉 로그, 실제 프레임 간격과 재현 명령을 하나의 색인으로 연결한다.

- 동일 빌드 재비교를 통과하고 가림·충돌 위치 오차·예산 초과 표본은 각각 실패로 검출한다.
- 두 렌더러의 기준값과 측정 환경을 공개한다. 필수 장면 누락 및 미해결 충돌 결함 0건으로 Phase 12를 마친다.

<a id="phase-13"></a>

### Phase 13 · 차량과 바퀴의 움직임

**통과 조건** — 8차종의 외관과 접지 표현을 개선하고 동일 입력의 차체 반응을 유지한다.

기존 검사 · `npm run test:straight` · `npm run test:cornering` · `npm run test:reaccel -- --balance` · `npm run test:circuit:diagnostics -- --case=exit`

#### [#101](https://github.com/SaehwanPark/drive-lets-drive/issues/101) · 대표 차량의 곡면·도장·유리 시안 비교

직접 선행 · [#100](https://github.com/SaehwanPark/drive-lets-drive/issues/100)

순정 FF 한 대의 후면과 펜더를 Three.js로 다듬고 동일 비례의 세미 리얼리즘과 단순화 시안을 브로드·GP·북쪽 야간에서 비교한다.

- 도장과 유리의 반사 경계, 등화 식별, 패널 이음새를 확대해 채택 근거와 비용을 기록한다.
- 차폭·축거·휠 중심·충돌 외곽과 입력 궤적이 유지된다. 양쪽 모두 보호 기준에 실패하면 재작업한다.

#### [#102](https://github.com/SaehwanPark/drive-lets-drive/issues/102) · 바퀴 접지와 서스펜션·차체 자세 동기화

직접 선행 · [#100](https://github.com/SaehwanPark/drive-lets-drive/issues/100)

접촉점과 현가 길이, 조향각, 피치·롤을 읽기 전용 스냅샷으로 표시한다. 급제동·연석·뱅크·정상 통과의 전후 틱을 캡처한다.

- 8차종의 접지와 이륙을 구분하고 바퀴 부유·노면 파고듦·휠하우스 간섭을 기준 오차 안으로 맞춘다.
- 동일 입력에서 바퀴별 하중·슬립·요 회전과 접촉 순서가 유지된다. 차체 연출이 물리 자세를 바꾸지 않는다.

#### [#103](https://github.com/SaehwanPark/drive-lets-drive/issues/103) · 8차종 외관·접촉 그림자 적용과 차량 검증

직접 선행 · [#101](https://github.com/SaehwanPark/drive-lets-drive/issues/101), [#102](https://github.com/SaehwanPark/drive-lets-drive/issues/102)

채택한 표현을 8차종에 적용하고 추적·보닛 시점, NPC와 고스트, 차량 선택 이미지까지 점검한다.

- 8차종 주야간에서 등화와 바퀴, 지면 그림자, 차종별 실루엣을 확인한다. 고스트가 불투명해지거나 접촉을 일으키지 않는다.
- 도심·서킷 회귀와 화면 예산을 대조하고 FF·FR·AWD·RR의 제동·선회·탈출 차이를 보존한다.

<a id="phase-14"></a>

### Phase 14 · 세 서킷의 노면과 주변 환경

[1.28.0의 동일 입력 화면과 실측 결과](art-circuits.md) · [재현 절차](art-circuits.md#replay)

**통과 조건** — 6장면, 144조건 완주, 192건 연습 재시작과 고스트 검증을 통과한다.

기존 검사 · `npm run test:circuit:practice -- --all` · `npm run test:browser:circuit -- --track=south --storage` · `npm run test:browser:circuit-budget`

#### [#104](https://github.com/SaehwanPark/drive-lets-drive/issues/104) · 세 코스 노면 재질과 연석 접지 경계 정합성 개선

직접 선행 · [#103](https://github.com/SaehwanPark/drive-lets-drive/issues/103)

아스팔트·콘크리트·잔디·연석에 마모와 고무 흔적을 넣고 코스 공용 단면에 맞춘다.

- 세 코스 좌우 경계 통과 시 화면 경계와 바퀴별 표면 태그·높이·접촉음 전환을 대조한다.
- 카루셀과 GP 제동 구간에서 가짜 경계가 없고 노면 그립·랩 유효 판정은 동일하다.

#### [#105](https://github.com/SaehwanPark/drive-lets-drive/issues/105) · 방호벽·펜스와 시대별 서킷 시설 개선

직접 선행 · [#103](https://github.com/SaehwanPark/drive-lets-drive/issues/103)

GP 피트와 북쪽 금속 방호벽, 남쪽 목재 벽과 볏짚 등 시설을 구분한다. 접근 가능한 면의 충돌 분류와 배치 원본을 연결한다.

- 세 코스 방호벽을 정면·사선·스침으로 시험해 이음새와 청크 경계의 관통·걸림·허공 접촉이 없다.
- 접촉 위치·충격량·충돌 후 속도와 회전이 기준을 만족한다. 남쪽 시설의 고증과 창작을 기록한다.

#### [#106](https://github.com/SaehwanPark/drive-lets-drive/issues/106) · 숲과 지형의 깊이·원경 전환 개선

직접 선행 · [#103](https://github.com/SaehwanPark/drive-lets-drive/issues/103)

북쪽 숲길과 남쪽 계곡의 수종·수관 높이·사면을 변주하고 거리별 표현과 가시 범위를 조정한다.

- 고속 접근과 헤어핀 양방향의 연속 틱 정지 화면에서 나무의 차로 침범·지형 구멍·거리 전환 시 물체 소실이 없다.
- 제동 표지·정상 너머 출구·고스트 가림이 늘지 않고 접근 가능한 나무의 충돌 분류가 누락되지 않는다.

#### [#107](https://github.com/SaehwanPark/drive-lets-drive/issues/107) · 서킷 6장면과 기록·연습·고스트 통합 검증

직접 선행 · [#104](https://github.com/SaehwanPark/drive-lets-drive/issues/104), [#105](https://github.com/SaehwanPark/drive-lets-drive/issues/105), [#106](https://github.com/SaehwanPark/drive-lets-drive/issues/106)

세 코스의 주행 화면과 24개 연습 구간을 대조하고 순정·전 부품 2단계의 AI 완주 결과를 수집한다.

- 3코스 × 8차종 × 3모드 × 2설정 144조건 모두 보정 없이 유효 랩을 기록하고 24구간 × 8차종 재시작을 통과한다.
- 두 렌더러에서 6장면의 안내·노면 경계와 랩·섹터·고스트 재생, 야간 성능을 확인한다.

<a id="phase-15"></a>

### Phase 15 · 필라델피아 거리와 교통

[1.29.0의 장면별 결과와 재현 방법](art-city.md) · [교통과 영업 원자료](metrics/1.29.0-city-checks.json.gz)

**통과 조건** — 4장면과 기둥 파손·교통·면허·정산을 확인한다.

기존 검사 · `npm run test:browser:poles` · `npm run test:browser:continuity -- --routes` · `npm run test:queues` · `npm run test:anchors` · `npm run test:browser:license -- --full`

#### [#108](https://github.com/SaehwanPark/drive-lets-drive/issues/108) · 필라델피아 상점과 건물의 구역별 입체감 개선

직접 선행 · [#107](https://github.com/SaehwanPark/drive-lets-drive/issues/107)

브로드의 1층 모듈을 먼저 비교한 뒤 올드 시티, 파크웨이, I-676 주변의 창틀·차양·지붕선과 원경을 구분한다.

- 고정 4장면에서 연속 동일 점포의 최대 반복 수와 랜드마크 가림을 전후 비교한다. 대상 거리의 반복을 줄인다.
- 시청·합류 차선·거리명·승차 표식의 가시성을 보존하고 돌출부가 통행 공간이나 충돌 경계를 침범하지 않는다.

#### [#109](https://github.com/SaehwanPark/drive-lets-drive/issues/109) · 가로수·등주·신호기·거리 소품의 배치와 파손 일치

직접 선행 · [#107](https://github.com/SaehwanPark/drive-lets-drive/issues/107)

공용 도시 좌표로 줄기와 기둥, 벤치 등 소품의 외형과 접촉면을 정렬한다. 파손·복구 상태의 그림자와 등화를 맞춘다.

- 전체 기둥 저속·고속 검사와 8차종 파손 경계에서 누락·중복 충격·잔존 충돌체가 없다.
- 주야간과 청크 재진입에서 파손 상태·불빛·소리가 일치하고 나무와 소품의 근접 통과가 가능하다.

#### [#110](https://github.com/SaehwanPark/drive-lets-drive/issues/110) · 도심 4장면과 교통·면허·운송 회귀 검증

직접 선행 · [#108](https://github.com/SaehwanPark/drive-lets-drive/issues/108), [#109](https://github.com/SaehwanPark/drive-lets-drive/issues/109)

주간 교차로, 합류, 역광, 심야 승차를 같은 입력으로 재현하고 혼잡 시간대 NPC와 실제 호출을 점검한다.

- 두 경로에서 회전·신호·승차 안내 신규 가림과 시야 내 NPC 생성·소실 오류가 없다. 교통 대기열이 재출발한다.
- 신규 면허 취득부터 첫 정산·저장 복원까지 통과하고 44개 앵커 주행에 보정·시간 초과가 없다.

<a id="phase-16"></a>

### Phase 16 · 빛과 카메라

**통과 조건** — 주야간 가독성과 HUD를 보존하고 양쪽 렌더러에서 프레임 예산을 지킨다.

기존 검사 · `npm run test:browser:visibility` · `npm run test:browser:streets -- --camera` · `npm run test:browser:budget -- --drs` · `npm run test:browser:circuit-budget -- --1080p`

#### [#111](https://github.com/SaehwanPark/drive-lets-drive/issues/111) · 시간대별 조명·반사·대기와 야간 가독성 조정

직접 선행 · [#110](https://github.com/SaehwanPark/drive-lets-drive/issues/110)

도심의 보도·점포와 서킷의 노면·가드레일을 구분하고 역광과 심야의 반사·안개·헤드라이트를 조정한다.

- 두 렌더러에서 신호·후미등·흰선·표지와 배경의 명도 대비 및 밝기 포화 영역을 비교해 사전 허용폭을 지킨다.
- 야간 승객과 고스트 식별, 터널 진출입의 가시성을 유지하고 광원·그림자 비용을 기록한다.

#### [#112](https://github.com/SaehwanPark/drive-lets-drive/issues/112) · 속도별 추적·보닛 시야와 카메라 반응 조정

직접 선행 · [#110](https://github.com/SaehwanPark/drive-lets-drive/issues/110)

같은 거리의 40·80·120km/h와 다른 거리의 60km/h를 구분한다. 카메라 거리·시야각·추종을 한 번에 하나씩 변경한다.

- 고정 틱 화면에서 제동점·출구·정차점 최초 가시 거리와 가림 비율을 비교한다. 같은 입력의 차량 자세·속도는 유지된다.
- 저속 복귀·충돌·언덕에서 카메라 관통과 안내 이탈이 없다. 동작 줄이기를 보존하고 속도감 영상 판정은 Phase 17에 남긴다.

#### [#113](https://github.com/SaehwanPark/drive-lets-drive/issues/113) · 주야간 화면·HUD·동적 해상도 통합 검증

직접 선행 · [#111](https://github.com/SaehwanPark/drive-lets-drive/issues/111), [#112](https://github.com/SaehwanPark/drive-lets-drive/issues/112)

10장면에서 조명과 카메라를 합치고 Chrome 두 경로, DRS 100%·80%에서 화면과 HUD를 비교한다.

- 단독 변경 때 없던 안내 가림·노면 소실이 없다. HUD 크기와 정렬을 유지하고 카메라 변경분은 고정 시점 비교와 구분한다.
- 도심 퇴근길과 북쪽 주야간 3분 계측이 공통 예산을 만족하고 동작 줄이기·설정 복귀를 통과한다.

<a id="phase-17"></a>

### Phase 17 · 최종 후보와 검증 보고서

[1.31.0의 강변 검증](art-waterfront.md)에서 초기 후보의 수면 주행 결함과 도심 재시작 수치를 바로잡았다. #114에서 새 ZIP으로 전체 검사를 반복했다.

[1.32.0 도로와 신호](art-streets.md)에서 직선의 중복 표식, 교차로의 겹친 면, 두 차로와 어긋난 선로를 수정했다. 최종 대조에는 1.26.0부터의 변화와 함께 1.32.0의 같은 카메라와 입력도 쓰기로 했다.

[1.33.0 승하차 제동](art-braking.md)에서 1.32.1 후보의 정차 중 가속과 바퀴 회전을 수정했다. 합류와 파크웨이는 정차한 상태에서 같은 경로로 출발해 1.26.0부터 다시 비교했다. 원래 승차 입력과 실패 위치도 보존했다.

[1.34.0의 시계탑과 광장](art-depth.md)에서 창에 비치는 건물의 위치, 시청과 독립기념관의 시계 바늘 및 차량 높이의 외벽과 조명을 대조한다. 도심 네 장면에 더해 시계탑과 현관을 다섯 위치에서 확인한다.

[1.35.0의 출발선과 타이어 자국](art-track-wear.md)에서 코스 3개의 도색 1,760점과 풀 88,708포기, 최대 전환, 남쪽과 북쪽의 고정 화면과 카루셀의 양쪽 바퀴 경로를 확인한다. 새 노면의 안내는 1.31.0의 원본과 같은 표시를 새 노면에 그린 화면 양쪽에 대조한다.

[1.36.0의 도심 차체 반사](art-coat.md)는 네 곳에서 8차종의 도장과 유리, 하늘과 건물·등화의 기여, 반사 목록을 교체할 때의 화면을 대조한다.

[1.36.1의 첫 화면과 접지](art-stance.md)는 시뮬레이션이 시작되기 전 타이어의 위치와 도심의 노면에 보이는 접지 그림자를 확인한다.

[1.37.0의 강변과 창 조명](art-skyline.md)에서 1.36.2의 WebGL2 원경 누락을 재현하고 수정했다. C2의 강변 세 곳과 C4의 외벽·차체 반사를 두 렌더러에서 같은 입력으로 비교한다.

[1.38.0의 주행과 화면](art-candidate.md) · [배포 ZIP과 원자료 재현](art-candidate-replay.md)에서 #114의 10장면과 장거리 주행, 기록·저장·접촉·성능을 확인했다. [합류로의 교통](art-traffic.md)에는 주변 차량의 시안별 제외 근거와 선택한 표현을 남겼다.

[1.39.0 주행 영상](art-motion.md) · [촬영 절차](art-motion-replay.md)에서 #115의 일곱 장면을 대조했다. 1.38.0의 거리 소품과 신호등, 경사면의 그림자 문제를 수정한 뒤 1.39.0으로 주행과 촬영을 반복했다.

[#116의 최종 판정](art-release.md#issues)에서 20개 작업과 직접 선행관계 24개를 확인했다. 여섯 단계를 모두 통과한 [1.39.0 배포 ZIP](art-release.md#baseline)을 다음 비교 기준으로 확정했다.

**통과 조건** — 동일 후보의 화면·장거리 회귀·음향 포함 영상과 배포 자료를 대조한다.

기존 검사 · `npm run package:release` · `npm run test:browser:circuit-production -- --track=north --minutes=30` · `npm run test:browser:endurance -- chrome` · `npm run capture:circuit` · `npm run test:browser:pace`

#### [#114](https://github.com/SaehwanPark/drive-lets-drive/issues/114) · 최종 후보의 화면·물리·기록과 배포 예산 재검증

직접 선행 · [#113](https://github.com/SaehwanPark/drive-lets-drive/issues/113)

동일 후보 ZIP에서 10장면과 Phase 12 기준선, 전체 접촉 시험, 서킷과 도심 장거리 주행, 세 입력 장치와 이전 저장을 대조한다.

- 세 코스 × 패드·키·마우스 × 두 경로의 기록·고스트와 두 경로 각각 북쪽·도심 30분 주행이 오류 없이 완료된다.
- Phase 14·15 통합 검사와 주야간 성능·로딩·패키지 검사를 재통과한다. 버전·해시·시드와 실패 재현 입력을 보관한다.

#### [#115](https://github.com/SaehwanPark/drive-lets-drive/issues/115) · 최종 후보의 대표 주행 영상과 동기 음향 검토

직접 선행 · [#114](https://github.com/SaehwanPark/drive-lets-drive/issues/114)

검증한 후보로 도심 합류·야간 승차, GP 제동, 북쪽 고속 숲길·카루셀, 남쪽 경사 장면을 전후 각 10~20초씩 60fps로 기록한다.

- 시간 코드를 붙여 팝인·그림자 떨림·카메라 급변·바퀴 접지·충돌 및 타이어음 동기를 대조한다. 의도한 접촉 장면을 포함한다.
- 미해결 시간축 결함 0건을 확인한다. 결함 수정 시 후보 해시를 바꾸고 관련 정지 화면·회귀·영상을 다시 검증한다.

#### [#116](https://github.com/SaehwanPark/drive-lets-drive/issues/116) · 최종 판정과 재현 자료 공개 및 다음 기준선 확정

직접 선행 · [#115](https://github.com/SaehwanPark/drive-lets-drive/issues/115)

10장면 비교표, 영상 구간, 측정 원본과 명령, 후보 해시, 채택·기각 근거를 보고서에 묶고 로드맵과 재현 안내를 갱신한다.

- 20개 작업의 증거와 직접 선행관계를 대조한다. 필수 실패·미실행·미해결 결함이 없고 외부 자료의 출처와 공개 범위를 확인한다.
- 선택적 사람 평가와 장비 한계를 별도 표기하고 채택한 빌드만 다음 비교 기준으로 지정한다.
