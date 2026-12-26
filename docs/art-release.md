# Redline Fare 1.39.0 주행 화면 최종 판정

[데스크톱 Chrome에서 플레이](https://saehwanpark.github.io/drive-lets-drive/) · [열 장면 비교](#views) · [주행 영상](#clips) · [이슈별 근거](#issues) · [원본과 재현 방법](#replay)

<a id="baseline"></a>

## 다음 비교의 기준

**Phase 12~17 통과. 다음 비교에는 아래 1.39.0 ZIP 한 개만 사용한다.** [PR #29](https://github.com/SaehwanPark/drive-lets-drive/pull/29)에서 정한 [필수 판정](artwork.md#criteria)에 남은 실패, 미실행 항목, 검토 구간의 미해결 결함은 각각 0건이다. 판정은 도심과 서킷의 주행 단서, 충돌·접지, 시간에 따른 화면과 음향, 데스크톱 Chrome의 성능에 한정한다. [기각한 시안과 측정 한계](#limits)도 함께 공개한다.

| 구분 | 고정한 값 |
| --- | --- |
| 게임 소스 | [`298b6f05abce9515a2ca8025327fde7881c6d733`](https://github.com/SaehwanPark/drive-lets-drive/commit/298b6f05abce9515a2ca8025327fde7881c6d733) · 서킷 물리 3 |
| ZIP | `redline-fare-1.39.0.zip` · 5,145,086바이트 |
| ZIP SHA-256 | `784954ef387bd531e82b9e02f59ba2ce86d2b0a565575234f6eba64dbd515ec1` |
| 배포 | [PR #132 병합 9472dbf](https://github.com/SaehwanPark/drive-lets-drive/commit/9472dbf8c57fe2b1736028cb684a440ba9b2cb14) · [Pages 빌드와 배포](https://github.com/SaehwanPark/drive-lets-drive/actions/runs/51192856945) |
| 공개 응답 | [루트 주소와 32개 파일](metrics/1.39.0-pages/published.json) · [Chrome WebGPU](metrics/1.39.0-pages/pages-webgpu.json) · [Chrome WebGL2](metrics/1.39.0-pages/pages-webgl2.json) |

2026년 12월 22일 23시 04분(UTC)에 공개 사이트에서 첫 화면을 열었다. [WebGPU](images/art/1.39.0/pages-webgpu.png)와 [WebGL2](images/art/1.39.0/pages-webgl2.png)에서 실제 그리기가 시작됐고 페이지 오류는 없었다. 두 경로에서 각각 루트와 파일 32개의 크기와 해시가 [검증 ZIP의 목록](metrics/1.39.0-release-runs.json.gz)과 일치했다. 루트 응답은 `index.html`과 같은 내용이다. 배포 후에 생길 수 있는 변경은 이 시점의 기록과 구분한다.

<a id="views"></a>

## 같은 조작으로 달린 열 장면

각 링크의 **왼쪽**은 1.26.0, **가운데**는 1.39.0에 예전 추적 카메라를 적용한 화면, **오른쪽**은 실제 1.39.0이다. 왼쪽과 가운데에서 미술 변경을, 가운데와 오른쪽에서 카메라의 영향을 확인한다. 각 칸은 같은 렌더러로 그렸다. 기본은 WebGPU, 폴백은 WebGL2다.

![강변 합류 지점의 최초 화면, 같은 카메라로 본 개선본, 최종 주행 화면](images/art/1.39.0/progression-merge-webgpu.jpg)

| 장면 · 120Hz 틱 | 어디를 볼 것인가 | 세 화면 비교 | 거리(m) | 가림(점) |
| --- | --- | --- | ---: | ---: |
| C1 브로드 · 554 | 점포의 차양과 진열창, 차체와 유리에 비치는 건물을 나눴다. 시청과 양쪽 신호를 확인한다. | [기본](images/art/1.39.0/progression-broad-webgpu.jpg) · [폴백](images/art/1.39.0/progression-broad-webgl2.jpg) | 48.7 | 0 → 0 → 0 |
| C2 I-676 · 1,342 | 난간 끝에서 합류선으로 시선을 옮긴다. 반대편 철교와 수면의 반사가 두 경로 모두에 남는다. | [기본](images/art/1.39.0/progression-merge-webgpu.jpg) · [폴백](images/art/1.39.0/progression-merge-webgl2.jpg) | 49.9 | 0 → 0 → 0 |
| C3 파크웨이 · 618 | 가로수 사이로 역광과 원경이 드러난다. 오른쪽으로 굽는 차선을 따라가며 시야를 확인한다. | [기본](images/art/1.39.0/progression-parkway-webgpu.jpg) · [폴백](images/art/1.39.0/progression-parkway-webgl2.jpg) | 49.9 | 9 → 9 → 7 |
| C4 올드 시티 · 410 | 점포 빛은 보도에 닿고 가로등 빛은 차도로 이어진다. 손을 든 승객과 정차 표식을 구분한다. | [기본](images/art/1.39.0/progression-old-city-webgpu.jpg) · [폴백](images/art/1.39.0/progression-old-city-webgl2.jpg) | 39.0 | 0 → 0 → 0 |
| S1 GP 피트 · 27,231 | 기둥과 피트 번호가 창을 나눈다. 출발 칸과 고무 자국 사이에서 계측선을 찾는다. | [기본](images/art/1.39.0/progression-S1-webgpu.jpg) · [폴백](images/art/1.39.0/progression-S1-webgl2.jpg) | 115.2 | 35 → 35 → 30 |
| S2 GP 헤어핀 · 12,624 | 연석과 잔디의 경계를 제동 흔적과 구분한다. 왼쪽 100m 표지와 오른쪽 출구를 본다. | [기본](images/art/1.39.0/progression-S2-webgpu.jpg) · [폴백](images/art/1.39.0/progression-S2-webgl2.jpg) | 115.6 | 15 → 15 → 15 |
| S3 북쪽 숲길 · 92,196 | 앞쪽 관목과 능선 너머 수관의 높이가 다르다. 정상에서 도로가 이어지는 방향을 본다. | [기본](images/art/1.39.0/progression-S3-webgpu.jpg) · [폴백](images/art/1.39.0/progression-S3-webgl2.jpg) | 115.4 | 30 → 30 → 30 |
| S4 카루셀 · 57,971 | 경사진 판의 줄눈과 두 줄의 바퀴 자국을 따라 안쪽 뒷바퀴와 지면 사이를 확인한다. | [기본](images/art/1.39.0/progression-S4-webgpu.jpg) · [폴백](images/art/1.39.0/progression-S4-webgl2.jpg) | 57.3 | 20 → 20 → 14 |
| S5 북쪽 심야 · 151,390 | 전조등 끝과 고스트 너머의 차선, 방호벽 반사점을 함께 본다. | [기본](images/art/1.39.0/progression-S5-webgpu.jpg) · [폴백](images/art/1.39.0/progression-S5-webgl2.jpg) | 115.0 | 30 → 30 → 28 |
| S6 남쪽 경사 · 26,248 | 목재 난간과 노면 그림자가 오르막 경사를 따른다. 정상에서 길의 폭과 복귀 방향을 확인한다. | [기본](images/art/1.39.0/progression-S6-webgpu.jpg) · [폴백](images/art/1.39.0/progression-S6-webgl2.jpg) | 115.8 | 45 → 45 → 45 |

![카루셀의 콘크리트 줄눈과 접지 그림자를 세 화면에서 대조](images/art/1.39.0/progression-S4-webgpu.jpg)

[시야 원자료](metrics/1.39.0-release-views.json.gz)에서 렌더러마다 343개 시점을 대조했다. 거리는 안내 표시를 구성하는 15점이 모두 화면 안에 있고 차체에 가려지지 않은 가장 먼 표본이다. 가림은 구간 내 차체에 가린 점의 누계다. 세 화면에서 거리가 같았고, 가림은 예전 카메라에서 같고 최종 카메라에서 네 곳이 줄었다. [별도 제동판 접근 시험](art-light.md#112--고개-너머의-안내와-차체-움직임)은 더 먼 곳에서 시작한다.

도심은 시드 20261219, 세 서킷은 시드 71을 썼다. 합류와 파크웨이는 [자동 정차 시간이 바뀌어](art-braking.md#이전-입력에-대한-판정) 양쪽 모두 같은 위치에서 멈춘 채 출발했다. 해당 두 장면의 운송 소요 시간은 비교에서 제외했다. C2에서는 전방 30m 이내에 붙은 차가 없어 [근접 접근](metrics/1.39.0-ramp.json.gz)과 [등화](metrics/1.39.0-traffic-lamps.json.gz)를 다른 주행에서 검사했다.

<a id="clips"></a>

## 60fps 영상에서 비교할 순간

왼쪽은 1.26.0, 오른쪽은 1.39.0이다. 기본 음향은 오른쪽, 두 번째 오디오 트랙은 왼쪽이다. 시점은 각 파일의 시작부터 세며 1초는 60프레임이다. 숫자는 0부터 시작한다.

| 영상 | 시점 | 확인한 동작 |
| --- | --- | --- |
| [합류 · 13초](images/art/1.39.0/merge-60.mp4) | 4초 14프레임, 6초 10프레임 | 구역이 바뀌어도 점포와 가로등이 한꺼번에 나타나지 않는다. |
| [야간 승차 · 12초](images/art/1.39.0/old-city-60.mp4) | 3초 18프레임, 5초 22프레임 | 승객과 정차 표식을 본 뒤 차가 멈출 때까지의 바퀴 회전을 비교한다. |
| [GP 제동 · 12초](images/art/1.39.0/S2-60.mp4) | 4초 21프레임, 6초 | 타이어음과 제동판, 코너 안쪽의 잔디 경계를 확인한다. |
| [북쪽 숲길 · 12초](images/art/1.39.0/S3-60.mp4) | 3초 37프레임, 8초 | 약 150km/h에서 전경의 관목과 먼 능선의 움직임을 구분한다. |
| [카루셀 · 12초](images/art/1.39.0/S4-60.mp4) | 4초 57프레임, 6초 41프레임 | 콘크리트 진입 때 차체 경사와 네 바퀴 아래 그늘이 함께 바뀐다. |
| [남쪽 경사 · 12초](images/art/1.39.0/S6-60.mp4) | 9초 25프레임 | 1.38.0에서 차체 그림자가 51.25mm 솟던 지점이다. 노면의 꺾임을 따라간다. |
| [GP 방호벽 · 12초](images/art/1.39.0/rail-60.mp4) | 5초 20프레임, 7초 40프레임 | 의도한 잔디 진입과 충격이다. 460프레임에 충격음과 차체 흔들림을 확인한다. |

비교본은 WebGPU의 85초다. 별도로 1.26.0·1.38.0·1.39.0을 두 렌더러에서 녹화해 [42개 원본의 30,600프레임](metrics/1.39.0-motion/summary.json.gz)을 검사했다. 48kHz의 한 프레임은 채널당 800샘플이다. [방호벽 충격음](art-motion.md#소리가-나는-시점)은 해당 화면의 481번 샘플에서 시작했다. 압축기 지연을 더해도 769번으로 같은 화면 안이다. 60fps 녹화는 물리 두 틱마다 한 장씩 뽑은 결과다. 실시간 성능은 아래의 독립 측정을 쓴다.

<a id="limits"></a>

## 어떤 후보를 남기고 왜 교체했나

- **방호벽 스침** · 1.27.0에서 직선 이음매를 통과하지 못한 경우가 3,456건 중 653건이었다. [PR #120](https://github.com/SaehwanPark/drive-lets-drive/pull/120)에서 [삼각형 내부 모서리의 접촉](art-rails.md)을 고쳐 0건으로 줄였다. 이때 서킷 물리가 2에서 3으로 바뀌었다. 이전 고스트와 기록을 섞지 않는다.
- **강변과 교차로** · 1.30.1은 차량이 물과 구조물을 통과해 기각했다. [교량 상판과 접근로](https://github.com/SaehwanPark/drive-lets-drive/pull/124)의 [접촉 실험](art-waterfront.md)을 거쳐 [도로와 신호](https://github.com/SaehwanPark/drive-lets-drive/pull/125)의 [중복 도색과 선로 간격](art-streets.md)을 고쳤다.
- **정차 제동** · 1.32.1에서 멈추던 차가 0.3초 만에 약 18km/h에서 39km/h까지 빨라졌다. [PR #126](https://github.com/SaehwanPark/drive-lets-drive/pull/126)에서 [제동 거리와 바퀴 회전](art-braking.md)을 맞췄다. 1.32.0에 비해 3,784건 중 탑승 중 접촉은 1,005건에서 453건으로 줄었고 정시 도착도 3,651건에서 3,623건으로 **28건 줄었다**. 이 차이는 1.39.0에도 남는다. 운송 완료와 정시 도착을 따로 집계했다.
- **시야와 노면** · [시계탑과 창 반사](https://github.com/SaehwanPark/drive-lets-drive/pull/127)는 [거리의 실제 위치](art-depth.md)를, [출발선과 갓길](https://github.com/SaehwanPark/drive-lets-drive/pull/128)은 [72랩의 바퀴 경로](art-track-wear.md)를 기준으로 삼았다. [도심 차체](https://github.com/SaehwanPark/drive-lets-drive/pull/129)의 [유리와 도장 반사](art-coat.md), [출발 전 타이어](https://github.com/SaehwanPark/drive-lets-drive/pull/130)의 [접지와 노면 깊이](art-stance.md)를 따로 대조했다.
- **강 건너 원경** · 1.36.2에서 WebGL2로 그린 다리와 건물이 빠졌다. [PR #131](https://github.com/SaehwanPark/drive-lets-drive/pull/131)에서 [정점 형식과 창 점등 위치](art-skyline.md)를 고쳤다. [최종 철교 검사](metrics/1.39.0-skyline.json.gz) 318프레임에서 누락이 없었다. [합류 차량의 채택·기각 근거](art-traffic.md)는 근접 통과와 등화를 나눠 기록했다.
- **움직이는 화면** · [1.38.0](art-candidate.md)은 정지 화면과 운행을 통과했으나, 소품이 구역 경계에서 한꺼번에 나타났고 경사면의 그림자가 한 프레임 사이에 솟았다. [1.39.0 수정](art-motion.md#영상으로-발견한-문제) 후 두 경로에서 소품 전체 6회, 개별 층 78회, 신호 30회의 교체를 대조했다. 최종 교체 차이는 0픽셀이다. 중간안 `31f17fa`도 [그림자 계산 중 할당 증가](art-motion.md#화면을-유지하면서-줄인-할당)로 철회했다. 새 후보에서 해당 경로의 V8 할당 표본은 세 차례 모두 0이었다. 표집 결과로 모든 브라우저 할당이 0이라고 단정할 수 없다.

### 반복 편차와 남은 한계

1. [야간 승차를 392회 재생](art-motion.md#야간-승차-때-같은-화면을-다시-그린-결과)했다. 한 화면에서 WebGPU 최대 6픽셀, WebGL2 최대 8픽셀이 달랐다. 채널당 최대 한 단계였다. 기존 두 번씩의 순서 대조는 통과했다. 추가로 시도한 네 번씩의 배경 생성 순서는 자연스럽게 반복되지 않았다. 같은 두 텍스처를 같은 순서로 지정했을 때의 160장 일치는 별도 실험이다.
2. [30번가 북쪽](art-motion.md#30번가-북쪽-승차-지점)에서 콜이 한 번 줄었다. 점포 장식을 강제로 그려도 1.39.0의 2,328개 자세에서 화면이 일치했다. 1.38.0에서 원래 상태로 복원한 뒤 해시가 달랐던 네 번과 [촬영·집계 중단](art-motion.md#재검증-순서와-중단-기록)을 보존했다.
3. 다음 비교에서 **S6 남쪽 경사의 WebGL2**를 먼저 살핀다. 보호 영역의 밝기 분포에서 98백분위와 2백분위의 차이가 196.52에서 177.13으로 줄었다. 최초 값의 90.1%로 [기준 90%](art-baseline.md#100-이후-판정)에 가장 가깝다. 높은 평균 밝기나 바뀐 픽셀 수로 다른 항목의 실패를 상쇄하지 않는다.
4. Apple M3 Max·64GiB에서 Chrome 159.0.8154.113의 WebGPU와 WebGL2를 확인했다. 다른 GPU·브라우저, 실물 패드와 음향 출력 장치의 지연은 이번 판정 밖이다. 차명 비공개 비교와 사람의 조작감·미술 선호도 평가는 선택 사항으로 남겼다. 다른 상용 게임과의 체감 품질 순위는 판정하지 않았다.

<a id="issues"></a>

## 작업 20건과 직접 선행관계

[기획 당시 목록](https://github.com/SaehwanPark/drive-lets-drive/blob/27dffdcf5770a79b5f37a9f35d4a7ad24b4c8d18/docs/artwork.md), [현재 계획](artwork.md), 이슈 본문과 GitHub의 차단 목록에서 24개 관계가 일치했다. 같은 PR 안의 12개는 선행 이슈가 먼저 닫혔다. 서로 다른 PR에 걸친 12개는 선행 이슈가 닫힌 뒤에 다음 PR이 열렸다. [대조 기록](metrics/1.39.0-pages/issues.json)에는 선행 번호·PR·병합 커밋·종료 답글을 연결했다. `opened`는 PR을 연 시각이고 `closed`는 이슈를 닫은 시각이다. 기록을 남길 당시 검토 중이던 [#116](https://github.com/SaehwanPark/drive-lets-drive/issues/116)의 병합 커밋과 종료 시각은 비워 뒀다.

| 단계 | 이슈 | 직접 선행 | PR | 근거 |
| --- | --- | --- | --- | --- |
| 12 | [#97](https://github.com/SaehwanPark/drive-lets-drive/issues/97) | 없음 | [#117](https://github.com/SaehwanPark/drive-lets-drive/pull/117) | [기준 화면](art-reference.md) · 실기 출처와 자체 주행 대체본을 구분했다. 10곳의 단서와 미판정 조건을 명시했다. |
| 12 | [#98](https://github.com/SaehwanPark/drive-lets-drive/issues/98) | #97 | [#117](https://github.com/SaehwanPark/drive-lets-drive/pull/117) | [입력 재생](art-baseline.md#97--98-촬영) · 20쌍의 차량 상태와 카메라가 같았다. 한 쌍에서 4픽셀이 한 단계씩 달랐다. |
| 12 | [#99](https://github.com/SaehwanPark/drive-lets-drive/issues/99) | 없음 | [#117](https://github.com/SaehwanPark/drive-lets-drive/pull/117) | [충돌 경계](art-baseline.md#99-접촉) · 난간·벤치·나무를 수정하고 접촉 1,056조건, 기둥 3,094건과 상하판을 대조했다. |
| 12 | [#100](https://github.com/SaehwanPark/drive-lets-drive/issues/100) | #98, #99 | [#117](https://github.com/SaehwanPark/drive-lets-drive/pull/117) | [판정 절차](art-baseline.md#100-이후-판정) · 같은 빌드는 통과하고 가림·잘못된 접촉·예산 초과 표본은 실패했다. |
| 13 | [#101](https://github.com/SaehwanPark/drive-lets-drive/issues/101) | #100 | [#118](https://github.com/SaehwanPark/drive-lets-drive/pull/118) | [차체 선택](art-vehicles.md#101--순정-ff의-세-가지-후면) · 순정 FF의 세 시안에서 유리·지붕 반사와 등화가 구분되는 곡면을 채택했다. |
| 13 | [#102](https://github.com/SaehwanPark/drive-lets-drive/issues/102) | #100 | [#118](https://github.com/SaehwanPark/drive-lets-drive/pull/118) | [바퀴 접지](art-vehicles.md#102--네-바퀴와-접지-그림자) · 32기동의 바퀴와 지면 틈은 최대 1.637mm였다. 공중에서는 그림자가 빠진다. |
| 13 | [#103](https://github.com/SaehwanPark/drive-lets-drive/issues/103) | #101, #102 | [#118](https://github.com/SaehwanPark/drive-lets-drive/pull/118) | [8차종](art-vehicles.md#103--8차종-교통과-고스트) · 추적·보닛 64쌍과 NPC, 선택 이미지, 고스트, 구동 방식별 주행을 확인했다. |
| 14 | [#104](https://github.com/SaehwanPark/drive-lets-drive/issues/104) | #103 | [#119](https://github.com/SaehwanPark/drive-lets-drive/pull/119) | [노면과 연석](art-circuits.md#104--타이어가-밟는-면과-운전자가-보는-선) · 렌더러마다 185,404개 표본에서 노면이 일치했다. 바퀴 높이와 접촉음도 대조했다. |
| 14 | [#105](https://github.com/SaehwanPark/drive-lets-drive/issues/105) | #103 | [#119](https://github.com/SaehwanPark/drive-lets-drive/pull/119) | [방호벽](art-circuits.md#105--맞닿는-방호벽과-뒤쪽-시설) · 물리 3에서 10,509개 이음매와 3,456개 스침 조건을 대조했다. |
| 14 | [#106](https://github.com/SaehwanPark/drive-lets-drive/issues/106) | #103 | [#119](https://github.com/SaehwanPark/drive-lets-drive/pull/119) | [숲과 계곡](art-circuits.md#106--계곡과-수관의-연결) · 52구간 364프레임과 가림 42쌍에서 수관의 차로 침범과 새 가림이 없었다. |
| 14 | [#107](https://github.com/SaehwanPark/drive-lets-drive/issues/107) | #104, #105, #106 | [#119](https://github.com/SaehwanPark/drive-lets-drive/pull/119) | [서킷 통합](art-circuits.md#107--통합-주행) · 144조건 유효 랩, 연습 192쌍, 코스별 저장과 고스트 재생을 확인했다. |
| 15 | [#108](https://github.com/SaehwanPark/drive-lets-drive/issues/108) | #107 | [#121](https://github.com/SaehwanPark/drive-lets-drive/pull/121) | [도심 건축](art-city.md#108--시청과-점포) · 브로드의 이웃 점포 14쌍 중 외형 반복이 6쌍에서 0쌍으로 줄었다. |
| 15 | [#109](https://github.com/SaehwanPark/drive-lets-drive/issues/109) | #107 | [#121](https://github.com/SaehwanPark/drive-lets-drive/pull/121) | [파손과 복구](art-city.md#109--도로와-맞닿는-소품) · 소품 3,897개와 차량별 파손 경계 48조건, 근접 통과 768건을 확인했다. |
| 15 | [#110](https://github.com/SaehwanPark/drive-lets-drive/issues/110) | #108, #109 | [#121](https://github.com/SaehwanPark/drive-lets-drive/pull/121) | [도심 통합](art-city.md#110--안내와-교통-영업) · 64경로에서 시야 안의 생성·소실 오류가 없었다. 대기한 차량 181대가 모두 다시 출발했다. |
| 16 | [#111](https://github.com/SaehwanPark/drive-lets-drive/issues/111) | #110 | [#122](https://github.com/SaehwanPark/drive-lets-drive/pull/122) | [주야간 조명](art-light.md#111--시각-단서와-광원) · 24쌍에서 밝기 포화가 늘지 않았다. 보도가 확보된 36곳에는 승객, 나머지 8곳에는 표식만 놓았다. |
| 16 | [#112](https://github.com/SaehwanPark/drive-lets-drive/issues/112) | #110 | [#122](https://github.com/SaehwanPark/drive-lets-drive/pull/122) | [카메라](art-light.md#112--고개-너머의-안내와-차체-움직임) · 추적 시점에서 GP 제동판의 최초 식별 거리가 159.81m에서 170.09m로 늘었다. 건물 관통을 해소했다. |
| 16 | [#113](https://github.com/SaehwanPark/drive-lets-drive/issues/113) | #111, #112 | [#122](https://github.com/SaehwanPark/drive-lets-drive/pull/122) | [HUD와 해상도](art-light.md#113--조명과-카메라-통합) · 두 경로에서 100%·80% 안내와 동작 줄이기를 확인하고 10조건의 실제 간격을 측정했다. |
| 17 | [#114](https://github.com/SaehwanPark/drive-lets-drive/issues/114) | #113 | [#123](https://github.com/SaehwanPark/drive-lets-drive/pull/123) | [후보 검증](art-motion.md#수정-후-다시-확인한-운행과-화면) · 1.38.0의 저장·기록·접촉과 30분 이상 주행을 확인했다. 영상에서 결함을 찾아 1.39.0으로 다시 검사했다. |
| 17 | [#115](https://github.com/SaehwanPark/drive-lets-drive/issues/115) | #114 | [#132](https://github.com/SaehwanPark/drive-lets-drive/pull/132) | [동기 영상](art-motion.md) · 7구간에서 소품 교체, 접지, 카메라와 충격음을 대조했다. 남은 시간축 결함은 0건이다. |
| 17 | [#116](https://github.com/SaehwanPark/drive-lets-drive/issues/116) | #115 | [#133](https://github.com/SaehwanPark/drive-lets-drive/pull/133) | [최종 판정](#baseline) · 선행관계·측정 원본·기각 이유·공개 응답을 대조하고 다음 비교에 쓸 ZIP을 하나로 정했다. |

## 출처와 공개 범위

| 종류 | 공개한 것과 구분한 것 |
| --- | --- |
| 관찰용 참고 화면 | [장면별 출처](art-reference.md)와 [도심 실기 리뷰](phase-4.md#시간대와-정차-표식)를 링크로 제공한다. C1~C4 및 S2의 외부 게임 화면을 복제해 싣지 않았다. S1·S3~S6은 자체 주행 화면을 대체 자료로 썼다. 이 보고서의 스크린샷과 영상은 모두 Redline Fare에서 촬영했다. |
| 필라델피아와 서킷 선형 | © OpenStreetMap contributors. [OpenStreetMap 고지](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [변환 지도](../src/data/generated/philly-pack.json), [서킷 원본 표본](../tools/circuits/)과 [게임용 변환 자료](../public/circuits/)를 제공하고 배포 ZIP의 `licenses/`에도 담았다. |
| 표고와 남쪽 코스 | [DGM1 제공처의 변경 자료 표기](https://geoshop.rlp.de/dl-de_by-2-0.html)를 [출처 목록](../ASSETS_LICENSE.md)에 담았다. [1968년 남쪽 복원](circuit-sources.md)은 남아 있는 길과 복원한 제어점, 현대 표고를 조합했다. 목책·볏짚·당시 피트의 세부는 창작이다. 원본 고도 타일, 사료의 사진과 도면은 동봉하지 않았다. |
| 음향·글꼴·소프트웨어 | [매니페스트](../assets-manifest.json)와 [고지문](../ASSETS_LICENSE.md)에 자체 절차 생성물, 원곡, Figtree 및 라이브러리의 출처를 구분했다. 게임 코드의 [MIT 라이선스](../LICENSE)와 별도로 ZIP에 글꼴과 라이브러리 고지문을 넣었다. 영상 녹음은 라디오를 껐다. |

[운영사의 게임 라이선스 안내](https://www.nuerburgring.de/business/vip-business/licensing)와 [상업 출시 검토](circuit-sources.md#상업-출시-검토)에 따라 코스 명칭·윤곽과 차량 명칭·외관의 상업 이용 범위는 별도로 확인해야 한다. 이번 판정에는 상업 라이선스 취득, 상점 등록, 공식 인증이 포함되지 않는다.

<a id="replay"></a>

## 판정에 쓴 원본과 재현 방법

| 항목 | 1.39.0에서 확인한 것 | 측정 원본 |
| --- | --- | --- |
| 접촉 | 1,056조건을 두 번 대조했다. 강변은 14,528회 접촉, 방호벽은 별도 3,456조건이다. | [공통 결과](metrics/1.39.0-art.json.gz) · [강변](metrics/1.39.0-waterfront.json.gz) · [방호벽](metrics/1.39.0-rail-surface.json.gz) |
| 도심 | 44개 지점의 순서쌍을 두 번씩 완주했다. 자연 배차 24회와 면허·첫 운송·백업 복원을 별도로 검사했다. | [정산·교통](metrics/1.39.0-city-checks.json.gz) · [승차](metrics/1.39.0-curb-rides.json.gz) · [저속과 재가속](metrics/1.39.0-driving-center.json.gz) |
| 서킷 | 단독 432랩과 연속 720랩에서 물리 58,269,008틱을 대조했다. 연습 재시작 192회와 별도 기동 1,440건도 확인했다. | [장치와 연습](metrics/1.39.0-circuit-checks.json.gz) · [입력과 하중](metrics/1.39.0-release-handling.json.gz) |
| 배포 ZIP | 3개 코스 × 3가지 조작 × 2개 경로에서 기록과 고스트가 일치했다. 갱신 속도 24회, 도심·북쪽 각 두 번씩 실제 30분 이상 주행했다. | [이전 저장·고스트·장거리](metrics/1.39.0-release-runs.json.gz) |
| 실시간 간격 | 도심 퇴근길 210초와 북쪽 1440×900·1920×1080의 주야간 각 180초를 두 경로에서 측정했다. 총 111,595프레임에서 가장 큰 p95, p99와 최장 간격은 모두 16.8ms였다. 최대 94콜, DRS 100%였다. | [도심](metrics/1.39.0-art.json.gz) · [북쪽](metrics/1.39.0-circuit-performance.json.gz) · [조건별 삼각형·힙](art-motion.md#실시간-성능과-전송량) |
| 추가 부하 | DRS에만 신호를 보낸 별도 25,202프레임에서 100% → 80% → 100%로 복귀했다. 소품을 더 멀리 준비하면서 일반 도심의 최대 삼각형 수는 1.38.0보다 약 4.1% 늘었다. | [DRS와 HUD](metrics/1.39.0-drs.json.gz) · [주행 중 할당](metrics/1.39.0-motion/allocations.json.gz) |
| 배포 비용 | 캐시 없는 첫 전송 2,278,133바이트, 정적 파일 10,859,932바이트다. 단위·계약 306건과 무결성 25건이 통과했고 모듈 경계 위반은 없었다. | [첫 화면](metrics/1.39.0-circuit-checks.json.gz) · [배포 파일](metrics/1.39.0-pages/published.json) |

### 보관한 기록부터 읽기

게임 소스 커밋과 측정 도구를 담은 커밋은 다르다. 아래 명령은 이 보고서가 있는 저장소 루트에서 실행한다. Bash, Node.js, npm, FFmpeg와 ffprobe를 준비한다. 새로 주행하지 않고 저장한 원본을 읽는다.

```bash
set -e
npm ci
export DRIVE_REPLAY=1.39.0
node scripts/art-review.mjs "$DRIVE_REPLAY"
node scripts/art-release-views.mjs "$DRIVE_REPLAY"
node scripts/art-release-runs.mjs "$DRIVE_REPLAY"
node scripts/art-curb-rides.mjs --version="$DRIVE_REPLAY"
node scripts/art-motion-stills.mjs
node scripts/art-motion-heap.mjs
node scripts/art-motion.mjs
node scripts/art-reel-pair-checks.mjs
```

[전체 저장 자료 검사](art-candidate-replay.md#저장소에서-기록-확인)와 [의도적으로 자료를 바꾼 검사](art-motion-replay.md#저장한-결과-재검사)는 따로 실행할 수 있다. 전체 해상도의 녹화 원본은 로컬에 보관했다. 저장소에서는 [검토용 영상](#clips), [프레임과 음향 기록](metrics/1.39.0-motion/), 비교표 및 해시를 읽을 수 있다.

### 검증한 게임을 다시 빌드하기

작업 폴더를 분리한다. [당시 환경](art-candidate-replay.md#새로-측정할-환경)에서 아래 ZIP의 SHA-256과 맨 위의 값을 먼저 대조한다. 마지막 줄은 **공개 사이트가 같은 판본을 서비스할 때** 실행한다. 이후 버전을 검토할 때는 보관한 공개 응답을 사용한다.

```bash
set -e
game="$(mktemp -d)/game"
git worktree add --detach "$game" 298b6f05abce9515a2ca8025327fde7881c6d733
(
  cd "$game"
  npm ci
  npm run package:release
  python3 -m zipfile -e artifacts/redline-fare-1.39.0.zip artifacts/site-1.39.0
  DRIVE_BUILD_DIR="$game/artifacts/site-1.39.0" npm run check:pages
)
```

[후보 측정](art-candidate-replay.md#새로-측정할-환경)과 [영상 촬영](art-motion-replay.md#새-측정-폴더-준비)은 검사 도구가 있는 별도 체크아웃에서 같은 셸로 이어서 실행한다. 기본 화면은 1280×720, DPR 1, DRS 100%, 한국어 HUD, 동작 줄이기 끔이다. 다른 브라우저나 GPU에서 얻은 결과는 기기별로 나눠 기록한다.
