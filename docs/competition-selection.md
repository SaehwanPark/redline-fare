# 1.41.0 서킷 차량 선택

[Phase 26 기준](competition.md#phase-26) · [이용법](circuit-driving.md) · [1.40.1 원본](legends-release-replay.md#같은-후보-준비)

게임 소스 `391865a`, Chrome 159.0.8154.113, macOS 27.3 arm64, Apple M3 Max, Node.js 26.15.1. 게임의 물리 시드는 71이다. 기존 일반차 물리 3과 Legends 물리 4·사양 1, 기록 키, 보조 설정의 저장 위치를 유지했다. 필터가 없는 이전 저장은 전체 목록에서 원래 차를 표시한다. 필터와 차량이 충돌해도 차량을 우선한다. 주행 시작 전에 코스 읽기에 실패하면 설정을 덮어쓰지 않는다.

## 입력과 기록

- [차량별 검사](../dev/competition/selection.ts)는 일반차에 Comfort와 서스펜션 2단계를 적용한다. 두 렌더러에서 각각 13대 × 3코스 × 3모드 117/117회 진입 후 메뉴로 돌아왔다. Legends 5대의 북쪽 타임 어택에만 실차 기준과 메달이 표시됐다. 일반차의 부품, 사용자 보조 설정과 영업 저장은 유지됐다.
- [조작 검사](../dev/competition/filter.ts)는 800×500에서 두 렌더러 × 한영 × 키보드·마우스·표준 가상 패드 12/12조건이다. 전체 목록에서 911 Heritage와 Flat Six Turbo 사이를 오갔다. 설정 쓰기를 거부한 상태에서 경고, 일시정지, 처음부터 다시 시작과 메뉴 복귀까지 확인했다. 키보드는 차명 검색, 패드는 방향키 한 번으로 바꾼다. Chrome의 자동 초점이 계속 주행으로 이동한 뒤 재시작을 선택한다. 별도 일반차 조작 검사에서도 8대의 부품별 수치를 대조했다.
- [이전 버전 검사](../dev/competition/upgrade.ts)는 같은 출처에 1.40.1과 1.41.0을 차례로 제공한다. GP의 순정 ff_compact와 evo를 키보드로 완주해 만든 기록을 양쪽 Chrome에서 다시 읽었다. 두 차의 원본 입력 해시, 키와 고스트 해시는 결과 파일에 있다. 두 번의 필터 왕복 사이에 재접속했다. 부품을 바꾸면 이전 기록이 사라지고 원복하면 돌아온다. 렌더러별 2개 원본 모두 localStorage와 IndexedDB 고스트 바이트가 그대로였다.
- [Legends 주행](../dev/legends/controls.ts)은 두 렌더러·한영·세 입력을 교차해 연습 24회와 타임 어택 12회를 마쳤다. 120Hz 물리에서 만든 키·마우스 이동량·패드 입력을 60Hz로 전달했다. 드라이버 시드 731, 페이스 0.8이다. 각 조건에서 AI와 개인 고스트를 전환하고, 재접속과 무효 랩 뒤에도 최고 기록과 고스트를 확인했다. 이 가속 재생에서 센 최대 드로우 콜은 91회다.

- [저장 장애](../dev/legends/storage.ts)는 GP evo로 페이스 0.73과 0.8의 두 입력을 썼다. 각 렌더러에서 코스와 AI 응답을 한 번씩 차단한 뒤 재시도했다. 고스트·기록·교차 저장·기본 저장의 이상 4종, 두 저장소 또는 한 곳의 쓰기 실패 3종을 재현해 경고와 재접속 후 남은 기록을 대조했다.

## 실행 예산

`npm run package:release`의 모듈 경계 위반은 0건이다. 배포 파일 49개, 11.09MiB, ZIP 5,755,275B, SHA-256 `fc54425f61f6170ae3051243c139920a8dd12d5dc64da11107f51216a5fae09b`다. 포맷·린트·타입 검사와 단위 테스트 339건이 통과했다.

[성능 검사](../dev/circuit/budget.ts)는 1440×900에서 북쪽 rr_classic, 시드 71, 개인 고스트와 음향을 켠 상태로 진행했다. 준비 주행과 3초 예열 뒤 각 10초간 실제 프레임 간격을 측정했다. Phase 28 이후의 경쟁 차량 180초 측정은 별도다.

| Chrome | 시간대 | 프레임 | p95 (ms) | p99 (ms) | 최대 콜 | 첫 전송 (B) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 낮 | 600 | 16.7 | 16.8 | 65 | 2,770,576 |
| WebGPU | 심야 | 599 | 16.8 | 16.8 | 65 | 2,770,576 |
| WebGL2 | 낮 | 599 | 16.7 | 16.8 | 65 | 2,770,576 |
| WebGL2 | 심야 | 599 | 16.8 | 16.8 | 65 | 2,770,576 |

필수 조건 실패 0건, 미실행 0건이다. 첫 조작 검사에서는 Chrome의 기본 초점이 잡히기 전에 패드 입력을 보내 복구가 선택됐다. 검사기에서 초점을 확인하고 키보드 선택에 차명 검색을 사용해 12조건을 다시 실행했다. 주관적 평가는 진행하지 않았다.

## 재현

[기준선 재현 절차](legends-release-replay.md#같은-후보-준비)로 만든 1.40.1의 `candidate.json`, `sample.zip`, `site/`가 있는 폴더를 준비한다. 아래 명령은 이 문서가 있는 커밋에서 실행한다. 첫 명령만 실행하면 저장소에 보관한 [결과와 프레임 표본](data/competition/selection.json.gz)을 다시 검사한다. 마지막 명령은 재측정 결과로 그 파일을 교체한다.

```bash
set -euo pipefail
node scripts/competition-selection.mjs
unset REDLINE_URL REDLINE_BUILD_DIR REDLINE_CANDIDATE REDLINE_LEGEND
export REDLINE_VIEWS_DIR=artifacts/competition/26
npm ci
npm run package:release
for step in selection filter upgrade
do
  node --import tsx "dev/competition/$step.ts" artifacts/legends/rc1401
done
node --import tsx dev/legends/controls.ts
node --import tsx dev/legends/storage.ts
npm run test:browser:circuit-controls
REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/budget" npm run test:browser:circuit-budget -- --quick
node scripts/competition-selection.mjs "$REDLINE_VIEWS_DIR"
```
