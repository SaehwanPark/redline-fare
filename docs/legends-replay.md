# 기록 차량별 검사 재현

[차량과 통과 기준](legends.md#criteria) · [실차 자료와 검증 전용 구간](legends-reference.md#holdout) · [시험 물리](legends-physics.md)

차량별 문서의 게임 소스에서 실행한다. 만타이 두 대는 `models="gt2 gt3"`, 전동 프로토타입은 `models=idr`, V6 하이브리드는 `models=one`, V4 프로토타입은 `models=evo`로 지정한다. `pair.ts`와 `gap.ts`는 만타이 두 대의 비교 전용이다. 검사 도구만 뒤에 추가된 경우 해당 PR의 마지막 커밋으로 실행해도 된다. 메인 루프에서 사용하는 모델, 제동, 계측 방식은 같다. Node 26, 고정된 npm 의존성, 데스크톱 Chrome을 쓴다. `npm ci` 이후 실행하며, 축약본 작성에는 FFmpeg의 libopus와 cwebp도 필요하다. 재검사 결과는 기본적으로 `artifacts/legends`에 남긴다. 배포 파일에는 검사 스크립트와 원시 계측을 넣지 않는다.

## 120Hz 입력과 대조

```sh
set -e
models="gt2 gt3"
root=artifacts/legends
mkdir -p "$root"
npm run verify
npm run package:qa
node --import tsx dev/legends/pair.ts > "$root/pair.json"
for car in $models; do
  for track in gp north south; do
    node --import tsx dev/legends/matrix.ts "$car" "$track" inputs
  done
  node --import tsx dev/legends/matrix.ts "$car" north validation
  node --import tsx dev/legends/holdout.ts "$car" "$root" --control
  node --import tsx dev/legends/contacts.ts "$car"
done
```

- [시험 행렬](../dev/legends/matrix.ts)은 각 차와 트랙마다 별도 Rapier 월드에서 시작한다. Sport, 부품 변경 없음, 마른 낮이다. 북쪽 판본 1은 s=20,232.616m에서 정지 출발하므로 T13까지 599.384m다. 코스의 600m 이내 첫 표본이다. 준비 주행을 포함한 입력 모두를 보존하고 첫 통과에서 계측을 시작한다. 통과 틱의 소수 부분을 포함한다.
- 일반 완주는 시드 731, 계획 계수 0.8이다. 패드 축·키·드래그는 [장치 모사](../dev/circuit/devices.ts)를 60Hz로 갱신하고, 120Hz 페달과 조향 처리 뒤 매 틱의 가속·제동·조향·마우스 위치를 차례대로 Float64로 기록한다. 브라우저 물리 장치 연결은 이 검사에 포함되지 않는다. `validation`은 아날로그, 고정 시드 14729·58313·91009 각각 한 번씩이다. 시드에 따라 최대 5cm 범위에서 목표 경로의 가로 위치가 달라진다. 승차·화면·오디오 난수와 독립적이다.
- [기록기](../dev/legends/run.ts)는 `.f64.gz`를 재생해 계측값, 섹터, 고장 사유, 매 틱의 위치와 사원수, 10m 기록과 고스트 해시를 대조한다. 성공 판정에는 랩 수, 자세 수정, 충돌, 속도·수직·각속도 보호 개입과 비정상 수치 검사도 포함한다. [판정기](../dev/legends/holdout.ts)는 검증 시드의 `.samples.gz`에서 수평 속도와 구간 시간을 읽는다. 1km 이동창은 거리와 시각을 선형 보간하고, 구역 양 끝과 창의 양 끝 중 한쪽이 표본에 닿을 때를 모두 비교한다. 개발용 운전자는 판정표와 영역 좌표를 읽지 않는다. `--control`은 일반 아날로그 입력의 1km별 표를 별도로 남긴다. 중앙값은 검증 시드에만 적용한다.
- [접지](../dev/legends/contacts.ts)는 같은 파일을 한 번 더 주행한다. 틱마다 직전·중간·현재 자세에 네 바퀴를 놓고 회전과 조향에 관계없이 메시 전체를 감싸는 구와 다각형 펜더의 최소 반지름으로 간격을 잰다. 노면은 접촉 법선의 접평면을 쓴다. 접지한 바퀴마다 타이어 그림자 하나를 요구하며 바퀴 바로 아래에서 의도적으로 법선 방향 9mm 올린 그림자 중심과 실제 네 모서리 평균을 비교한다. 떠 있는 동안은 그림자가 없어야 한다. 네 바퀴가 모두 뜬 사건은 이륙과 착지 틱, 위치·속도·직립도·바퀴 하중·자세를 남긴다.
- 연속 주행은 `inputs` 대신 `endurance "$root/long"`을 지정해 같은 시드에서 5랩을 이어 달린다. 세 트랙이 끝난 뒤 `node --import tsx dev/legends/contacts.ts "$car" "$root/long" --endurance`로 확인한다. 북쪽의 독립 세 랩과 별개다.

## 치수와 Chrome

```sh
node --import tsx dev/legends/views.ts $models
for car in $models; do
  node --import tsx dev/legends/inspect.ts "$car"
  node --import tsx dev/legends/evidence.ts "$car"
done
node --import tsx dev/legends/gap.ts
```

[정투영](../dev/legends/showroom.ts)은 실제 렌더 메시와 정적 평지 압축량으로 전장·전폭·전고와 차축 중심 간 길이를 측정한다. 원본 촬영은 1280×640이다. 거울 장착부를 제외한 폭과 거울을 편 전체 폭을 따로 보고한다. 실제 부품 사진은 문서로 연결하고, 게임 차체는 코드로 만든 독자 디자인이다. 사진·원음·제조사 모델 파일은 배포하지 않는다.

[임시 빌드](../dev/circuit/preview.ts)에서만 `REDLINE_LEGEND`에 지정한 고정 프리셋과 [촬영 도구](../dev/legends/film.ts)를 연결한다. 주간과 심야, WebGPU와 WebGL2 각각 1280×720 DPR 1, 추적·보닛 시점으로 북쪽 4720·4824·4887·11812·11905·19107m 통과 직후를 그린다. 각 시점에서 시야 안의 제동판 중심 주변 1×0.4m에 15개 광선을 보낸다. 차체 메시와 가장 먼저 만나는지, 판 중심이 HUD 판이나 버튼에 덮이는지 대조한다. 이는 자기 차와 HUD가 만드는 가림 검사다. 수목과 지형 모두를 대상으로 한 최초 가시 거리 검사는 [환경 검증](art-circuits.md)을 참조한다. 정지 화면의 비용은 워밍업을 마친 다른 애니메이션 프레임에서 읽는다.

[녹음](../dev/legends/recording.ts)은 별도 평지에서 0~1초 대기, 1~10초 전개, 1초 타력, 11초부터 제동 후 정지다. 60Hz로 같은 물리 스냅샷을 두 Web Audio 그래프에 전달하고 24kHz 스테레오를 21초 기록한다. 한쪽만 5초에 정지 후 재개해 PCM 차이와 생성한 루프 수를 확인한다. 10km/h 초과에서 1/60초 RMS가 0.00001 미만이면 누락, 절댓값이 1 이상이면 클리핑이다. `audio.json`의 각 행은 틱·속도·기어·rpm·부하·두 페달·과급·앞뒤 토크와 RMS를 0.2초마다 남긴다. Opus는 청취용이며 수치는 압축 전 PCM에서 잰다.

[검사 결과 묶음](../dev/legends/evidence.ts)은 파일 간 틱·시드·랩·입력과 고스트 해시를 확인한 뒤 `$root/evidence/차량`에 만든다. 게임 소스가 같아도 GPU·Chrome 버전과 오디오 부동소수점 오차로 화면·녹음 바이트는 달라질 수 있다.

### 전동 프로토타입

`models=idr`로 일반 주행과 검증을 마친 뒤 아래와 같이 연속 주행까지 재검사한다. `views.ts`와 `inspect.ts`도 같은 게임 소스로 실행해 둔다.

```sh
for track in gp north south; do
  node --import tsx dev/legends/matrix.ts idr "$track" endurance "$root/long"
done
node --import tsx dev/legends/contacts.ts idr "$root/long" --endurance
node --import tsx dev/legends/brake.ts > "$root/idr-brake.json"
node --import tsx dev/legends/energy.ts idr
node --expose-gc --import tsx dev/legends/electric-heap.ts
node --import tsx dev/legends/evidence.ts idr "$root" "$root/evidence/idr" --long
node --import tsx dev/legends/electric-chart.ts "$root/evidence/idr"
```

- [평지 제동](../dev/legends/brake.ts)은 4km 직선에서 같은 페달로 200km/h에 도달한 뒤 같은 자세·속도에서 배터리 초기값만 바꾼다. 실주행과 분리한 시험으로 3개 제동 곡선 전체와 초기화를 대조한다. 고정 속도의 힘은 별도로 구한다.
- [에너지 검사](../dev/legends/energy.ts)는 저장한 각 입력으로 원래의 계측과 궤적 해시를 확인하고, 매 틱의 kW를 432,000으로 나눠 kWh로 적분한다. 전환 효율과 누적 손실을 따로 넣어 잔량을 두 방법으로 계산한다. T13 에너지는 통과 직후 틱이고, 랩 시각은 여전히 소수 틱이다. 검증 시드의 `episodes`는 첫 통과 후 개방이 시작돼 결승 전에 닫힌 구간이며, `switches`는 준비 주행도 포함한 작동 시작 횟수다.
- [힙 대조](../dev/legends/electric-heap.ts)는 Node에서 전력 공급과 제동 연산을 분리하고 40회 예열 후 각 표본 직전 GC를 요청한다. 비교 전 소스 ad484a7에는 b91811d의 검사 파일만 복사한다. 힙 증분이 음수인 표본은 GC 개입으로 구분한다. 전후 아홉 표본에 음수는 없었다.
- [주행 중 윙](../dev/legends/film.ts)은 물리 스냅샷과 메시의 X축 회전을 같은 틱에서 읽는다. 4개 전환과 기존 48시점을 별도 저장한다. 상면 정투영은 1.39.3부터 차의 길이 방향으로 화면 가로축을 맞춘다.
- 전동차 [녹음](../dev/legends/recording.ts)은 RMS 앞에 모터 rpm, 전달·회생 kW, 개방률과 잔량 kWh를 추가한다. [음향 대조](../dev/legends/tone.ts)는 100ms씩 한 창에서 회전수에 대응하는 차수와 스펙트럼 극대값을 비교한다. [그래프](../dev/legends/electric-chart.ts)는 두 렌더러의 제어 신호 일치와 표본 간 24틱을 검증한 후 그린다.

## V6 하이브리드

`models=one`으로 위의 일반 입력, 검증, 치수, Chrome 검사를 마친 뒤 아래 명령을 실행한다. `--long`을 붙인 결과는 장거리 입력과 에너지까지 포함한다.

```sh
for track in gp north south; do
  node --import tsx dev/legends/matrix.ts one "$track" endurance "$root/long"
done
node --import tsx dev/legends/contacts.ts one "$root/long" --endurance
node --import tsx dev/legends/hybrid.ts > "$root/one-hybrid.json"
node --import tsx dev/legends/energy.ts one
node --import tsx dev/legends/evidence.ts one "$root" "$root/evidence/one" --long
node --expose-gc --import tsx dev/legends/hybrid-heap.ts one > "$root/evidence/one/heap.json"
node --import tsx dev/legends/hybrid-chart.ts one "$root/evidence/one"
```

- [평지 검사](../dev/legends/hybrid.ts)는 시드 731에서 기본 차고와 트랙 차고를 각각 600틱 안정시켜 1,800틱 동안 바닥 높이와 네 레이 원점을 측정한다. 별도 가속 시험에서 속도 제한, 변속과 제동 전환을 검사하고 225km/h 주행 중 조향으로 윙과 벤트의 복귀를 대조한다. 배터리 경계 실험 4건은 주행 중 잔량만 바꾼 뒤 제동과 가속을 반복한다.
- [에너지](../dev/legends/energy.ts)의 회수량에는 제동과 배기 발전이 포함된다. 누계는 출발부터 끝까지이며 `flying`은 T13 통과 사이의 값이다. [녹음](../dev/legends/recording.ts) 표본은 전동차의 잔량 뒤에 엔진·전륜·크랭크·압축기·발전기 kW, 벤트 rad, RMS를 둔다. [그래프](../dev/legends/hybrid-chart.ts)는 두 렌더러에서 RMS를 제외한 같은 제어값을 확인하고 16초까지 0.2초 간격으로 그린다. 변속의 정확한 틱은 평지 검사를 쓴다.
- [힙 표본](../dev/legends/hybrid-heap.ts)은 각 회차마다 새 구동계를 준비해 240틱 가속·180틱 제동 주기를 반복한다. 40회 예열 뒤 9회를 측정한다. 비교 전 6fdbb7b에는 이 파일을 복사해 `d.input.speed`부터 `d.drive`까지를 `d.drive(spec, out, speed, brake ? 0 : 1, 8900, dt, brake ? 0.7 : 0, 0, 1)`로 바꾼다. 이전 버전에서 마지막 힙 한도 단언이 실패하는 것은 비교 대상 현상이다.

## V4 프로토타입

`models=evo`로 위의 일반 입력과 독립 검증, 치수, Chrome 검사를 먼저 마친다. 두 실패 사양의 수치는 [첫 시안](data/legends/evo/initial.json)과 [두 번째 시안](data/legends/evo/second.json)에서 확인한다. 각 파일의 `source`로 별도 작업 경로를 만들어 당시의 `matrix.ts evo north validation`과 `holdout.ts evo`를 실행하면 해당 판정에서 중단된다.

```sh
for track in gp north south; do
  node --import tsx dev/legends/matrix.ts evo "$track" endurance "$root/long"
done
node --import tsx dev/legends/contacts.ts evo "$root/long" --endurance
node --import tsx dev/legends/energy.ts evo
node --import tsx dev/legends/sprint-grip.ts > "$root/evo-grip.json"
node --import tsx dev/legends/sprint-boost.ts > "$root/evo-boost.json"
node --import tsx dev/legends/crests.ts "$root"
node --import tsx dev/legends/evidence.ts evo "$root" "$root/evidence/evo" --long
node --import tsx dev/legends/pursuit.ts "$root" "$root/evidence/evo"
node --expose-gc --import tsx dev/legends/hybrid-heap.ts evo > "$root/evidence/evo/heap.json"
node --import tsx dev/legends/hybrid-chart.ts evo "$root/evidence/evo"
```

- [원선회](../dev/legends/sprint-grip.ts)는 북쪽과 분리한 평지에서 좌우 두 방향, 초기 시안과 여섯 가지 정점 마찰계수를 비교한다. [가속 대조](../dev/legends/sprint-boost.ts)는 시드 731로 전륜 양의 구동 출력만 0으로 만든 차와 비교한다. 정지에서 전개한 뒤 같은 위치에서 제동한다. GP와 남쪽의 랩당 전기 전달량은 계수 0.99에서 따로 잰다. 이전 전달량은 같은 함수에서 시안 5219b3e의 상시 보조·배기 128kW·초기와 상한 12kWh·항력 면적 1.55㎡·정점 2.44를 쓰고 계수 0.922·0.99·1.0을 비교했다.
- [접지 검증](../dev/legends/crests.ts)은 원시 입력 재생 중 각 틱의 적분 전 자세에서 차체 9점과 바퀴 4곳을 검사한다. 약 10m 간격의 `samples`는 틱·거리·속력·접지 비트·왼앞부터 좌우 순서의 네 하중·직립도다. `events`는 표본 사이도 포함한 모든 전환 틱, 적분 후 자세와 속도, 네 하중이다. 0N이 된 접지 틱과 레이가 노면에 닿지 않는 틱을 분리한다. [하중 그림](data/legends/evo/loads.svg)은 시드 14729의 원시 `.samples.gz`에서 44열씩 묶어 거리(0부터 세어 2열)에 따라 25·30·35·40열을 1,000으로 나눈 값이다. 아래는 같은 시드의 `events`에서 각 바퀴의 해제 틱부터 복귀 직전까지를 채웠다.
- [고속 추적](../dev/legends/pursuit.ts)은 `inspect.ts`가 두 번째 랩에 촬영한 파일을 쓴다. 4곳에서 두 시점의 고스트를 켜고 끈 PNG를 같은 틱과 같은 카메라로 대조한다. 39×27 창에서 채널 하나라도 8 이상 달라진 픽셀이 20개를 넘고 최대 차이가 24 이상이어야 한다. 음향은 V6와 같은 열 순서이며 크랭크와 전동 압축기는 0이다.

## 실시간 측정

```sh
for car in $models; do
  for h in 900 1080; do
    flag=""
    if [ "$h" = 1080 ]; then flag="--1080p"; fi
    REDLINE_LEGEND="$car" REDLINE_VIEWS_DIR="$root/budget/$car-$h" \
      node --import tsx dev/circuit/budget.ts $flag
  done
done
first=${models%% *}
REDLINE_VIEWS_DIR="$root/budget/city-$first" node --import tsx dev/browser/budget.ts
node --import tsx dev/legends/cost.ts $models
```

위 명령은 POSIX 셸 또는 Bash 기준이다. 북쪽은 두 번째 랩 11km까지 준비한 뒤 [성능 기록기](../dev/circuit/budget.ts)의 감속과 3초 예열을 거쳐 측정한다. 실제 RAF 간격과 렌더러 통계를 읽는다. 개인 고스트와 소리 켬, 적응형 화질, 두 해상도·주야간·두 렌더러 모두 180초씩이다. 도심은 [퇴근길](../dev/browser/budget.ts) 1280×720 두 렌더러에서 첫 180초와 정산까지 포함하는 210초를 확인한다. [집계](../dev/legends/cost.ts)는 소스·Chrome 버전과 종료 자세, 원본 프레임에서 다시 계산한 p95·p99·최대 간격, 드로우·삼각형·힙과 DRS 범위를 확인한다. GC 후 힙 바이트와 최대 힙 MiB는 별개다. 이 단계의 계측용 빌드는 최종 후보 ZIP 검사를 대신하지 않는다.
