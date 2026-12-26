# 주행 시점과 운전석

주행 중 `V`나 패드 `LB`를 누르면 추적 → 보닛 → 운전석 → 추적 순으로 바뀐다. 서킷에서는 오른쪽 위 카메라 버튼을 눌러도 된다. 도심과 운전 연습, 서킷과 산길에 같은 설정을 쓴다. 대회에서 다른 차량의 결승을 지켜보는 동안은 그 차를 뒤따른다.

- **설정 → 카메라**에서 시점과 수직 시야각을 고른다. 범위는 54~78°, 기본값은 64°다. **카메라 초기화**로 추적 시점과 64°를 복원한다.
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
REDLINE_VIEWS_DIR=artifacts/drive/60a node --import tsx dev/drive/earn.ts --case --quick --cockpit
REDLINE_VIEWS_DIR=artifacts/drive/60a node --import tsx dev/drive/earn.ts --case --quick --cockpit --gl
REDLINE_VIEWS_DIR=artifacts/drive/60a/perf node --import tsx dev/drive/budget.ts --detail --drive --cockpit --routes=city,practice,race,mountain
node --import tsx dev/drive/audit-cabin.ts
node --import tsx dev/drive/audit.ts docs/data/drive/60a city practice race mountain
```

- 첫 명령은 배포용 코드에서 예전 GP 선택과 221.774초 개인 기록을 설치한다. 가속을 유지하면서 키·버튼·패드로 30회 전환하고 재접속, 시야각 양 끝과 초기화, 저장 거부를 확인한다.
- 두 번째 명령은 계측용 빌드에서 도심 시드 71의 일반차와 GP 시드 71·하루나산 다운힐 시드 41001의 두 차를 120Hz로 진행한다. 주행·급제동·급회전·충격·복구의 위치와 틱을 대조한다. 시드 41001은 자세 확인에만 쓴다. 차량 성능은 변경하지 않는다.
- `artifacts/drive/60a/views`에 정지 화면·차량 마스크·숫자와 안내의 영역을 기록한다. 전방 중앙은 계기를 제외한 화면의 가로 40~60%, 세로 34~55%다. 실내가 이 구역을 가리는 픽셀과 하단 숫자를 덮는 차량 픽셀을 센다. `tests/cabin-clearance.test.ts`는 최대 시야각에서 고개를 돌릴 때 근접면이 차지하는 영역과 실내 삼각형을 대조한다.
- 실시간 계측은 1440×900 심야에 도심 첫 호출 대기와 자유 연습 정지, GP 8대와 산길 배틀 주행을 각각 60초씩 기록한다. 마지막 두 명령은 [보관한 표본](data/drive/60a)을 다시 집계한다. 새 측정은 각각 `artifacts/drive/60a`와 하위 `perf`를 경로 인수로 사용한다.
