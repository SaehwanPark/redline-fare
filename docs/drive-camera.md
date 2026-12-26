# 주행 시점과 운전석

1.86.0부터 추적 시점은 **근접**이 기본이다. 이전 거리는 **설정 → 카메라 → 추적 거리 → 원거리**에서 선택한다. [속도별 화면 폭과 가림](av-chase.md)은 주행 중 실제 픽셀로 측정했다.

1.87.0부터 혼자 정차한 상태로 새 주행을 시작하면 [뒤쪽 사선에서 추적으로](av-launch.md) 0.83초 동안 이동한다. 조작하면 바로 끝나며 재시작과 진행 중인 경기에서는 생략한다. **설정 → 카메라 → 카메라 움직임 줄이기**나 운영체제의 동작 줄이기를 켜면 출발 이동, 속도에 따른 추적 화각 변화와 노면 흔들림을 줄인다.

주행 중 `V`나 패드 `LB`를 누르면 추적 → 보닛 → 운전석 → 추적 순으로 바뀐다. 서킷에서는 오른쪽 위 카메라 버튼을 눌러도 된다. 도심과 운전 연습, 서킷과 산길에 같은 설정을 쓴다. 대회에서 다른 차량의 결승을 지켜보는 동안은 그 차를 뒤따른다.

