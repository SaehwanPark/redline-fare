# 강변과 교량의 경계 · 1.31.0

[PR #124](https://github.com/SaehwanPark/redline-fare/pull/124) · [1.30.0 조명과 카메라](art-light.md) · [화면 판정 기준](art-baseline.md) · [도심 주행과 강변 원자료](metrics/1.31.0-waterfront.json.gz)

I-676 합류로에서 강 쪽으로 가속하면 차가 수면 위를 달렸다. 보트하우스와 차이나타운 문기둥도 통과했다. [첫 검사](https://github.com/SaehwanPark/redline-fare/pull/123)에 쓴 1.30.1을 후보에서 제외했다. 이 문서는 도심의 수정과 재검사까지만 다룬다.

[구현 19cf5c9](https://github.com/SaehwanPark/redline-fare/commit/19cf5c97c39882395eb5fbd56b4df94b34d13a9a)의 ZIP은 5,084,489바이트, SHA-256은 `7d4d487ee13482431edf60e41c83f8c2267196a179a6887b4f11991416af1ec4`다. Apple M3 Max, Chrome 159.0.8154.113, WebGPU와 WebGL2에서 1280×720, DPR 1, 품질 설정, DRS 100%, 한국어 HUD로 촬영했다.

![합류로의 강변과 교량, 왼쪽은 1.30.0 오른쪽은 1.31.0](images/art/1.31.0/merge-webgpu.jpg)

## 같은 자리에서 멈추는가

- [재현 입력](../dev/art/waterfront.ts)은 시드 20261219, 8차종, 15개 접근 방향이다. FF Compact를 C2 위치 (−741.4473, −415.472)에서 방위각 0으로 놓고 매 틱 가속을 1로 유지했다. 이전에는 720틱에 79.057m, 90.00km/h까지 진행했다. 지금은 339틱에 처음 부딪히고 최대 18.353m 전진한다. 14곳 × 8차종에서 접촉 누락은 112건에서 0건으로 줄었다. 문 한가운데를 가로지르는 8건은 전과 같이 통과했다.
- [교량의 윤곽](../src/shared/waterfront.ts)을 도로의 방향과 폭, 양 끝 교차로에서 계산한다. 교량과 사선 진입로 옆에 보행·기둥 파손 공간을 포함해 고속도로 8m, 일반 도로 4m를 확보했다. 수면 11개 조각의 안쪽 이음새를 빼고 바깥 경계 44곳에 폭 45cm, 높이 1.19m인 석벽을 세웠다. 렌더러의 갓돌과 하단 석재를 합친 외곽과 충돌 상자가 일치한다.
- [건물 단위의 충돌체](../src/shared/landmark-parts.ts)를 6채와 문기둥 두 곳에 배치했다. 건물 사이 5곳과 교차로를 열어 두었다. 정적 충돌체는 4,897개에서 4,949개로 늘었다. 4장면 중 C2의 활성 수만 572개에서 596개로 변했다. [이전 기록 대조](../scripts/river-transition.mjs)는 이 수만 별도로 검사한다. 차량·교통·카메라·입력·궤적은 모두 그대로다.

### 접촉 직후의 관통

처음 세운 벽에서 차가 튕겨 나왔지만 **한 틱 동안 범퍼가 최대 452.68mm 파고들었다**. 120Hz에서 충돌 횟수만 세면 놓치는 오류다. 보이는 벽면과 충돌 지점의 거리 외에 [차체와 벽의 15개 분리축](../dev/art/box-depth.ts)을 첫 충돌 후 36틱까지 검사한다. 직전 위치와 접근 속도로 다음 틱에 닿을 수 있는지도 별도로 판정한다. 시작할 때 이미 다른 벽과 겹친 동쪽 제방 15건은 원자료의 `opening.invalidStarts`에 남겼다. 방해물이 없는 같은 벽의 중심에서 끝을 향해 86% 이동한 지점에서 양쪽 구현을 다시 검사했다.

| [8차종 접근 조건](../dev/art/water-contacts.ts) | 수 | 이전 2mm 초과 | 수정 후 2mm 초과 | 최대 겹침 | 최대 벽면 오차 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [6·34·55m/s, 정면과 ±0.45rad](metrics/1.31.0-water-contacts.json.gz) | 4,800 | 771 | 0 | 0.962mm | 0.098mm |
| [12·26·48·68m/s, 정면과 ±0.16·0.54rad](metrics/1.31.0-water-stress.json.gz) | 9,728 | 2,012 | 0 | 1.928mm | 0.086mm |

각 속도에서 평면 52곳은 표의 모든 각도로, 이음매 44곳은 양쪽 벽을 향해 한 번씩 검사했다. 차체 중심이 수면에 들어가거나 진행 거리 밖에서 충격이 발생한 경우는 없었다. 가장 짧은 예상 도달 여유는 각각 0.493mm와 0.309mm다. [2cm 간격의 평행 통과](../tests/masonry-contact.test.ts) 48건은 충격 없이 양쪽으로 지나갔다.

도시 전체에 예측을 적용한 시안에서는 연속 운송 13번째에 시간 초과가 발생했다. 충돌을 여러 단계로 나누자 충격량이 커졌고 내부 반복 두 번으로는 고속 검사 6건이 허용폭을 벗어났다. [채택한 구현](../src/physics/masonry-contact.ts)은 새 52개 물체 근처에서만 한 틱의 최대 이동량과 6cm 회전 여유를 적용한다. 예측 거리는 1mm, 내부 반복은 세 번이다. 빠져나가면 원래 설정으로 되돌린다. 근접 범위는 도시를 만들 때 계산해 두고 120Hz 루프에서 재사용한다.

### 첫 틱과 저장 기록

[1,056개 접촉 기록](metrics/1.31.0-art-impacts.json.gz) 중 도심 672건을 재시작할 때 새 시뮬레이션과 같은 바퀴·조향 상태로 시작한다. 수정 전 665건의 시작 바퀴는 바로 앞 주행의 마지막 네 바퀴와 같았다. 이 관계까지 대조한 뒤 시작 바퀴만 교정했다. 차량을 바꾸면 첫 입력 전에 새 충돌체의 질량과 관성도 계산한다. 8차종을 바꾼 직후와 새로 시작한 같은 차의 첫 틱이 일치했다. 첫 접촉 전후 기록과 서킷 384건은 모두 기존 자료와 같다.

서킷의 물리 버전은 3이다. [144개 유효 랩](metrics/1.31.0-art-laps.json.gz)에서 7,326,806틱의 입력과 계측, 세 코스의 방호벽 스침 3,456건과 기동 720건을 대조했다. 도심의 충돌체와 재시작 교정은 서킷 기록·고스트 분류를 바꾸지 않는다.

## 19개 접근로의 주야간 비교

서로 다른 세 시점의 이전 구현을 사용했다. 표의 사진은 왼쪽이 해당 비교 대상, 오른쪽이 19cf5c9다. 확대해서 비교할 때도 같은 백엔드끼리 읽는다. 20Hz로 프레임을 내보낼 때마다 120Hz 물리를 6틱 진행했다. 이 시계는 성능 판정에 쓰지 않았다.

| 사진 | 이전 구현 | 비교한 단서 |
| --- | --- | --- |
| [강변과 보트하우스](images/art/1.31.0/walk-webgpu.jpg) · [WebGL2](images/art/1.31.0/walk-webgl2.jpg) | 8b37c55 | 보도 끝에서 석재 줄눈, 물때, 반사판을 구분한다. 출입문과 창, 지붕 윤곽등이 각각 건물 경계를 따른다. |
| [차이나타운 주야간](images/art/1.31.0/gate-webgpu.jpg) · [WebGL2](images/art/1.31.0/gate-webgl2.jpg) | 8b37c55 | 가운데 차로 양쪽 주춧돌과 곡선 처마, 등롱의 높이가 구분된다. 중앙 통행 때 차와 카메라 변화가 없다. |
| [벽에 닿은 뒤](images/art/1.31.0/impact-webgpu.jpg) · [WebGL2](images/art/1.31.0/impact-webgl2.jpg) | 8b37c55 | 같은 페달 입력을 유지해도 석벽과 주택 앞에서 멈춘다. 접촉 후 달라진 차 위치와 카메라를 포함한다. |
| [미술관과 역](images/art/1.31.0/halls-webgpu.jpg) · [WebGL2](images/art/1.31.0/halls-webgl2.jpg) | d483875 | 석재 홈과 기단, 안쪽 유리와 입구 조명으로 주랑의 깊이가 드러난다. 건물 8개 접근 경로의 기존 접촉 틱을 유지했다. |
| [강 건너 야경과 반사](images/art/1.31.0/mirrors-webgpu.jpg) · [WebGL2](images/art/1.31.0/mirrors-webgl2.jpg) | bb7efa0 | 맞은편 나무, 보트하우스의 불 켜진 창, 강철 아치 아래의 반사가 나뉜다. 차가 벽으로 다가갈 때 빛이 돌에 닿는다. |

[원본 검증](../scripts/art-water-views.mjs)은 56쌍, 96쌍, 48쌍의 200쌍이다. 120Hz 입력 9개 값의 Float64 해시, 궤적·카메라와 첫 충돌 틱을 대조했다. 첫 다섯 경로는 W를 누른 채 두 번 비교했다. [키 가속 보정](../src/input/key-throttle.ts)은 접촉 후 하중과 속도에 반응한다. 강변·보트하우스 낮·밤에 처음 부딪힌 356·529·676틱 이후 358·530·677틱부터 페달 값이 달라졌다. 이 자연 입력은 별도로 보관했다. 사진에는 수정판의 페달 값을 이전 구현에 그대로 넣은 쌍을 썼다. 충돌 전과 중앙 통과, 나머지 두 묶음의 충돌 전후에는 입력과 궤적, 카메라가 모두 일치한다.

### 수면 위에 새던 전조등

[수면](../src/renderer/riverfront.ts)은 양쪽 강변을 9개 거리로 나눠 둔 [4096×18 RGBA 자료](../src/renderer/river-profile.ts)를 읽는다. 나무 사이의 빈 공간, 지붕 높이와 창의 점등을 반영한다. 철교는 주행 구역 바깥의 원경이다. 차와 움직이는 물체를 거울처럼 다시 그리지는 않는다. [704개 광선](../tests/river-reflections.test.ts)으로 수면 삼각형의 교차 거리를 확인했다.

벽 뒤에 생기던 노면 광원을 분리했다. 540틱에 가로 360~919, 세로 310~429의 [전조등 분리 실험](../dev/art/quay-light.ts)에서 명도가 8단계 이상 변한 수면 픽셀은 보트하우스·역에서 WebGPU 7,161·7,146개, WebGL2 7,162·7,147개였다. 수정 후 네 조건 모두 최대 변화가 0이다. 벽의 좌우에는 각 2,169~2,261픽셀의 광점이 생겼다. 광원을 바꾸지 않고 같은 틱을 다시 그렸을 때 변화는 0이었다.

### 참고와 사용 범위

2026-12-21에 외형·비례와 발광 부위만 대조했다. [필라델피아 역사위원회의 11번 보트하우스 자료](https://www.phila.gov/media/20201026102843/11-Boathouse-Row-updated-10-26-20.pdf)의 석재와 두 층, [Fairmount Park Conservancy](https://myphillypark.org/lighting-up-philadelphia-the-story-behind-boathouse-row/)의 야간 윤곽을 참고했다. 게임에서는 여섯 채로 압축했다. [우정문](https://www.visitphilly.com/things-to-do/attractions/the-china-gate/)의 기와와 [청·적·금색](https://www.visitphilly.com/articles/philadelphia/aapi-cultural-historic-sites/), [미술관의 석재](https://www.phila.gov/media/20230505140730/2600-Ben-Franklin-Pkwy-Submission.pdf#page=8)와 [서쪽 주랑](https://www.phila.gov/media/20250320115052/capital-program-rec-FY2025.pdf#page=30), [30번가 역](https://www.greatamericanstations.com/stations/philadelphia-pa-phl/)의 석회석과 양쪽 주랑을 비교했다. 메시·재질은 코드로 만들었고 참고 사진은 배포하지 않는다. [에셋별 고지](../ASSETS_LICENSE.md)에서 생성 방법과 라이선스를 확인할 수 있다.

## 도심 회귀

[교통·면허·영업](metrics/1.31.0-city-checks.json.gz)에서 소품 3,897개, 모든 기둥 3,094회 접촉과 파손 경계 48조건, 교통 연속성과 위험 접근, 181건의 대기열 재출발, 44개 앵커를 확인했다. 두 경로에서 한영 면허 발급부터 첫 정산·다운로드·백업 복원까지 검사했다.

| [실제 입력의 운송 검사](../scripts/art-journeys.mjs) | 완료 | 틱 | 감지·해소한 교착 | 미해소 |
| --- | ---: | ---: | ---: | ---: |
| 앵커의 서로 다른 순서쌍 | 1,892 | 30,451,278 | 1,919 | 0 |
| 같은 순서쌍에 864조건 분산 | 1,892 | 29,954,260 | 1,782 | 0 |
| 8차종 × 세 시드, 회당 2시간 이상 | 24 | 21,123,222 | 974 | 0 |

교착은 AI 운전자가 막힘을 감지하고 조작으로 빠져나온 횟수다. 장거리 주행의 시드는 20261219, 1337, 99999다. 약 48.9시간의 시뮬레이션에서 실제 호출 697건, 시간대 변경 1,456회를 기록했다. 브라우저의 실시간 장거리 주행은 최종 후보에서 별도로 측정한다.

## 고정 장면 10곳

각 링크의 왼쪽은 1.30.0, 오른쪽은 1.31.0이다. 거리는 촬영 구간 중 표본 15점이 함께 보인 최대 거리, 대비는 지정 영역의 명도 p98−p2다. 모든 행에서 전후 대비와 가림이 동일했다. 보호 영역 안의 포화 픽셀은 0개다.

| 장면 | WebGPU | WebGL2 | 거리 m | 대비 GPU / GL | 판정 근거 |
| --- | --- | --- | ---: | --- | --- |
| C1 브로드 | [비교](images/art/1.31.0/broad-webgpu.jpg) | [비교](images/art/1.31.0/broad-webgl2.jpg) | 48.65 | 182.21 | 시청, 신호, 횡단보도와 차체 반사가 같다. |
| C2 I-676 | [비교](images/art/1.31.0/merge-webgpu.jpg) | [비교](images/art/1.31.0/merge-webgl2.jpg) | 50.00 | 164.27 | 강과 교량 사이에 연석과 석벽이 이어진다. 143,082 / 172,156픽셀 변화, 합류 안내 유지. |
| C3 파크웨이 | [비교](images/art/1.31.0/parkway-webgpu.jpg) | [비교](images/art/1.31.0/parkway-webgl2.jpg) | 49.81 | 104.33 / 103.39 | 나무 사이 원경의 175 / 167픽셀만 변했다. 차선과 후미등 유지. |
| C4 심야 승차 | [비교](images/art/1.31.0/old-city-webgpu.jpg) | [비교](images/art/1.31.0/old-city-webgl2.jpg) | 38.98 | 195.86 | 승객·승차점·점포 불빛이 같다. |
| S1 피트 | [비교](images/art/1.31.0/S1-webgpu.jpg) | [비교](images/art/1.31.0/S1-webgl2.jpg) | 115.24 | 203.68 | 계측선과 피트 경계가 같다. |
| S2 제동 | [비교](images/art/1.31.0/S2-webgpu.jpg) | [비교](images/art/1.31.0/S2-webgl2.jpg) | 115.58 | 197.39 | 제동판과 런오프가 같다. |
| S3 숲길 | [비교](images/art/1.31.0/S3-webgpu.jpg) | [비교](images/art/1.31.0/S3-webgl2.jpg) | 115.39 | 176.59 / 176.38 | 숲과 정상 주행선이 같다. |
| S4 카루셀 | [비교](images/art/1.31.0/S4-webgpu.jpg) | [비교](images/art/1.31.0/S4-webgl2.jpg) | 57.29 | 114.85 / 114.57 | 뱅크의 타이어 자국과 탈출점이 같다. |
| S5 심야 | [비교](images/art/1.31.0/S5-webgpu.jpg) | [비교](images/art/1.31.0/S5-webgl2.jpg) | 115.01 | 148.48 / 146.39 | 고스트와 양옆 반사판이 같다. |
| S6 남쪽 | [비교](images/art/1.31.0/S6-webgpu.jpg) | [비교](images/art/1.31.0/S6-webgl2.jpg) | 115.79 | 176.48 / 176.07 | 목책과 오르막 폭이 같다. |

## 성능과 배포

[10장면·도심 프레임](metrics/1.31.0-art.json.gz) · [북쪽 프레임](metrics/1.31.0-circuit-performance.json.gz)

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 10,801 | 16.7 / 16.8 / 16.8 | 94 / 981,861 | 113.19 | 100 |
| 도심 1280×720 | WebGL2 | 10,801 | 16.7 / 16.8 / 16.8 | 94 / 981,861 | 113.49 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,337 | 137.30 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,337 | 137.59 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,800 | 16.7 / 16.8 / 16.8 | 64 / 1,165,337 | 139.38 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,337 | 137.62 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,521 | 140.25 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,800 | 16.7 / 16.8 / 16.8 | 65 / 1,166,521 | 137.66 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,521 | 140.12 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,800 | 16.7 / 16.8 / 16.8 | 65 / 1,166,521 | 138.07 | 100 |

각 조건에서 180초씩 측정했다. 전체 10조건의 p95는 16.7ms, p99와 최대 간격은 16.8ms 이내였다. 해상도 축소는 없었다. 콜 수는 도심 최대 94회, 북쪽 최대 65회다. 이 수치는 위 장치에서 실제 화면 갱신에 맞춰 측정한 값이다. 가상 시계로 재생한 스틸과 충돌 검사는 제외했다.

두 경로 모두 첫 화면에서 9개 응답으로 2,220,150바이트를 받았다. 정적 파일은 32개, 10,696,458바이트다. 84개 에셋과 지도·고지 다운로드, 배포 번들에서 개발 도구 제외를 확인했다. 도심에서 표집한 프레임당 할당량은 WebGPU 113,291바이트, WebGL2 125,875바이트다. 이 값에는 Three.js와 브라우저·UI 작업도 들어간다. 새 물리 루프는 생성자에서 만든 패널을 순회하고 렌더러는 기존 조명 값을 갱신한다. `npm run verify`에서 62파일 246건을 통과했다.

<a id="replay"></a>

## 재현

저장소에 포함된 자료는 다음 명령으로 재검사할 수 있다. 원본 PNG·입력은 로컬에, 검토용 전후 화면과 SHA-256·측정값은 저장소에 둔다.

```bash
set -e
for check in art-review art-city-checks art-laps art-waterfront-checks; do
  node "scripts/$check.mjs" 1.31.0
done
```

새로 측정할 때는 각 커밋을 독립된 디렉터리에 체크아웃하고 `npm ci` 후 `npm run package:release`를 실행한다. 모든 경로는 절대 경로로 정한다. `proof`는 이 문서가 있는 PR #124의 소스다. `base`는 [1.30.0의 실측](art-light-replay.md), `mask`는 [상점 비교용 1.28.0](art-city.md#replay)을 같은 Chrome에서 다시 찍은 폴더, `rail`은 [물리 3 자료](art-rails.md#replay)다.

| 체크아웃 | 해당 결과 폴더 | 검사 |
| --- | --- | --- |
| ac958bf | `open` | 강과 문기둥 통과 재현 |
| 8b37c55 | `first` | W 및 동일 페달로 이전 강변 진입 |
| 97b0cd2 | `depth` | 첫 석벽의 차체 겹침 |
| d483875 | `portico` | 주랑 작업 전 |
| bb7efa0 | `reflection` | 수면의 전조등 분리 전 |
| 19cf5c9 | `run` | 전체 재검사 |

19cf5c9에서 다음 명령을 사용한다. 페달 기록은 `proof`의 개발 도구 두 파일로 갱신한다. 도심 영업 검사는 [1.29.0 명령](art-city.md#replay)의 `npm run test:journeys`부터 `test:browser:allocations`까지 같은 경로와 로그 이름을 쓴다. 다른 시험이 파일을 덮어쓰기 전에 복사한다.

```bash
set -e
mkdir -p "$run"/{site,cold,rides,license,anchors}
cp "$proof"/dev/browser/quay{,-observer}.ts dev/browser/
unzip -q artifacts/redline-fare-1.31.0.zip -d "$run/site"
export REDLINE_BUILD_DIR="$run/site"
export REDLINE_VIEWS_DIR="$run"
npm run verify
npm run art:contacts
npm run art:waterfront
npm run art:water-contacts
npm run art:water-contacts -- --stress
npm run art:fixtures
npm run art:architecture > "$run/facade.log"
npm run test:contacts -- --all-poles
cp artifacts/{all-poles,poles}.json "$run/"
REDLINE_COMPARE_DIR="$rail" npm run art:rail-surface
REDLINE_COMPARE_DIR="$rail" npm run art:skims -- --stress
npm run test:circuit:diagnostics
for course in gp north south; do
  npm run test:circuit -- --track="$course" --all --diagnose --record --repeat --out="$run/laps/$course"
done
npm run art:city -- --shops
npm run art:circuit
npm run art:compare -- "$base" "$run" --waterfront
npm run art:gate -- "$base" "$run" --waterfront --preflight
REDLINE_CAMERA_REV=b086436e2ea29a263c858c8a7395071c5d54b72e REDLINE_VIEWS_DIR="$run/fixed" npm run art:city -- --shops
node scripts/art-shops.mjs "$mask" "$run/fixed" "$run/shops.json.gz" --waterfront
REDLINE_VIEWS_DIR="$run/poles" npm run test:browser:poles -- --stills
REDLINE_VIEWS_DIR="$run/quay" npm run art:quay
REDLINE_VIEWS_DIR="$run/halls" npm run art:quay -- --halls
REDLINE_VIEWS_DIR="$run/mirrors" npm run art:quay -- --mirrors
# 위에서 지정한 1.29.0의 도심 영업 검사를 실행하고 결과를 run에 보관한다.
npm run test:matrix
npm run test:handling
npm run test:anchors -- --all
cp -R artifacts/{pairs,pairs-summary.json} "$run/"
npm run test:anchors -- --mixed
cp -R artifacts/{mixed-pairs,mixed-pairs-summary.json} "$run/"
npm run test:long-journeys
cp -R artifacts/{long-journeys,long-journeys-summary.json} "$run/"
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$base" "$run" --waterfront --collect
npm run art:package -- "$base" "$run"
```

이전 구현의 체크아웃에서 실행할 때는 위 표에 대응하는 경로만 쓴다. 두 대조군의 과거 실패도 보존한다. `bad`는 잘못된 배치를 재현하기 위한 입력이다. 첫 시도의 15행을 원자료에서 직접 꺼내 쓴다.

```bash
# ac958bf
REDLINE_VIEWS_DIR="$open" npm run art:waterfront -- --before
# 97b0cd2
cp "$proof"/dev/art/{water-contacts,box-depth,contact-sample}.ts dev/art/
REDLINE_VIEWS_DIR="$depth/depth" npm run art:water-contacts -- --before
REDLINE_VIEWS_DIR="$depth/depth" npm run art:water-contacts -- --before --stress
```

8b37c55, d483875, bb7efa0의 각각의 디렉터리에서 `cp "$proof"/dev/browser/quay{,-observer}.ts dev/browser/`와 `cp "$proof"/dev/art/quay-light.ts dev/art/`를 먼저 실행한다. 기존 런타임, 빌드 버전과 ZIP은 유지한다.

```bash
# 8b37c55
REDLINE_VIEWS_DIR="$first/quay" node --import tsx dev/browser/quay.ts --before
REDLINE_QUAY_PEDALS="$run/quay" REDLINE_VIEWS_DIR="$first/controlled" node --import tsx dev/browser/quay.ts --before
# d483875
REDLINE_VIEWS_DIR="$portico/halls" npm run art:quay -- --halls
# bb7efa0
REDLINE_VIEWS_DIR="$reflection/mirrors" npm run art:quay -- --mirrors
# 19cf5c9의 ZIP을 가진 PR #124 소스에서 묶는다.
cd "$proof"
bad="$run/invalid-starts.json.gz"
node -e 'const z=require("node:zlib"),fs=require("node:fs"),d=JSON.parse(z.gunzipSync(fs.readFileSync("docs/metrics/1.31.0-waterfront.json.gz")));fs.writeFileSync(process.argv[1],z.gzipSync(JSON.stringify(d.opening.invalidStarts)))' "$bad"
node scripts/art-city-checks.mjs 1.31.0 "$run" "$base/city-allocations"
node scripts/art-laps.mjs 1.31.0 "$run"
node scripts/art-waterfront-checks.mjs 1.31.0 "$run" "$open" "$first" "$depth" "$bad" "$portico" "$reflection"
```

후속 검증도 1.31.0의 접촉 자료를 기준으로 한다. 강변 이행 옵션 `--waterfront`는 이전 도심에서 넘어오는 비교에만 쓴다.
