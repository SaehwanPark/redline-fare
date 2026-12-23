# 1.45.0 원메이크 레이스

[Phase 30 기준](competition.md#phase-30) · [조작 안내](circuit-driving.md#레이스) · [측정 자료](data/competition/races.json.gz) · [재집계](../scripts/competition-races.mjs)

게임 소스 `1ead288`, macOS 27.3 arm64, Apple M3 Max, Chrome 159.0.8154.113, Node.js 26.15.1로 확인했다.

| WebGPU · GP 출발 | WebGL2 · 같은 배치에서 한 랩 완주 |
| --- | --- |
| ![그리드의 네 차량과 3초 카운트다운](images/competition/race-grid.png) | ![패드 입력으로 3위에 들어온 플레이어와 각 차량의 기록](images/competition/race-finish.png) |

## 선을 넘는 시점

[레이스](../src/core/competition/race.ts)에서는 같은 차량 네 대가 출발한다. 360틱 동안 페달과 조향을 입력해도 차의 위치와 속도가 바뀌지 않는다. 처음 출발선을 통과하면 완료한 랩 수는 0이다. [순위표](../src/shared/circuit/race.ts)는 통과한 게이트와 누적 거리 순으로 정렬한다. 마지막 랩은 결승선 앞뒤의 거리로 틱 사이를 보간해 시간을 정한다. 출발 신호부터 결승까지 걸린 시간이 같으면 공동 순위다.

[독립 검사](../dev/competition/race-run.ts)는 매 틱 직전과 현재의 코스 좌표가 끝에서 처음으로 넘어가는 시점을 검출한다. [경기 판정](../src/core/competition/progress.ts)의 랩이나 누적 거리를 사용하지 않고 선을 지날 때마다 시각과 순위를 계산했다. 개발 시드 71의 39조건 중 네 차량에서 좌표가 정확히 0일 때 누적 덧셈 오차로 한 틱 늦게 기록되는 경우를 발견했다. 현재 좌표와 전체 회전 수로 거리를 계산하도록 바꾼 뒤 같은 39조건과 아래 검증 전용 조건을 확인했다.

| 코스 | 경기 수 | 1대당 랩 | 완주 대수 | 완료한 랩 | 접촉한 차량 쌍 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GP | 39 | 3 | 156 | 468 | 8 |
| 북쪽 | 39 | 1 | 156 | 156 | 0 |
| 남쪽 | 39 | 2 | 156 | 312 | 0 |

- 순정 일반차 8종과 고정 사양 Legends 5종, Sport, 시드 26001·26002·26003으로 117/117경기를 두 번씩 실행했다. 첫 주행 9,063,776틱의 페달·조향 입력을 재생해 차량별 위치·속도·접촉·게이트·순위 변화와 결과를 대조했다.
- 출발할 때 가장 가까운 두 차량의 외접원 간격은 7.322m였다. 첫 통과를 포함한 1,404건의 통과 시각과 순위표를 대조했다. 결승 시각 차이는 최대 1.46×10⁻¹¹틱이었다. 접촉은 모두 GP 첫 랩의 AI끼리였다. 출발 겹침·상호 정지·실격·비정상 수치·강제 이동·중복·누락·재생 차이는 0건이었다.
- [경계 검사](../tests/race.test.ts)는 1·2·3·5랩마다 출발선 왕복, 한 바퀴 뒤처진 차, 같은 틱에 도착한 차량과 공동 순위, 역주행, 지름길과 이탈 중 게이트 누락, 재시작·복구·기권을 다뤘다. 랩 수에 0·6·소수·NaN을 넣은 경우도 확인했다.

## 배터리 잔량

시드 71로 9/9경기를 각각 두 번 실행했다. 36대 모두 5랩을 완주했다. 아래 표는 랩이 끝날 때 네 차량 중 가장 낮은 잔량이다. 매 틱 최초 용량에서 누적 사용량과 손실을 빼고 회생량을 더한 값과 실제 잔량의 차이가 0.000001kWh 이내인지 확인했다. 출발선을 지날 때 별도 충전은 없다. 메뉴에는 확인한 상한 5랩과 전동·하이브리드의 보충 조건을 표시한다.

| 차량 · 코스 | 1랩 (kWh) | 2랩 | 3랩 | 4랩 | 5랩 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 전동 프로토타입 · GP | 160.7378 | 157.0051 | 153.2742 | 149.5489 | 145.8243 |
| 전동 프로토타입 · 북쪽 | 150.1214 | 135.5051 | 120.8955 | 106.2868 | 91.6814 |
| 전동 프로토타입 · 남쪽 | 158.6226 | 152.9358 | 147.2583 | 141.5795 | 135.8999 |
| V6 하이브리드 · GP | 7.4404 | 6.8404 | 6.2398 | 5.6388 | 5.0385 |
| V6 하이브리드 · 북쪽 | 5.1709 | 2.0905 | 1.2612 | 1.2554 | 1.2555 |
| V6 하이브리드 · 남쪽 | 6.8600 | 5.7334 | 4.6074 | 3.4808 | 2.3488 |
| V4 프로토타입 · GP | 5.9747 | 5.9747 | 5.9747 | 5.9747 | 5.9746 |
| V4 프로토타입 · 북쪽 | 5.9940 | 5.9940 | 5.9941 | 5.9940 | 5.9940 |
| V4 프로토타입 · 남쪽 | 5.9634 | 5.9634 | 5.9634 | 5.9633 | 5.9634 |

## Chrome과 실행 예산

[화면 검사](../dev/competition/race-ui.ts)는 800×500, 한국어·영어, 낮·심야, 두 렌더러와 세 입력 장치를 조합한 12/12조건이다. 패드로 GP, 키보드로 북쪽, 마우스로 남쪽에서 선택과 출발, 일시정지 중 카운트다운 유지, 재개, 재시작, 기권과 재출전을 확인했다. 키보드·패드로 복구하면 실격됐다. 마우스에서는 저장 공간 부족 경고 후에도 끝까지 조작할 수 있었다. 개인 기록·도심 저장 변경과 고스트 요청, 잘림·포커스 유실·중복 입력·콘솔 오류는 0건이었다.

[패드 완주](../dev/competition/race-browser.ts)는 시드 71의 GP 순정 ff_compact와 Sport로 6틱마다 가상 패드 입력을 바꿨다. 결승을 지난 후에도 다른 차가 들어올 때까지 주행을 이어 갔다. WebGPU와 WebGL2 모두 3위, 네 기록은 3:46.885, 3:48.570, 3:50.258, 3:51.832였다. 헤드리스 결과와 일치했다. 배틀의 공통 게이트 판정도 다시 대조했다. 같은 72조건에서 [1.44.0](competition-battle.md)과 입력이 같았다. 15,876회 통과 중 509회는 정확히 선에 닿은 틱에 기록해 한 틱 앞당겨졌고 나머지 15,367회는 일치했다. 순위 전환, 판정과 종료 틱은 같았다. 100회 교대와 추월·격차 12건의 결과도 유지됐다. 배틀 메뉴 12조건과 기존 솔로 조작을 다시 검사했다.

[계측 빌드](../dev/competition/budget.ts)에서 북쪽 주간, 1440×900, 순정 rr_classic 4대, Sport, 시드 71로 실시간 주행했다. 배포용 제어기가 플레이어 입력도 제공했다. 카운트다운을 제외하고 출발부터 측정했다. 입력 수와 네 차량 각각의 물리 틱 수가 일치했다.

| Chrome | 초 | 프레임 | p95 (ms) | p99 (ms) | 최대 콜 | 첫 전송 (B) | 각 차량 틱 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 180.0093 | 10,801 | 16.7 | 16.8 | 89 | 2,857,918 | 21,605 |
| WebGL2 | 180.0096 | 10,801 | 16.7 | 16.8 | 89 | 2,858,218 | 21,606 |

배포 파일 12.53MiB, ZIP 73개 파일 6,914,374B, SHA-256 `d29485179823c13db0e1739a19a01d66b7f902fe10cf179562f212d052a0bdee`다. 경계 위반과 개발 모듈 혼입은 0건이다. 포맷, 린트, 타입, 계약 검사 371건과 배포 검사를 통과했다. 필수 실패와 미실행은 0건이다. 사람 주행 감각은 평가하지 않았다.

## 재현

이 단계의 병합본과 빈 출력 폴더를 사용한다. 보관한 측정 자료만 검사할 때는 마지막 명령의 경로를 생략한다.

```bash
set -euo pipefail
unset REDLINE_URL REDLINE_BUILD_DIR REDLINE_CANDIDATE REDLINE_LEGEND
export REDLINE_VIEWS_DIR=artifacts/competition/30/final
npm ci
npm run verify
npm run package:release
REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/races" python3 dev/competition/matrix.py --race
REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/energy" python3 dev/competition/matrix.py --five
node --import tsx dev/competition/race-ui.ts
node --import tsx dev/competition/race-browser.ts
(
  export REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/adjacent"
  REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/battles" python3 dev/competition/matrix.py --battle
  node --import tsx dev/competition/battle-ui.ts
  node --import tsx dev/competition/battle-moves.ts
  node --import tsx dev/competition/battles.ts gp 1 0 71 --swaps
  npm run test:browser:circuit-controls
)
node --import tsx dev/competition/budget.ts --race=4
node scripts/competition-races.mjs "$REDLINE_VIEWS_DIR"
```
