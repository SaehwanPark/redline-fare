# 1.43.0 실시간 경쟁 차량

[Phase 28 기준](competition.md#phase-28) · [자유 주행](circuit-driving.md#ai와-함께-주행) · [계측 자료](data/competition/live.json.gz)

게임 소스 `ea436b5`에서 macOS 27.3 arm64, Apple M3 Max, Chrome 159.0.8154.113, Node.js 26.15.1을 사용했다.

## 같은 노면과 차량 제어

[배포용 제어기](../src/core/competition/driver.ts)는 노면 곡률과 경사로 제동 시점을 계산한다. 각 차량의 진행 거리, 차폭과 앞뒤 공간으로 추종·추월·방어·병렬 주행·복귀를 결정한다. 조향·가속·제동만 전달한다. 상대를 옆으로 지나갈 공간이 충분할 때까지 접근 속도를 낮춘다. [참가 차량](../src/core/competition/field.ts)은 각자 주변 3×3 격자를 활성화한다. [같은 물리 월드](../src/physics/vehicle-rig.ts)에 두 차체와 활성 영역의 합집합을 두고 모든 차의 입력을 반영한 뒤 120Hz로 한 번씩 적분한다.

- [정상 주행](../dev/competition/pair.ts)은 13종의 순정 또는 고정 사양, Sport, 3코스, 검증 전용 시드 26001·26002·26003의 117/117건이다. 출발선 약 100m 전부터 별도 시험 운전자가 플레이어를 조작하고 25m 뒤에서 같은 사양의 AI가 출발했다. 두 차량의 유효 랩은 234/234개다. GP 101개, 북쪽 406개, 남쪽 151개 게이트를 순서대로 지났다.
- 첫 주행 5,883,789틱을 아날로그 페달과 조향으로 다시 재생했다. 게이트 통과와 결승 틱, 순위 변화, 접촉, 매 틱의 차체 위치·거리·속도 해시가 117건 모두 같았다. 접촉·강제 이동·비정상 수치·누락은 0건이다. 두 차 모두 초속 0.5m 이하인 최장 시간은 출발을 포함해 19틱이다.
- 1.40.1과 같은 Legends 15개, 1.42.0의 일반차 24개에 기존 솔로 입력을 다시 적용해 기록 및 고스트를 대조했다. 기존 물리 3과 4를 유지했다.

## 별도 기동

[사고와 추월 검사](../dev/competition/incidents.ts)는 순정 ff_compact, Sport, 시드 71·72를 사용했다. 세 코스의 일곱 기동 21/21건을 각 두 번 재현했다. 개발 시드의 초기 검사에서 남쪽의 코너 진입과 GP·남쪽의 급접근 중 문제가 있었다. 진행 방향과 차폭을 기준으로 추월 공간을 검사하고 차체가 분리되기 전에는 접근 속도를 제한했다. 북쪽 좌우 추월은 출발선 전 굽은 구간을 피하고 긴 직선에서 시작한다.

| 기동 | GP | 북쪽 | 남쪽 |
| --- | ---: | ---: | ---: |
| 왼쪽 추월 시 병렬 최소 중심 간격 (m) | 2.47 | 2.36 | 2.37 |
| 오른쪽 추월 시 병렬 최소 중심 간격 (m) | 2.44 | 2.47 | 2.42 |
| 공간 없는 추종 (틱) | 600 | 600 | 600 |
| 병렬 동시 제동 (틱) | 90 | 90 | 90 |
| 후방 접촉 쌍의 충격 횟수 | 1 | 1 | 1 |
| 약 106° 돌아간 차체의 재진입 (틱) | 355 | 343 | 302 |
| 코스 절반만큼 떨어진 두 차가 방문한 격자 수 | 7 / 7 | 8 / 9 | 9 / 7 |

후방 충격에서 길이 방향 차체 겹침의 최댓값은 2cm 이내다. 두 차의 전후 순서가 바뀌지 않았다. 앞차 이벤트와 양쪽 충격 계수를 따로 확인했다. 최초 접지 전 한 틱을 제외한 노면 소실, 관통, 중복 충격은 0건이다.

## Chrome

[배포 빌드 검사](../dev/competition/live.ts)는 Chrome 기본과 WebGL2에서 각각 800×500, 한국어·영어, 표준 패드·키보드·마우스로 6조건씩이다. GP·북쪽·남쪽을 세 입력에 나누고 낮 일반차와 심야 Legends를 사용했다. 12/12건에서 메뉴 선택, 가속, 추적·보닛 전환, 정지·재개, 두 차 재시작과 종료를 확인했다. 첫 검사에서 일시정지 직후 계속 주행 버튼의 자동 포커스가 누락됐다. 대화상자를 처음 붙일 때 포커스를 지정한 뒤 양쪽에서 다시 확인했다. 차종을 바꾸고 저장을 거부한 두 번째 진입까지 총 24번 출발했다. 같은 탭에서 새 선택과 경고가 표시되고 기존 저장값은 유지됐다. 도심 저장·설정 변경, 개인 기록 생성, 고스트 요청, 잘림이나 조작 중복, 콘솔 오류는 0건이다.

| WebGPU · 주간 보닛 | WebGL2 · 심야 추적 |
| --- | --- |
| ![GP 직선에서 앞차가 출발하는 모습](images/competition/live-hood.png) | ![북쪽 코스의 야간 주행과 방향 안내](images/competition/live-chase.png) |

[실시간 계측](../dev/competition/budget.ts)은 1440×900, 주간, 시드 71, 북쪽 rr_classic 두 대다. 관측용 임시 빌드에서 실제 요청 프레임 간격과 네이티브 그리기 명령을 집계했다. 조작은 플레이어 자리에도 배포용 제어기의 출력을 썼다. 시뮬레이션 시계를 가속하지 않았다. 두 차의 물리 틱과 입력 횟수가 같고 방향 음향의 좌우 위치 값이 양쪽 부호로 바뀌었다.

| Chrome | 시간 (초) | 프레임 | p95 (ms) | p99 (ms) | 최대 콜 | 입력 틱 | 첫 전송 (B) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 180.0095 | 10,801 | 16.7 | 16.8 | 81 | 21,604 | 2,851,198 |
| WebGL2 | 180.0095 | 10,801 | 16.7 | 16.8 | 81 | 21,603 | 2,851,498 |

포맷, 린트, 타입, 계약 테스트 340건과 기존 서킷 조작을 확인했다. 개발 운전자·MCP를 포함한 배포 경계 위반은 0건이다. 배포 파일은 12.51MiB, ZIP은 73개 파일 6,907,639B다. SHA-256은 `39c7afc4b2deb8410f4c5f5fb5dfab502576f271d75f5341982febb8d5a844c8`이다.

필수 실패와 미실행은 각 0건이다. 사람의 주행 감각은 평가하지 않았다.

## 재현

저장소의 [결과 확인기](../scripts/competition-live.mjs)를 인자 없이 실행하면 압축해 둔 원본 게이트와 프레임 간격에서 다시 계산한다. `pairs`에는 코스·차종·시드별로 입력과 틱 상태의 SHA-256, 결승 틱과 게이트·접촉·순위 변화가 있다. 프레임마다 간격(ms), 물리 틱, 실측 콜, 렌더러 콜, 해상도 배율, 힙(MiB), 물리 시간(ms), 두 차량의 누적 거리(m), 접촉 비트를 차례로 보관했다. 새 측정에서는 이 단계의 병합본에서 빈 결과 폴더를 사용한다. 마지막 명령은 검사를 통과한 원본으로 보관 파일을 교체한다.

```bash
set -euo pipefail
unset REDLINE_URL REDLINE_BUILD_DIR REDLINE_CANDIDATE REDLINE_LEGEND
export REDLINE_VIEWS_DIR=artifacts/competition/28/verified
npm ci
npm run verify
npm run package:release
npm run test:browser:circuit-controls
node --import tsx dev/competition/references.ts --check
node --import tsx dev/legends/references.ts --check
node --import tsx dev/competition/incidents.ts
REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/pairs" python3 dev/competition/matrix.py
node --import tsx dev/competition/live.ts
node --import tsx dev/competition/budget.ts
node scripts/competition-live.mjs "$REDLINE_VIEWS_DIR"
```
