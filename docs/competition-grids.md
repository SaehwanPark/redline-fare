# 1.46.0 참가 차량과 난이도

[Phase 31 기준](competition.md#phase-31) · [이용법](circuit-driving.md#레이스) · [경기 결과](data/competition/grids.json.gz) · [단독 주행](data/competition/classes.json.gz) · [재집계](../scripts/competition-grids.mjs)

게임 소스 `7acdc4a`, macOS 27.3 arm64, Apple M3 Max, Chrome 159.0.8154.113, Node.js 26.15.1에서 확인했다.

| WebGPU · 자유 편성 | WebGL2 · 혼합 8대의 GP 한 랩 결과 |
| --- | --- |
| ![상대 차량별 드롭다운과 난이도 및 출발 옵션](images/competition/grid-menu.png) | ![8대의 순위와 완주 시각](images/competition/grid-finish.png) |

`node scripts/competition-grids.mjs`는 `7acdc4a`의 [당시 기준표](data/competition/1.46.0-classes.json)를 468랩과 대조하고 당시 경기의 편성을 확인한다. [1.78.0의 18대](drive-results.md#mixed)는 새로 측정한 648랩과 현행 기준표를 별도로 대조한다.

## 난이도와 편성

[운전자 설정](../src/shared/circuit/difficulty.ts)은 [페달·조향과 추월 선택](../src/core/competition/driver.ts)에만 적용한다. Pro는 이전 원메이크의 계획을 유지했다. 공격 조건은 앞차보다 얼마나 빠르게 접근할 때 빈 차로를 확인할지 정한다. 직선 길이와 도로 폭, 앞차와의 거리도 충족해야 한다. 급한 코너일수록 목표 속도가 낮아진다.

| 설정 | 코너 목표 횡가속도 (m/s²) | 제동 계획 (m/s²) | 최대 가속 페달 | 주행선 변동 폭 (m) | 추월 시도 속도 차 (m/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Rookie | 3.40 | 3.45 | 66% | 0.240 | 3.25 |
| Club | 4.20 | 4.00 | 83% | 0.150 | 2.60 |
| Pro | 5.10 | 4.50 | 100% | 0.080 | 2.00 |
| Expert | 5.95 | 5.12 | 100% | 0.035 | 1.60 |

[단독 주행](../dev/competition/solo.ts)은 선에서 약 125m 앞에서 가속한 뒤 첫 번째와 두 번째 통과 사이를 계측한다. 다른 차량은 없다. `f7e604d`에서 순정 일반차와 고정 사양 Legends, Sport, 시드 71·607·9001을 사용했다. 13종 × 3코스 × 4난이도 × 3시드 468랩의 120Hz 아날로그 입력을 기록하고 다시 재생했다. 이 중 세 시드의 중앙값으로 [동급전 기준표](../src/data/generated/circuit-classes.json)를 만들었다. 모든 156개 조합에서 플레이어의 중앙값 ±5% 이내에 다른 차가 1~9종 있었다. [명단](../src/data/circuit-grid.ts)은 차이가 작은 순서로 차종을 정하고 부족하면 같은 사양을 반복한다. 동급전에서만 플레이어의 일반차도 기준표와 같은 순정 Sport를 사용한다. 솔로 설정은 유지한다.

검증 전용 시드 26001·26002·26003에서는 아래 두 차량으로 72/72랩을 독립 계측하고 입력을 재생했다. 아래는 각 세 랩의 중앙값이다. 여섯 조합 모두 난이도가 높을수록 시간이 짧았다.

| 차종 · 코스 | Rookie (초) | Club | Pro | Expert |
| --- | ---: | ---: | ---: | ---: |
| 시빅 해치 · GP | 265.547 | 240.417 | 221.676 | 214.406 |
| 시빅 해치 · 북쪽 | 997.150 | 892.008 | 818.358 | 787.477 |
| 시빅 해치 · 남쪽 | 356.283 | 318.825 | 293.771 | 286.457 |
| 전동 프로토타입 · GP | 229.435 | 208.425 | 191.674 | 179.653 |
| 전동 프로토타입 · 북쪽 | 855.765 | 776.689 | 713.239 | 667.520 |
| 전동 프로토타입 · 남쪽 | 292.131 | 265.397 | 244.268 | 229.219 |

## 혼잡한 구간에서의 추월

개발 시드 71·72·73으로 6대, 세 코스와 네 난이도에서 같은 편성과 출발 조건을 비교했다. 처음에는 상대의 앞머리를 지나면 중앙으로 돌아가면서 아직 옆에 있는 차와 접촉했다. 나란히 주행할 때는 같은 차로의 두 번째 차량을 놓치는 경우도 있었다. 옆 간격을 유지하고 진입하려는 차로에 있는 다른 차까지 고려해 제동을 결정하도록 바꿨다.

| 게임 소스 | 경기 | 접촉한 차량 쌍 | 순위표가 바뀐 횟수 |
| --- | ---: | ---: | ---: |
| [변경 전 `37c42f3`](data/competition/passing-before.json.gz) | 36 | 63 | 97 |
| [변경 후 `b66bee1`](data/competition/passing-after.json.gz) | 36 | 1 | 104 |

[비교 검사](../scripts/competition-passing.mjs)는 처음 순위가 정해진 틱을 제외하고 순위표가 바뀔 때마다 한 번으로 집계한다. 접촉 양쪽의 보고를 차량 쌍별로 합쳤다. 자동 주행하면서 제어기가 입력을 바꾸므로 변경 전후에 같은 페달이나 조향을 강제하지 않았다. 아래의 검증 전용 시드는 이 조정에 쓰지 않았다.

## 경기와 순위

[검증 전용 주행](../dev/competition/grids.ts)은 세 코스, 네 참가 규모, 네 난이도, 세 시드를 조합했다. 144/144경기를 두 번씩 주행했다. 72경기는 정지 출발, 72경기는 롤링 출발이다. 원메이크·동급전·자유 편성은 48경기씩이고 선두·중간·후미·추첨은 36경기씩이다. 추첨 결과는 P1 18회 · P2 9회 · P3 0회 · P4 3회 · P5 0회 · P6 3회 · P7 3회 · P8 0회였다. 출발 배치에서는 외접원 간격, 롤링 진입에서는 조작 인계 직전까지 360틱의 접촉 여부와 속도, 인계 후에는 선 통과와 게이트 순서를 확인했다.

| 참가 대수 | 경기 | 완주 차량 | 완주 랩 | 접촉 쌍 | 가장 긴 근접 동시 정지 (틱) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 36 | 72 | 144 | 0 | 0 |
| 4 | 36 | 144 | 288 | 0 | 0 |
| 6 | 36 | 216 | 432 | 0 | 0 |
| 8 | 36 | 288 | 576 | 1 | 0 |

첫 주행 12,083,944틱의 페달·조향을 재생했다. 출발할 때 가장 가까운 외접원 간격은 7.035m였다. 롤링 출발 360대는 인계 시점에 초속 11.919~12.043m였다. 두 차가 12m 이내에서 동시에 초속 0.5m 미만으로 멈춘 시간은 최대 0틱이다. 10초 이상 교착·비정상 수치·강제 이동·자동 재시작·실격·판정 오류·누락·재생 차이는 0건이었다. 좌표만으로 구한 결승 시각과 결과표의 최대 차이는 1.46e-11틱이었다.

720대의 1,440랩에서 유일한 접촉은 GP 동급전 8대, Pro, 시드 26003, 롤링 중간 출발이었다. 출발 신호 뒤 2,687틱에 플레이어와 AI 4가 접촉했다. 두 차량은 각각 5위와 4위로 완주했다.

[5랩 상한](../dev/competition/limits.ts)은 세 코스에서 13차종별 두 대가 Expert로 완주하는지 검사했다. 39/39경기에서 78대가 390랩을 마쳤다. 접촉은 2쌍, 교착과 판정 오류는 0건이었다. 1~5랩은 출발 가능하고 0·소수·6·NaN은 거부했다. 배터리를 보충하지 않고 최초 용량, 사용량, 회생량과 손실의 합계를 대조했다. [편성 계약](../tests/grid.test.ts)은 같은 차의 난이도 변경 전후 물리 사양, ±5% 경계, 중복 편성, 추첨 재현과 재시작을 포함한다.

[추돌 시험](../dev/competition/mixed.ts)은 정상 경기와 별도로 시드 71, 세 코스와 일반차 물리 3의 8종, Legends 물리 4의 5종, 앞뒤 교대 240조건이다. 모든 쌍에서 첫 접촉 틱과 충격량, 상대 식별자와 복구 여부를 검사했다.

## Chrome과 참가 대수

[조작 검사](../dev/competition/grid-ui.ts)는 한국어·영어, 800×500, 두 렌더러와 키보드·마우스·표준 패드를 조합했다. 기존 [원메이크의 세 장치](../dev/competition/race-ui.ts)와 [GP 한 랩 패드 주행](../dev/competition/race-browser.ts)도 별도로 확인했다.

[상대 차량](../src/renderer/circuit-opponent.ts)의 제동등은 차체의 발광 영역으로 그린다. 바퀴는 90m를 넘으면 단순한 형상으로 바꾸고 78m 안에서 원래 형상으로 돌아온다. [바닥 그림자](../src/renderer/opponent-shadows.ts)는 각 차 아래의 노면 삼각형을 따라 한 번에 그린다. 85~125m에서 흐려진다. 500m 밖에서는 차가 보이지 않아도 물리와 판정은 그대로 작동한다. [공간 음향](../src/audio/nearby-traffic.ts)은 66m 안에서 가까운 세 대까지 따로 처리하고 나머지는 165m 안에서 배경음에 반영한다.

[실시간 측정](../dev/competition/budget.ts)은 북쪽, 1440×900, rr_classic, 순정 Sport, Pro, 시드 71로 3초 카운트다운 직후부터 측정했다. 음향과 동적 해상도를 켰다. 입력과 매 차량의 실제 틱 수는 모두 일치했다.

| 참가 대수 · 소스 | 시간대 | Chrome | 초 | 프레임 | p95 (ms) | p99 (ms) | 최대 콜 | 최저 배율 | 초기 전송 (B) | 각 차량 틱 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [2대](data/competition/grid-2.json.gz) · `fc546d8` | 낮 | WebGPU | 180.0095 | 10,801 | 16.7 | 16.8 | 80 | 100% | 2,862,270 | 21,606 |
| [2대](data/competition/grid-2.json.gz) · `fc546d8` | 낮 | WebGL2 | 180.0094 | 10,801 | 16.7 | 16.8 | 80 | 100% | 2,862,270 | 21,605 |
| [2대](data/competition/grid-2.json.gz) · `fc546d8` | 심야 | WebGPU | 180.0094 | 10,801 | 16.7 | 16.8 | 80 | 100% | 2,862,270 | 21,606 |
| [2대](data/competition/grid-2.json.gz) · `fc546d8` | 심야 | WebGL2 | 180.0094 | 10,801 | 16.7 | 16.8 | 80 | 100% | 2,862,570 | 21,606 |
| [4대](data/competition/grid-4.json.gz) · `fc546d8` | 낮 | WebGPU | 180.0095 | 10,801 | 16.7 | 16.8 | 84 | 100% | 2,862,270 | 21,606 |
| [4대](data/competition/grid-4.json.gz) · `fc546d8` | 낮 | WebGL2 | 180.0094 | 10,801 | 16.7 | 16.8 | 84 | 100% | 2,862,570 | 21,605 |
| [4대](data/competition/grid-4.json.gz) · `fc546d8` | 심야 | WebGPU | 180.0095 | 10,801 | 16.7 | 16.8 | 84 | 100% | 2,862,270 | 21,606 |
| [4대](data/competition/grid-4.json.gz) · `fc546d8` | 심야 | WebGL2 | 180.0095 | 10,801 | 16.7 | 16.8 | 84 | 100% | 2,862,570 | 21,606 |
| [6대](data/competition/grid-6.json.gz) · `b66bee1` | 낮 | WebGPU | 180.0095 | 10,801 | 16.8 | 16.8 | 88 | 100% | 2,862,575 | 21,606 |
| [6대](data/competition/grid-6.json.gz) · `b66bee1` | 낮 | WebGL2 | 180.0094 | 10,801 | 16.7 | 16.8 | 88 | 100% | 2,862,575 | 21,606 |
| [6대](data/competition/grid-6.json.gz) · `b66bee1` | 심야 | WebGPU | 180.0094 | 10,801 | 16.7 | 16.8 | 88 | 100% | 2,862,575 | 21,606 |
| [6대](data/competition/grid-6.json.gz) · `b66bee1` | 심야 | WebGL2 | 180.0094 | 10,801 | 16.7 | 16.8 | 88 | 100% | 4,739,637 | 21,606 |
| [8대](data/competition/grid-8.json.gz) · `7acdc4a` | 낮 | WebGPU | 180.0094 | 10,801 | 16.7 | 16.8 | 92 | 100% | 2,862,608 | 21,606 |
| [8대](data/competition/grid-8.json.gz) · `7acdc4a` | 낮 | WebGL2 | 180.0094 | 10,801 | 16.7 | 16.8 | 92 | 100% | 4,739,670 | 21,605 |
| [8대](data/competition/grid-8.json.gz) · `7acdc4a` | 심야 | WebGPU | 180.0094 | 10,801 | 16.8 | 16.8 | 92 | 100% | 2,862,608 | 21,606 |
| [8대](data/competition/grid-8.json.gz) · `7acdc4a` | 심야 | WebGL2 | 180.0094 | 10,801 | 16.7 | 16.8 | 92 | 100% | 2,862,608 | 21,605 |

[같은 게임 소스의 패드 입력](../dev/competition/race-browser.ts)은 시드 71, GP 한 랩, 6틱 단위로 재생했다. 두 렌더러에서 원메이크 4대 정지 출발은 4위, 혼합 8대 롤링 출발은 6위였다. 각각 모든 참가자의 결승 기록이 헤드리스 결과와 일치했다. 8대 완주 시각은 순위 순으로 3:19.331, 3:32.502, 3:36.629, 3:37.210, 3:37.391, 3:49.034, 3:49.818, 3:54.499이다.

## 수정과 재검사

- 롤링 출발을 패드 입력으로 재현할 때 첫 코너에서 실격됐다. 기록을 만드는 쪽이 자동 진입 차량에 디지털 조향 보정을 섞고 있었다. 두 입력의 상태를 분리하고 같은 한 랩을 다시 확인했다.
- `c3d808d`의 검증 144경기에서 8건의 재생이 달랐다. GP 4대 Pro 26003은 플레이어가 결승을 통과한 70,971틱까지 같은 궤적이었다. 남쪽 8대 Expert 26001은 뒤차의 결승 시각도 최대 0.115틱 달랐다. 기록용 운전자가 완주 후에도 게임의 자동 주행 제어기를 함께 쓰고 있어 독립시켰다. 경기 전체를 다시 실행했다. 난이도와 물리는 바꾸지 않았다.
- 동급전 HUD가 솔로 주행 모드를 표시하던 문제를 고쳤다. 솔로를 Comfort로 설정한 뒤 실제 Sport 표시와 메뉴 복귀 후 보존 여부를 검사했다. 새 그리드와 기존 레이스, 배틀의 선택·재시작·종료를 각각 12/12조건으로 확인했다. 저장을 거부한 조건에서도 경고와 같은 탭의 설정을 유지했다. 대회에서 개인 기록을 쓰거나 고스트를 요청하지 않았다.
- [기존 레이스](competition-race.md) 117/117조건에서 468대가 완주했다. 접촉 0쌍, 판정 오류 0건이었다. [배틀](competition-battle.md) 72/72조건은 모두 120틱 간격을 지키고 역할을 교대했다. 기존 솔로 조작과 출처·고지·지도 내려받기도 두 렌더러에서 확인했다.
- 새 상대 그림자의 제작자 등록 누락을 보완했다. `npm run verify`에서 계약 검사 378/378건과 포맷·린트·타입·번들 경계 검사를 통과했다. ZIP 6,919,116바이트, SHA-256 `8ee7303fe4dff570a1fb6c10f9b6d5a8ac252fa583416189869d120410f1d6c2`의 73개 파일은 빌드와 바이트가 같았다. 메뉴와 완주 검사는 ZIP 해제본을, 실시간 측정은 물리 틱과 음향 위치를 읽는 임시 계측 빌드를 썼다.
- 최종 필수 실패·미실행·미해결 결함 0건이다. 주행 감각과 재미에 대한 사람 평가는 별도다.

## 재현

```bash
set -euo pipefail
unset REDLINE_URL REDLINE_BUILD_DIR REDLINE_CANDIDATE REDLINE_LEGEND
npm ci
npm run verify
npm run package:release
base=artifacts/competition/31
REDLINE_VIEWS_DIR="$base/calibration" python3 dev/competition/matrix.py --solo
REDLINE_VIEWS_DIR="$base/calibration" node --import tsx dev/competition/classes.ts
unzip -q artifacts/redline-fare-1.46.0.zip -d "$base/unpacked"
export REDLINE_BUILD_DIR="$PWD/$base/unpacked"
export REDLINE_VIEWS_DIR="$base/final"
REDLINE_VIEWS_DIR="$base/final/grids" python3 dev/competition/matrix.py --grid --size=2,4,6,8
REDLINE_VIEWS_DIR="$base/final/levels" python3 dev/competition/matrix.py --solo --validation
REDLINE_VIEWS_DIR="$base/final/limits" python3 dev/competition/matrix.py --limits
node --import tsx dev/competition/mixed.ts
node --import tsx dev/competition/grid-ui.ts
node --import tsx dev/competition/race-ui.ts
node --import tsx dev/competition/race-browser.ts
node --import tsx dev/competition/race-browser.ts --mixed
REDLINE_VIEWS_DIR="$base/final/adjacent/races" python3 dev/competition/matrix.py --race
REDLINE_VIEWS_DIR="$base/final/adjacent/battles" python3 dev/competition/matrix.py --battle
REDLINE_VIEWS_DIR="$base/final/adjacent" node --import tsx dev/competition/battle-ui.ts
npm run test:browser:circuit-controls
npm run test:browser:credits
node scripts/competition-grids.mjs "$REDLINE_VIEWS_DIR"
unset REDLINE_BUILD_DIR
for n in 2 4 6 8; do
  case "$n" in
    2) name=two ;;
    4) name=four ;;
    6) name=six ;;
    8) name=eight ;;
  esac
  export REDLINE_VIEWS_DIR="$base/stages/$name"
  node --import tsx dev/competition/budget.ts --race="$n"
  REDLINE_VIEWS_DIR="$base/stages/$name/night" node --import tsx dev/competition/budget.ts --race="$n" --night
done
node scripts/competition-grid-timing.mjs "$base/stages"
```

두 재집계 명령에서 폴더를 생략하면 저장소에 보관한 자료를 검사한다. 같은 단계별 빌드로 계측하려면 위 표의 각 커밋을 사용한다. 최종 코드로 다시 측정할 때는 병합본에서 네 규모를 순서대로 실행한다.

변경 전후의 개발 주행 36쌍은 프로젝트 루트에서 다음과 같이 대조한다. 두 소스에 같은 의존성을 사용한다.

```bash
set -euo pipefail
project=$(pwd)
for step in before after; do
  case "$step" in
    before) ref=37c42f3 ;;
    after) ref=b66bee1 ;;
  esac
  work="$project/artifacts/competition/31/sources/$ref"
  mkdir -p "$work"
  git archive "$ref" src dev public/circuits package.json tsconfig.json tsconfig.dev.json | tar -xf - -C "$work"
  git rev-parse "$ref" >"$work/7acdc4a_REVISION"
  (
    cd "$work"
    REDLINE_VIEWS_DIR="$project/artifacts/competition/31/passing/$step" python3 dev/competition/matrix.py --grid --trial --size=6
  )
done
node scripts/competition-passing.mjs artifacts/competition/31/passing
```

## 혼합 8대의 연속 5랩

개발 시드 71로 8대가 롤링 출발하는 자유 편성을 더 확인했다. 플레이어는 후미의 전동 프로토타입이다. AI는 출발 위치 순서대로 Civic Hatch, 911 Heritage, Parkway GT, GT2, V6 Hybrid, Fairmount Turbo, V4 Sprint다. 운전자는 모두 Expert를 썼다. 이 세 경기는 144경기와 별도로 집계했다. 출발 배터리로 끝까지 달리고 입력을 재생해 모든 차의 순위·통과 시각·에너지·접촉과 이동 경로를 대조했다.

| 코스 | 실제 차량 랩 | 접촉 쌍 | 최장 근접 동시 정지 (틱) | 결승 잔량 (kWh) · 전동 / V6 / V4 |
| --- | ---: | ---: | ---: | --- |
| GP | 40 | 0 | 0 | 144.859 / 4.405 / 5.978 |
| 남쪽 | 40 | 0 | 0 | 139.440 / 2.135 / 6.000 |
| 북쪽 | 40 | 0 | 0 | 87.568 / 1.186 / 5.994 |

아래 명령은 `grids.json.gz`의 `extra-`로 시작하는 세 결과와 직접 대조한다.

```bash
node --import tsx --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readTrack } from './dev/legends/run.ts';
import { runRace } from './dev/competition/race-run.ts';
import { raceChoice } from './src/shared/circuit/grid.ts';
import { raceGrid } from './src/core/competition/grid.ts';
import { parseSetup } from './src/shared/circuit/setup.ts';
import { raceLog } from './scripts/competition-results.mjs';
const db = JSON.parse(gunzipSync(readFileSync('docs/data/competition/grids.json.gz')));
for (const id of ['gp','south','north']) {
  const track = readTrack(id);
  const setup = parseSetup({ id, group: 'legends', legend: 'idr' });
  const config = { ...raceChoice(id), count: 8, laps: 5, level: 'Expert',
    format: 'open', start: 'rolling',
    opponents: ['ff_compact','rr_classic','fr_grand','gt2','one','awd_rally','evo'] };
  const spec = { track, entries: raceGrid(track, setup, config), laps: 5, seed: 71 };
  const { report, controls } = await runRace(spec);
  const { revision, ...original } = db['extra-' + id];
  assert.deepEqual({ config, ...report }, original);
  assert.deepEqual((await runRace(spec, controls)).report, report);
  console.log(id, revision, raceLog(report, id, 5, 71, 8));
}
NODE
```
