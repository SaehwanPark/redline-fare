# 필라델피아 거리와 교통 · 1.29.0

[Phase 15 기준](artwork.md#phase-15) · [PR #121](https://github.com/SaehwanPark/redline-fare/pull/121) · [거리·교통·영업 원자료](metrics/1.29.0-city-checks.json.gz) · [10장면과 도심 프레임](metrics/1.29.0-art.json.gz) · [북쪽 주야간 프레임](metrics/1.29.0-circuit-performance.json.gz)

[구현 0e3ac3d](https://github.com/SaehwanPark/redline-fare/commit/0e3ac3d8463405b653ae31c189172cadca184744)과 [1.28.0](art-circuits.md)을 Apple M3 Max, Chrome 159.0.8154.108에서 비교했다. ZIP은 32파일, 5,065,266바이트, SHA-256 `ebf6b41bffb8458cc70e60e932cfd12314804cffa4b10293517885a66bdfd893`이다. 두 경로 모두 콜드 로딩 9응답, 전송 2,201,979바이트, 정적 파일 10.15MiB다. 라이선스 73개 항목, 고지문과 지도 다운로드를 원본과 대조했다.

## #108 · 시청과 점포

[![왼쪽 1.28, 오른쪽 1.29. 시청, 강 건너 교량, 파크웨이 상가, 심야 쇼윈도](images/art/1.29.0/details-webgpu.webp)](images/art/1.29.0/details-webgpu.webp)

[WebGL2의 같은 부분](images/art/1.29.0/details-webgl2.webp). 시청과 강변은 원경, 아래 두 줄은 같은 크기로 자른 지상층이다. 원본은 1280×720, DPR 1, DRS 100%, 한국어 HUD다.

[브로드의 1층](../src/renderer/block-design.ts)을 먼저 바꿨다. 점포마다 문틀과 유리 깊이, 천 차양·곡면 차양·돌출 간판·채광창·아케이드·외곽 틀을 조합한다. 똑같이 환하던 심야 점포는 문을 닫은 곳의 블라인드와 실내 밝기를 따로 조정했다. 네 구역의 점포와 위층 창틀·석재·지붕선에 같은 건물 좌표를 쓴다. 시청 두 방향의 시계, 강 건너 구조물과 물에 비치는 수목 높이를 구분했다. 원경 교량은 주행 영역 밖에 둔 장식이다.

[간판과 안내의 가시 면적 검사](../dev/art/shop-visibility.ts)는 실제 장면에서 동일한 행렬과 그리기 범위, 깊이와 나뭇잎의 알파 경계를 사용한다. 한 픽셀당 중앙 표본 하나로 점포와 안내를 구분하고, 대상만 그린 투영 면적과 모든 물체를 함께 그린 면적을 센다. 투영은 되지만 가려진 부분을 다른 각도의 숫자와 합치지 않았다.

| 장면 | 확인한 점포 수 | 같은 외형 인접 쌍 | 최대 연속 수 | 랜드마크의 보이는 픽셀 | 투영 면적 중 가림 |
| --- | ---: | ---: | ---: | ---: | ---: |
| C1 브로드 | 23→20 / 21 | 6→0 | 2→1 | 16,037→17,169 / 17,170 | 20.25→15.78% |
| C2 합류 | 18→7 | 4→0 | 2→1 | 7,867→7,889 / 7,890 | 31.83→31.64% |
| C3 파크웨이 | 15→14 | 4→0 | 2→1 | 210→237 | 96.61→96.17% |
| C4 올드 시티 | 32→27 / 25 | 6→0 | 2→1 | 3,715→5,239 | 57.45→40.23% |

- 값이 다르면 WebGPU / WebGL2 순서다. C1은 시청만, 나머지는 시청 이외의 랜드마크를 합산했다. C3은 시야 가장자리 건물의 일부만 보였다. 시계탑과 건물 자체의 윤곽이 달라졌으므로 보이는 면적과 투영 면적을 같이 기록했다.
- 같은 건물·면에서 길을 따라 바로 이웃한 점포만 센다. 이름과 칠을 제외한 형태로 판정하고 이름은 별도로 검사했다. 이름은 두 버전 모두 연속 중복이 없다. 8픽셀은 측정 대상에 포함하는 최소 면적이다. 그 크기에서 글자를 읽을 수 있음을 의미하지 않는다. 1.28의 간판은 차양 일부와 같은 메시였고 1.29는 분리했다. 그래서 브로드에서는 양쪽 모두 보인 이웃 14쌍만 다시 대조했다. 그중 똑같던 6쌍이 모두 구별됐다. C2는 공통으로 보인 인접 쌍이 없어 거리 전체의 설계와 장면별 관찰을 구분했다.
- 197개 블록, 6,504점포 모두 연속 형태와 상호 중복이 없다. [외벽과 보행 공간](../dev/art/architecture.ts)을 계산한 결과 유리와 충돌면 사이 최대 0.027mm, 문틀·장식 38,366개 및 차양 돌출부 최저 2.7495m, 교차로까지 포함한 도로와의 최소 이격 5.603m다.
- 거리명·신호·회전 안내·승차 표식을 가린 신규 픽셀은 두 렌더러 모두 0이다. 초기 가로수에서 합류 지점의 거리명 1픽셀이 가려져 중복 가지를 제거하고 재검사했다. C1에서 거리명 896, 신호등 47, 방향 735픽셀, C2에서 합류 화살표 1,894픽셀, C4에서 승차 표식 1,444 / 1,406픽셀을 보존했다.

## #109 · 도로와 맞닿는 소품

[공용 배치](../src/shared/street-layout.ts)의 좌표, 각도와 종류를 그대로 사용했다. [실제 인스턴스와 Rapier 비교](../dev/art/fixtures.ts)는 GPU용 Float32 변환을 충돌체의 지역 좌표로 옮겨 받침 외곽, 축 단면, 줄기의 반지름과 다각형 변 중앙까지 확인한다. 회전한 벤치는 충돌 상자의 바깥 면과 좌석·등받이 높이를 비교한다. 벤치 다리 사이 공간까지 별도 충돌체로 만들지 않았다.

| 종류 | 개수 | 200m 청크 여러 개에 속한 수 | 최대 이격 |
| --- | ---: | ---: | ---: |
| 줄기 | 1,735 | 14 | 1.666mm |
| 벤치 | 615 | 9 | 0.001mm 미만 |
| 가로등 | 1,362 | 1 | 0.501mm 미만 |
| 신호기 | 185 | 0 | 0.501mm 미만 |

가로등에 단 깃발 422개는 받침과 좌표·방향이 같다. 나뭇가지는 통행 높이 위에서 시작한다. 보도 이음새에 걸친 나무는 양쪽 판석에 맞추어 철제 덮개를 나눴다. 보도 밖에는 흙과 낙엽을 지면에 붙였다. 받침이 잔디 위에 솟던 시안은 제외했다.

- 시드 71, 8차종, 8·28m/s, 좌우, 접근각 4개, 가장 가는 나무·굵은 나무·벤치의 단독 시험에서 간격 5cm와 10cm로 지난 768건 모두 충돌이 없었다. 실측 간격은 49.25~50.55mm와 99.24~100.59mm였다. 12cm를 겹친 384건에서는 모두 접촉했다. 각 조건의 초기 위치와 속도만 설정했다.
- 지도에 있는 모든 신호기와 가로등에 8·20m/s로 접근했다. 3,094회 모두 지정한 물체에 한 번만 충돌했다. 저속에서는 받침과 축이 활성, 고속에서는 같은 강체의 충돌체 둘이 모두 비활성이었다. 차종별 파손 경계 48건에서 정면 임계값 위쪽만 파손됐다. 떠났다가 복귀하는 4조건에서 추가 충격·감점 0회, 복구 후 재접촉 1회였다.
- [공통 접촉 1,056건](metrics/1.27.1-art-impacts.json.gz)을 두 번 재생했다. 압축 원본이 1.28과 같았다. 물리·영업 저장·개인 최고 기록의 형식을 바꾸지 않았다.

[![각 줄은 기둥이 서 있을 때, 넘어질 때, 재진입 뒤, 복구 뒤의 모습이다](images/art/1.29.0/poles-webgpu.jpg)](images/art/1.29.0/poles-webgpu.jpg)

[WebGL2의 같은 검사](images/art/1.29.0/poles-webgl2.jpg). 위에서 주간 신호기·가로등, 심야 신호기·가로등이다. 같은 기둥을 36회 관찰하고 0·12·23·35번째 화면을 실었다. 충격, 효과음 호출, 카메라 반응은 각 한 번이다. 파손된 신호기의 등화와 거리명, 가로등의 부착물 네 종류와 보도에 비추던 빛이 사라지고 복구 뒤 재등장했다.

[그림자 검사](../dev/art/pole-shadow.ts)는 선택한 기둥만 따로 그려 그림자를 켜고 끈다. 물체의 색과 깊이는 유지한다. 960×540에서 RGB 합이 3보다 많이 어두워진 픽셀 수를 비교했다. 주간 신호기는 WebGPU 2,669→1,100→2,465, WebGL2 2,667→1,106→2,464였다. 심야 가로등은 각각 633→493→777, 634→493→773이었다. 심야 신호기는 이미 건물 그림자 안에 있어 정상 조명에서는 세 시점 모두 차이가 없었다. 다른 물체의 그림자만 끈 별도 검사에서 1,253→1,086→1,659와 1,253→1,083→1,652였다. 단독 그림자 중심은 쓰러진 동안 50픽셀 넘게 이동했고 복구 뒤 처음의 25픽셀 안에 있었다.

## #110 · 안내와 교통, 영업

| 장면 | WebGPU | WebGL2 | 목표와 관찰 | 거리 m | 대비 |
| --- | --- | --- | --- | ---: | ---: |
| C1 | [비교](images/art/1.29.0/broad-webgpu.jpg) | [비교](images/art/1.29.0/broad-webgl2.jpg) | 시계와 맨사드 지붕을 분리했다. 브로드의 점포 반복은 2→1, 신호 가림 증가 0 | 48.65 | 148.1→158.8 |
| C2 | [비교](images/art/1.29.0/merge-webgpu.jpg) | [비교](images/art/1.29.0/merge-webgl2.jpg) | 강 건너 교량·스카이라인과 반사 추가. 합류 화살표 1,894픽셀 유지 | 50.00 | 164.4→164.5 |
| C3 | [비교](images/art/1.29.0/parkway-webgpu.jpg) | [비교](images/art/1.29.0/parkway-webgl2.jpg) | 잔디와 보도의 경계, 가로수 사이의 역광 통로가 구분된다. 안내 126픽셀 유지 | 49.81 | 100.6→115.6 / 100.6→115.2 |
| C4 | [비교](images/art/1.29.0/old-city-webgpu.jpg) | [비교](images/art/1.29.0/old-city-webgl2.jpg) | 쇼윈도와 내린 블라인드, 가로등 아래 보도가 구분된다. 승차 표식의 새 가림 0 | 38.98 | 198.9 |
| S1 | [비교](images/art/1.29.0/S1-webgpu.jpg) | [비교](images/art/1.29.0/S1-webgl2.jpg) | 피트와 계측선 RGB 일치 | 115.24 | 204.3 |
| S2 | [비교](images/art/1.29.0/S2-webgpu.jpg) | [비교](images/art/1.29.0/S2-webgl2.jpg) | 헤어핀 제동 표지와 출구 RGB 일치 | 115.58 | 198.2 / 198.9 |
| S3 | [비교](images/art/1.29.0/S3-webgpu.jpg) | [비교](images/art/1.29.0/S3-webgl2.jpg) | 숲·사면과 진행 방향 RGB 일치 | 115.39 | 172.9 / 172.8 |
| S4 | [비교](images/art/1.29.0/S4-webgpu.jpg) | [비교](images/art/1.29.0/S4-webgl2.jpg) | 콘크리트 줄눈·연석 RGB 일치 | 57.29 | 116.7 / 116.6 |
| S5 | [비교](images/art/1.29.0/S5-webgpu.jpg) | [비교](images/art/1.29.0/S5-webgl2.jpg) | 심야 흰선과 고스트 RGB 일치 | 115.01 | 138.6 / 138.4 |
| S6 | [비교](images/art/1.29.0/S6-webgpu.jpg) | [비교](images/art/1.29.0/S6-webgl2.jpg) | 경사와 목재 시설 RGB 일치 | 115.79 | 184.2 / 184.0 |

링크의 왼쪽이 1.28.0, 오른쪽이 1.29.0이다. 도심은 시드 20261219, 순정 전륜 해치백, Comfort, 기본 추적 카메라, 서킷은 시드 71이다. 거리는 15개 표본이 모두 보인 가장 먼 지점, 대비는 같은 화면 영역의 명도 p98−p2다. [허용폭](art-baseline.md#100-이후-판정) 안에서 채택했다. 같은 입력의 120Hz 궤적·틱·접촉·카메라와 안내별 최초 가시 거리, 화면 밖·차체 가림을 비교했다. 서킷은 여섯 장면 모두 두 경로의 RGB가 각각 같았다.

| 검사 | 관찰 |
| --- | --- |
| 초기 교통 | 4시간대 × 500회, 차량 62,000대에서 배치 겹침 0건 |
| 직진·좌우 시야 | Chrome 두 경로, 각 600표본에서 실제 표시 대수와 활성 대수 일치. 시야 내 생성·소실 0건 |
| 8차종 × 8시드 | 16:9와 21:9로 투영했다. 생성 12,616·제거 13,000건에서 가시 오류 0건, 한 틱 최대 이동 0.251m 미만 |
| 건물 뒤 대조 | 생성 8건·제거 8건을 두 경로로 다시 그렸다. 빈 장면과 가려진 차의 픽셀이 일치했고, 앞으로 옮겨 보이게 한 대조군은 모두 달랐다 |
| 접근과 경고 | 위험 접근 88건에서 정면 강제 접근의 6건은 설정한 충격 속도 범위 안이었다. 나머지 조건에서 접촉 0건. 두 경로 모두 경고 틱 2, 차로 변경 213, 제동등 420 |
| 대기열 | 호출을 수락한 뒤 75초간 입력을 멈춘 192건에서 충돌 0건. 별도 128시드에서 오래 기다린 181대 모두 같은 차량으로 1m 이상 전진. 최소 측정 간격 0.885m, 차로 해제 뒤 가장 늦은 재출발 18.925초 |
| 44개 앵커 | 모두 한 번씩 출발지와 도착지로 사용했다. 766,815틱, 청크 변경 420회, 돌발 상황 123회, 우회 22회. 교착 감지 48회 모두 해소. 보정·리셋·시간 초과 0건 |
| 신규 면허 | 과속·충돌 실패 후 재시험. 기능 100점, 도로주행 97점, 면허 백업 복원 뒤 첫 운송 21,659틱, 충돌 0건, 정산 한 번으로 152달러 |
| Chrome 실배포 빌드 | 800×500, 한국어·영어 × 두 경로의 시험·발급·첫 호출·첫 정산·다시 접속 통과. 최대 93드로우 |
| 별도 저장·복구 | 42회 운송 시험에서 만든 구매 전후 저장 사용. 14건, 두 차종, 잔액 106달러와 별점 합계 49.5를 복원. 형식 오류 5종, 용량 부족, 다른 탭의 갱신, 손상 저장을 보호하고 예전 형식 면허 복원 확인 |
| 한국어 연속 운송 | 두 경로 모두 도심 21:9의 15,139프레임에서 세 번 정산한 뒤 638달러. 최대 95드로우. 미니 시티는 4,605프레임에 최대 60드로우 |

## 성능

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 10,801 | 16.8 / 16.8 / 16.8 | 93 / 816,613 | 95.88 | 100 |
| 도심 1280×720 | WebGL2 | 10,801 | 16.7 / 16.8 / 16.8 | 93 / 816,613 | 100.36 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 127.10 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,800 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 126.32 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 132.27 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 132.52 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.8 / 16.8 / 16.8 | 65 / 1,166,305 | 127.53 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,305 | 127.79 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,305 | 131.42 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,305 | 131.30 | 100 |

실시간 조건마다 180초씩 기록했다. 정지 화면 촬영과 입력 재생에 쓰는 가상 시계는 제외했다.

첫 정산에 이르는 1,000번째 프레임부터 2,348프레임을 별도로 표집했다. 전체 추정 할당은 WebGPU 108,177→108,940, WebGL2 125,741→134,175바이트/프레임이다. WebGL2의 Three.js 표본이 56,491→64,866으로 늘었고 주로 유니폼 갱신에 잡혔다. 게임의 렌더링 모듈 표본은 각각 1,692→1,674, 1,625→1,751이었다. 새 지면·수목·기둥 형상은 장면 생성 때 만들고 주행 중에는 미리 할당한 인스턴스 버퍼를 갱신한다. 표집만으로 전체 무할당을 보증할 수 없다. 시험 장비 외의 성능과 주관적 주행 감각은 판정하지 않았다.

<a id="replay"></a>

## 재현

저장소의 압축 자료만 다시 확인할 수 있다.

```sh
node scripts/art-review.mjs 1.29.0
node scripts/art-city-checks.mjs 1.29.0
```

원본은 npm, Chrome, FFmpeg, cwebp로 만든다. [1.28.0의 10장면과 접촉 자료](art-circuits.md#replay)를 `base`로 둔다. 기준 쪽은 [관찰 도구만 추가한 c70f5cd](https://github.com/SaehwanPark/redline-fare/commit/c70f5cd62df3ca0eb41cbb04f3022f0feba0553c), 후보는 위의 구현 커밋을 각각 새 디렉터리에 둔다. 양쪽에서 `npm ci`, `npm run package:release` 후 ZIP 해시를 확인한다. 기준 쪽의 `dev/art/shop-visibility.ts`는 후보의 알파 처리 버전으로 맞추고, 아래 명령에 쓰는 `scripts/art-city-*.mjs`와 `scripts/art-shops.mjs`는 근거를 추가한 PR의 파일을 후보에 둔다. 이 도구들은 배포본에 포함되지 않는다. `base`, `masks`, `run`은 절대 경로이며 `masks`와 `run`은 새 폴더다.

```bash
# 1.28.0 비교 체크아웃
REDLINE_VIEWS_DIR="$masks" npm run art:city -- --shops
REDLINE_ALLOCATIONS_DIR="$masks/city-allocations" npm run test:browser:allocations

# 1.29.0 구현 체크아웃
set -e
mkdir -p "$run"/{site,cold,rides,license,anchors}
unzip -q artifacts/redline-fare-1.29.0.zip -d "$run/site"
export REDLINE_BUILD_DIR="$run/site"
export REDLINE_VIEWS_DIR="$run"
npm run verify
npm run art:architecture > "$run/facade.log"
npm run art:fixtures
npm run art:city -- --shops
node scripts/art-shops.mjs "$masks" "$run" "$run/shops.json.gz"
npm run art:circuit
npm run art:contacts
npm run test:contacts -- --all-poles
cp artifacts/{all-poles,poles}.json "$run/"
REDLINE_VIEWS_DIR="$run/poles" npm run test:browser:poles -- --stills
node scripts/art-city-images.mjs "$base" "$run"
npm run art:compare -- "$base" "$run"
npm run art:gate -- "$base" "$run" --preflight
npm run test:journeys
npm run test:license
npm run test:conflicts
npm run test:continuity > "$run/continuity.log"
npm run test:anchors
npm run test:queues
cp artifacts/{journeys,license,progression,continuity-rush,continuity-night,anchors-summary,parked,released-queue}.json "$run/"
cp artifacts/conflicts/summary.json "$run/conflicts.json"
cp artifacts/anchors/*.json "$run/anchors/"
npm run test:browser:cold
cp artifacts/browser/cold/local-*.json "$run/cold/"
REDLINE_CREDITS_DIR="$run/credits" npm run test:browser:credits
REDLINE_VIEWS_DIR="$run/traffic" npm run test:browser:continuity -- --routes
cp artifacts/browser/{route-continuity,blocked-examples}.json "$run/traffic/"
REDLINE_VIEWS_DIR="$run/conflicts" npm run test:browser:conflicts -- --stills
npm run test:browser:license -- --full > "$run/issue.log"
cp artifacts/browser/license/*.png "$run/license/"
REDLINE_BACKUPS_DIR="$run/backups" npm run test:browser:backups
npm run test:browser:rides -- --ko > "$run/rides-gpu.log"
npm run test:browser:rides -- --ko --webgl2 > "$run/rides-gl.log"
cp artifacts/browser/{philly,mini_city}-*draws.json "$run/rides/"
REDLINE_ALLOCATIONS_DIR="$run/city-allocations" npm run test:browser:allocations
node scripts/art-city-checks.mjs 1.29.0 "$run" "$masks/city-allocations"
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$base" "$run" --collect
npm run art:package -- "$base" "$run"
```

브라우저 회귀 중 계측을 추가한 장면은 동일 구현에서 임시 빌드로 만든다. 면허·연속 운송·백업·고지문·콜드 로딩 검사는 풀어 놓은 ZIP을 쓴다. 화면 검토용 무손실 PNG와 입력은 로컬에 남고, 저장소에는 비교 이미지와 입력·궤적 해시, 측정 원자료가 들어간다. 조명·시점 변경과 주행 영상 검토는 후속 단계로 남긴다.
