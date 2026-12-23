# 1.44.0 선행·후행 배틀

[Phase 29 기준](competition.md#phase-29) · [조작 안내](circuit-driving.md#배틀) · [측정 원본](data/competition/battles.json.gz) · [재집계](../scripts/competition-battles.mjs)

게임 소스 `1e13b03`, macOS 27.3 arm64, Apple M3 Max, Chrome 159.0.8154.113, Node.js 26.15.1에서 확인했다.

| WebGL2 · 북쪽 전체 | WebGPU · GP 첫 섹터 |
| --- | --- |
| ![첫 역할과 Breakaway를 고른 화면](images/competition/battle-menu.png) | ![후행 차량의 출발선까지 거리와 역할 안내](images/competition/battle-roll.png) |

## 거리와 출발 시점

[배틀 진행](../src/core/competition/battle.ts)은 선행과 후행을 같은 위치에서 초속 12m로 투입한다. 선행이 120틱을 주행한 뒤 후행을 격자에 넣는다. 출발선 전 약 40m부터 같은 제어기로 자동 진입한다. 두 차에 같은 사양을 적용하며 후행의 시작선 통과부터 플레이어가 직접 조작한다. [구간 진행](../src/core/competition/progress.ts)은 현 위치 주변의 노면에 투영한 거리와 높이, 바퀴 접지로 순서대로 통과한 게이트만 인정한다. [판정](../src/shared/circuit/battle.ts)은 진행 거리 차이에서 두 차량의 앞뒤 반길이를 빼서 확인한다.

- [검증 전용 주행](../dev/competition/battles.ts)은 세 코스에서 섹터 3개와 전체 코스, 플레이어 양 역할, 시드 26001·26002·26003을 조합한 72/72건이다. GP는 순정 ff_compact, 북쪽은 고정 사양 idr, 남쪽은 순정 rr_classic이며 모두 Sport다. 첫 주행 1,768,109틱의 아날로그 페달과 조향을 재생해 두 번째 주행의 게이트·순위·위치·속도·접촉·결승 틱과 결과를 대조했다.
- 처음에는 대기 차량의 물리 상태를 미리 만든 탓에 개발 시드 71의 남쪽 두 번째 섹터에서 게이트 판정이 한 틱 늦었다. 출발 시점에 차량을 넣도록 수정했다. 검증 72건 모두 실제 시작선에서 속도 차 0, 통과 간격 120틱이었다. 양쪽에 같은 속도 계획을 쓴 정상 주행은 72건 모두 교대로 끝났다. 접촉·동시 정지·비정상 수치·강제 이동·누락은 0건이다.
- 별도의 GP 두 번째 섹터에서 시드 71의 전동 프로토타입으로 100회 교대했다. 두 번의 실행에서 각각 주행 801,950틱과 교대 대기 15,000틱을 확인했다. 초기 에너지는 165kWh, 선행의 120틱 후 잔량은 164.99668kWh로 역할에 따라 매회 같았다. 자동 승패나 접촉 없이 101라운드로 이어지고 기권으로 종료했다.

## 추월과 격차

[12개 추가 주행](../dev/competition/battle-moves.ts)도 시드 71, 순정 ff_compact와 Sport로 두 번씩 실행했다. 아래 숫자는 후행 차량이 격자에 들어온 때부터 판정까지의 120Hz 틱이다.

| 코스 S1 | 후행 AI 승리 | 후행 시험 운전자 승리 | Classic 교대 | Breakaway 선행 승리 |
| --- | ---: | ---: | ---: | ---: |
| GP | 1,393 | 3,244 | 9,528 | 9,888 |
| 북쪽 | 1,437 | 2,943 | 33,372 | 33,732 |
| 남쪽 | 1,392 | 3,419 | 12,101 | 12,461 |

선행 시험 운전자는 초속 12m를 목표로 조작했다. 초기에는 AI가 속도를 맞춘 뒤 계속 따라갔다. 배틀의 후행이 낮은 속도로 1초 이상 추종하면 전방의 도로 폭과 굽은 정도를 확인하고 추월을 시도하도록 바꿨다. 후행 시험 운전자는 코너 목표 속도와 제동 계획에 1.13을 적용했다. 두 경우 모두 출력이나 접지력을 바꾸지 않았다. 여섯 번의 추월은 접촉 없이 차체 전체가 앞선 120번째 틱에 승리했다. 뒤의 두 열은 후행 시험 운전자가 초속 12m를 목표로 같은 조작을 한 결과다. 선행의 결승 시점이 같고 종료 판정이 정확히 360틱 차이 났다.

[판정 검사](../tests/battle.test.ts)는 119·120·121틱과 재역전, 접촉과 이탈 뒤 재시도, 랩 경계와 높이가 다른 길로의 진행 점프, 결승과 유효 추월의 동시 판정, 격차 359.999·360·360.001틱, 정지한 추격차, 양쪽 실격과 복구·기권을 확인했다.

[입체교차](../tests/circuit-decks.test.ts)에서는 같은 수평 좌표를 지나는 7m 높이 차의 두 노면에 차량을 한 대씩 투입했다. 수평 중심 간격은 10cm 미만까지 좁혀졌지만 진행 거리 차이는 450m를 넘었다. 150틱 동안 충격과 추월 후보는 없었다.

## Chrome과 실행 예산

[배틀 화면](../dev/competition/battle-ui.ts)은 800×500, 두 렌더러, 한국어·영어, 키보드·마우스·표준 패드 12/12조건이다. 주간 순정 차량으로 S1·S2·S3의 후행을, 심야 Legends로 전체 코스 선행을 골랐다. 선택, 자동 진입, 조작 인계, 일시정지, 재개, 기권, 재대결과 복귀를 확인했다. 키보드·패드는 두 번째 출발에서 복구 실격, 마우스는 설정 저장 거부 상태에서 기권을 확인했다. 고스트 요청·개인 기록 및 도심 저장 변경·포커스 유실·잘림·중복 입력·콘솔 오류 0건이다. 솔로의 12개 차량 전환과 기존 조작, GP의 무효·유효 랩과 개인 고스트 복원도 다시 검사했다.

[실시간 계측](../dev/competition/budget.ts)은 1440×900, 북쪽 전체, 낮, rr_classic, Sport, 시드 71, Classic의 후행이다. 임시 계측 빌드에서 출발부터 배포용 제어기를 양쪽에 적용했다. 각 차량의 시작 전 틱을 빼고 프레임별로 입력 횟수와 대조했다. 측정 시작 전 선행의 120틱은 출발 간격에 해당한다.

| Chrome | 초 | 프레임 | p95 (ms) | p99 (ms) | 최대 콜 | 첫 전송 (B) | 입력과 양쪽 틱 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 180.0094 | 10,801 | 16.7 | 16.8 | 81 | 2,855,340 | 21,604 |
| WebGL2 | 180.0095 | 10,801 | 16.7 | 16.8 | 81 | 2,855,640 | 21,604 |

배포 파일 12.52MiB, ZIP 73개 파일 6,911,801B, SHA-256 `b0fd6a1b8b953cad6258d5efd58a6feb8589765ba43221da498ff52cf358dd88`이다. 개발 모듈 혼입과 경계 위반은 0건이다.

포맷, 린트, 타입, 계약 검사 354건과 배포 경계 검사를 통과했다. 필수 실패와 미실행은 0건이다. 사람 주행은 평가하지 않았다.

## 재현

이 단계의 병합본에서 빈 경로를 사용한다. 마지막 명령에 폴더를 지정하면 검사에 통과한 자료로 저장소의 원본을 교체한다. 인자를 생략하면 보관한 원본을 검사한다.

```bash
set -euo pipefail
unset REDLINE_URL REDLINE_BUILD_DIR REDLINE_CANDIDATE REDLINE_LEGEND
export REDLINE_VIEWS_DIR=artifacts/competition/29/final
npm ci
npm run verify
npm run package:release
REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/battles" python3 dev/competition/matrix.py --battle
node --import tsx dev/competition/battles.ts gp 1 0 71 --swaps
node --import tsx dev/competition/battle-moves.ts
node --import tsx dev/competition/battle-ui.ts
REDLINE_VIEWS_DIR=artifacts/competition/29/solo node --import tsx dev/competition/filter.ts
npm run test:browser:circuit-controls
npm run test:browser:circuit -- --track=gp
node --import tsx dev/competition/budget.ts --battle
node scripts/competition-battles.mjs "$REDLINE_VIEWS_DIR"
```