- **설정 → 카메라**에서 시점과 수직 시야각을 고른다. 범위는 54~78°, 기본값은 64°다. **카메라 초기화**로 근접 추적, 운전석 64°와 하단 계기 표시를 복원하고 게임의 동작 줄이기를 끈다. 운영체제 설정은 그대로 따른다.
- 운전석에서 `[`는 2° 줄이고 `]`는 2° 늘린다. `\` 키는 시점을 유지하고 64°로 돌아간다. 브라우저에 저장하지 못하면 이번 실행에만 적용한다.
- 시점을 처음 고르기 전에는 저장된 서킷의 보닛 선택을 따른다. 시점과 시야각은 주행 기록·고스트·조작 방식의 키를 바꾸지 않는다.

## 1.81.0 · 대표 차량

시트는 보간된 차체 자세를 따라간다. 눈 위치를 차내에 고정하고 경사와 차체 기울기를 반영한다. 고개를 돌려도 시트 중심이 움직이지 않는다. 전륜 일반차는 왼쪽, Impulse WR-6는 오른쪽에 앉는다. 핸들은 앞바퀴 각도와 같은 방향으로 돌아가며 두 차의 표시 비율은 각각 13.5와 11.8이다. 실차 제원을 보증하는 값은 아니다.

실내·핸들·계기판은 저장소에서 직접 작성한 형상과 색으로 구성한다. 첫 운전석 선택에만 코드를 요청하고 문자와 눈금은 차량을 열 때 캔버스에 한 번 그린다. 주행 중 숫자는 같은 표면의 문자 좌표를, 바늘은 꼭짓점을 갱신한다. 속도는 절댓값을 반올림한다. 회전수와 기어는 하단 계기와 같은 규칙으로 읽는다. 조향 중 핸들 살이 계기 일부를 지나므로 하단 숫자를 함께 표시한다.

### 재현 방법

`pnpm run build` 뒤 저장소 루트에서 실행한다. 1.67.1은 전체 작업의 기준선이고, 주행 시간·획득 대조 대상은 1.80.0이다.

```sh
node --import tsx dev/drive/view-controls.ts
node --import tsx dev/drive/cabin-views.ts
DRIVE_VIEWS_DIR=artifacts/drive/60a node --import tsx dev/drive/earn.ts --case --quick --cockpit
DRIVE_VIEWS_DIR=artifacts/drive/60a node --import tsx dev/drive/earn.ts --case --quick --cockpit --gl
DRIVE_VIEWS_DIR=artifacts/drive/60a/perf node --import tsx dev/drive/budget.ts --detail --drive --cockpit --routes=city,practice,race,mountain
node --import tsx dev/drive/audit-cabin.ts
node --import tsx dev/drive/audit.ts docs/data/drive/60a city practice race mountain
```

- 첫 명령은 배포용 코드에서 예전 GP 선택과 221.774초 개인 기록을 설치한다. 가속을 유지하면서 키·버튼·패드로 30회 전환하고 재접속, 시야각 양 끝과 초기화, 저장 거부를 확인한다.
- 두 번째 명령은 계측용 빌드에서 도심 시드 71의 일반차와 GP 시드 71·하루나산 다운힐 시드 41001의 두 차를 120Hz로 진행한다. 주행·급제동·급회전·충격·복구의 위치와 틱을 대조한다. 시드 41001은 자세 확인에만 쓴다. 차량 성능은 변경하지 않는다.
- `artifacts/drive/60a/views`에 정지 화면·차량 마스크·숫자와 안내의 영역을 기록한다. 전방 중앙은 계기를 제외한 화면의 가로 40~60%, 세로 34~55%다. 실내가 이 구역을 가리는 픽셀과 하단 숫자를 덮는 차량 픽셀을 센다. `tests/cabin-clearance.test.ts`는 최대 시야각에서 고개를 돌릴 때 근접면이 차지하는 영역과 실내 삼각형을 대조한다.
- 실시간 계측은 1440×900 심야에 도심 첫 호출 대기와 자유 연습 정지, GP 8대와 산길 배틀 주행을 각각 60초씩 기록한다. 마지막 두 명령은 [보관한 표본](data/drive/60a)을 다시 집계한다. 새 측정은 각각 `artifacts/drive/60a`와 하위 `perf`를 경로 인수로 사용한다.

## 1.82.0 · 실내와 후방 보기

- `Z` 또는 패드 왼쪽 스틱 버튼(L3)을 누르는 동안 뒤를 본다. 키나 스틱을 놓으면 사용하던 시점과 시야각으로 돌아온다. 후방을 보는 동안 화면 상단에 방향을 표시하고 앞쪽 코너 카드는 숨긴다. 차 뒤에서 차체의 뒤쪽을 향하는 시점이라 거울처럼 좌우를 뒤집지 않는다.
- `I`로 화면 하단의 속도·변속·회전수 표시를 한 번에 숨긴다. 3D 운전석 계기와 주행·도전 상태는 유지한다. 첫 화면의 **설정 → 카메라**에서도 선택할 수 있다. `N`은 별도로 서킷과 산길의 코너 안내 또는 도심의 경로 화살표를 바꾼다.
- [차량별 시트와 계기](../src/renderer/cabin-layout.ts)는 공통 실내 다섯 종류에 차체별 눈 위치, 조향비, 핸들 크기, 속도 눈금과 색을 적용한다. 왼쪽과 오른쪽 배치는 게임 내 모델 기준이다. 일본 스포츠 5대는 오른쪽, 좁은 프로토타입 두 대는 중심 가까이 왼쪽과 오른쪽으로 나눈다. Volt ID-X는 모터 회전수와 D를 표시한다. 내연기관이 있는 Apex One Hybrid와 Proto 919 Evolution은 엔진 회전수와 실제 기어 단수를 표시한다.

### 미러를 제외한 이유

1.81.0에 개발용 [미러 계측 코드](../dev/drive/mirror-probe.ts)를 덧붙여 320×90, 수직 24°, 거리 180m의 후방 텍스처를 매 프레임 그렸다. 두 번째 장면에서는 실내를 숨겼고 미러 테두리나 화면 합성 비용은 포함하지 않았다. Chrome 159의 WebGPU와 WebGL2에서 1440×900 심야, 경로당 60초씩 검사했다.

| 경로 | 운전석만 최대 콜 | 미러 추가 최대 콜 | 렌더러별 100콜 초과 프레임 |
| --- | ---: | ---: | ---: |
| 도심 첫 호출 | 77 | 142 | 3,601 / 3,601 |
| GP 8대 | 66 | 112 | 993 / 3,601 |
| 하루나산 배틀 | 63 | 95 | 0 / 3,601 |

미러 표본의 p95 16.7ms와 p99 16.8ms는 예산 안이지만 도심과 레이스에서 콜 예산을 넘었다. 제품에서는 동일한 렌더러로 앞이나 뒤의 한 장면만 그린다. 후방 시야를 확인할 때에는 뒤차가 있는 선두 출발과 산길 선행을 사용한다. 이 때문에 후방 보기와 미러 계측의 상대차 배치는 서로 다르다.

### 실내 검증 재현

```sh
node --import tsx dev/drive/fleet-interiors.ts
node --import tsx dev/drive/fleet-interiors.ts --bounds
node --import tsx dev/drive/cabin-views.ts --fleet
node --import tsx dev/drive/cabin-memory.ts
node --import tsx dev/drive/cabin-controls.ts
node --import tsx dev/drive/rear.ts
DRIVE_VIEWS_DIR=artifacts/drive/60b node --import tsx dev/drive/view-controls.ts --rear
DRIVE_VIEWS_DIR=artifacts/drive/60b/rear-time/perf node --import tsx dev/drive/budget.ts --detail --drive --rear --routes=city,race,mountain
DRIVE_VIEWS_DIR=artifacts/drive/60b/perf node --import tsx dev/drive/budget.ts --detail --drive --cockpit --no-meter --routes=city,practice,mix-south-8,duel-down
node --import tsx dev/drive/audit-interiors.ts
node --import tsx dev/drive/audit.ts docs/data/drive/60b/rear-time city race mountain
node --import tsx dev/drive/audit.ts docs/data/drive/60b city practice mix-south-8 duel-down
```

- GP 시드 71의 각 차량을 2,020틱까지 주행한 뒤 같은 위치에서 낮과 심야를 비교한다. 좁은 V4 모델은 첫 1440×900 측정에서 오른쪽 앞바퀴 덮개가 중앙을 2,286픽셀 가렸다. 덮개와 앞쪽을 연결하고 경사를 바로잡아 같은 입력으로 재검사했다.
- 실내 교체는 18대 순환과 차고용 8대 외형·실내 교체를 분리한다. 두 경로를 각각 다섯 번 반복해 직전 실내 형상 3개, 재질 2개와 텍스처 1개의 해제 이벤트, GPU 제출 뒤 살아 있는 자원 수와 버퍼·텍스처 바이트를 대조한다.
- 도심은 정차 표본을 첫 승차 지점 18m 앞에 한 번 배치한다. 승차 카드와 표식 가림을 확인하기 위한 장면이다. 혼합 레이스는 GP 선두의 Skycrest GT-32, 산길은 다운힐 선행의 Proto 919 Evolution으로 뒤차의 차체 상대 좌표와 실제 화면상 픽셀을 비교한다. 주행 방향이나 차량 위치를 조작하지 않는다.
- `artifacts/drive/60b`에 화면, 표식·계기 영역과 마스크를 기록한다. 마지막 세 명령은 [저장소에 남긴 수치](data/drive/60b)를 재검사한다. 전방은 하단 계기를 끄고 도심 첫 호출, 자유 연습, 남쪽 8대 혼합 레이스와 하루나산 다운힐 배틀을 심야에 측정한다. 후방은 하단 계기를 켜고 도심, GP 8대, 산길에서 측정한다. 미러 실험의 원본은 커밋 `10f9842`에서 `--rear`를 `--mirror`로 바꿔 실행한다. 각각 별도 폴더를 `DRIVE_VIEWS_DIR`에 지정한다.

### 측정 결과

- 처음 216장면의 최대치는 59콜이었다. 가속·제동·회전·접촉·복구 때의 420장면에서는 도심 심야 추적 시점이 87콜로 가장 높았다. 실내 18대와 차고 8대의 교체 260회에서 자원 수는 두 번째 순환 이후 각각 형상 60개와 57개, 텍스처 28개를 유지했다.
- 8대 GP의 240틱과 산길의 552틱에서 뒤차까지의 종방향 간격은 각각 13.16m와 12.05m였다. 후방 72장면에서 뒤차는 최소 4,221픽셀 보였고 자기 차의 마스크는 0픽셀이었다. 실시간 후방 6조건의 p95와 p99 최대치는 모두 16.8ms였다. 도심과 GP는 최대 72콜, 산길은 51콜이었다.
- 하단 계기를 끈 전방 8조건 28,808프레임에서 p95는 16.7~16.8ms, p99는 16.8ms였다. 최대 콜은 도심 77, 자유 연습 17, 남쪽 서킷 8대 82, 산길 63이었다. 1.81.0의 일반차 8대 GP와 이번 남쪽 혼합 레이스는 코스와 차종이 다르다.
