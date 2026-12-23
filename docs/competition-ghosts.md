# 1.42.0 일반차 고스트

[Phase 27 기준](competition.md#phase-27) · [조작과 기록](circuit-driving.md#기록과-고스트) · [일반차 원본 입력과 주행 해시](data/competition/road-references.json)

게임 소스 `9ab63a1`, macOS 27.3 arm64, Apple M3 Max, Chrome 159.0.8154.113, Node.js 26.15.1이다. 1.40.1의 물리와 기록 키를 유지했다. 이전 설정의 개인 고스트는 켜짐과 꺼짐을 각각 개인 최고와 끄기로 읽는다. Legends의 선택은 독립적이다.

## 39개 랩의 재생

[일반차 기록기](../dev/competition/references.ts)가 세 코스에서 8대를 각각 한 바퀴씩 주행했다. 물리 3, 순정 부품, Comfort, 보조 100/100/100, 시드 71과 120Hz 아날로그 조작을 사용했다. 첫 출발부터 결승까지 24개 입력은 총 1,247,733틱이다. 속도·위치를 주입하지 않는다. 두 번째 실행에서는 운전자를 제거하고 각 틱의 가속·제동·조향 세 값만 재생한다. 시간, 섹터, 위치·회전, 거리별 시간, 압축 바이트와 해시가 24/24개 일치했다. 유효 랩 외 기록, 충돌과 강제 이동은 0건이다. 24개 파일은 1,432,998B다.

[기존 15개](../dev/legends/references.ts)도 원래 시드와 입력으로 다시 대조했다. 일반차와 Legends의 파일명, 코스 판본, 물리, 차종과 사양을 구별한다. 파일이 다른 차량의 유효 랩이어도 카탈로그 SHA-256과 다르면 표시하지 않는다.

## Chrome

- 두 렌더러에서 [파일 선택](../dev/competition/ghosts.ts)을 확인했다. 각 39개를 한 번씩 요청하고 랩 시간을 대조했다. 일반차에 터보 2단계를 적용해도 순정 AI와 Comfort가 표시됐다. 각 파일에서 키보드 G, 패드 X, 마우스 클릭으로 세 상태를 한 번씩 순환했다. GP 일반차와 Legends 각각 자유 주행과 연습에서 요청 0건이다.
- [장애 주입](../dev/competition/ghost-faults.ts)은 GP ff_compact로 진행했다. 첫 요청이 실패한 상태로 키보드 입력을 재생해 유효 랩을 저장했다. 손상, ff_exec의 정상 파일, 개인 최고 선택 뒤 도착한 AI 응답을 각각 주입했다. 양쪽 모두 네 번의 실패 또는 취소 후 정상 파일을 다시 읽었다. 저장된 개인 기록과 고스트의 내용이 유지됐다.
- [한영 조작](../dev/competition/filter.ts)은 800×500, 두 렌더러와 세 입력으로 12조건이다. 처음에는 타이틀의 패드 X가 새 메뉴에도 전달됐다. 새 메뉴가 열릴 때의 패드 상태를 기준으로 다음 누름을 구분하도록 수정했다. 기존 일반차 조작 검사에 첫 진입 시 선택이 그대로인지 추가했다. 두 경로에서 재시작·복귀와 저장 거부를 다시 검사했다.
- 첫 패키징은 신규 고스트의 미등록을 검출했다. 매니페스트에 24개를 추가하고 고지문을 다시 생성했다. 최종 ZIP은 73개 파일, 6,902,914B, SHA-256 `69d5a91af789852524f1d8549af838949d99a40909fa8ffa731c709f5b2c3b93`다. 모듈 경계 위반은 0건이며 전체 배포 파일은 12.50MiB다.

## 프레임 간격

[Chrome 결과와 원본 프레임 표본](data/competition/ghosts.json.gz)은 1440×900에서 북쪽 rr_classic 순정 Comfort, 시드 71과 같은 AI 고스트를 사용한 결과다. [검사기](../dev/circuit/budget.ts)가 AI 시간과 파일 길이를 확인하고 3초 예열 뒤 각 10초를 실시간으로 측정했다.

| Chrome | 시간대 | 프레임 | p95 (ms) | p99 (ms) | 최대 콜 | 첫 전송 (B) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 낮 | 599 | 16.8 | 16.8 | 65 | 2880323 |
| WebGL2 | 낮 | 599 | 16.7 | 16.8 | 65 | 2880323 |
| WebGPU | 심야 | 599 | 16.7 | 16.8 | 65 | 2880323 |
| WebGL2 | 심야 | 599 | 16.7 | 16.8 | 65 | 2880323 |

포맷·린트·타입 검사, 계약 테스트 339건과 두 경로의 크레딧 검사를 통과했다. 최종 필수 실패와 미실행은 0건이다. 주관적 평가는 하지 않았다.

## 재현

```bash
set -euo pipefail
unset REDLINE_URL REDLINE_BUILD_DIR REDLINE_CANDIDATE REDLINE_LEGEND
export REDLINE_VIEWS_DIR=artifacts/competition/27/final
npm ci
node --import tsx dev/competition/references.ts --check
node --import tsx dev/legends/references.ts --check
npm run package:release
npm run test:browser:circuit-controls
npm run test:browser:credits
for step in filter ghosts ghost-faults
do
  node --import tsx "dev/competition/$step.ts"
done
REDLINE_VIEWS_DIR="$REDLINE_VIEWS_DIR/budget" npm run test:browser:circuit-budget -- --quick --ai
```
