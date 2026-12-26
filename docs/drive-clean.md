# 무충돌 완주 판정

[58A 기준](drive.md#s58a) · [접촉과 복귀](circuit-driving.md) · [주행 검증](drive-results.md)

## 측정 전 정한 기준

1.78.0에서 쓰는 [차량 접촉 필터](../src/physics/vehicle-rig.ts)와 [이탈 감속](../src/physics/driving-penalty.ts)을 기준으로 삼는다. 차량의 무게, 난이도나 과실에 따라 별도의 보정을 하지 않는다. 120Hz 한 틱에서 Rapier가 보고한 접촉 쌍별 힘의 크기에 1/120초를 곱하고 종류별 최댓값을 기록한다. 인접한 방호벽 조각이나 지속 접촉을 합산하지 않는다. 소리와 파손을 위한 재발 억제보다 먼저 측정한다.

| 종류 | 도전 실패가 시작되는 충격량 | 근거 |
| --- | ---: | --- |
| 상대 차량 | 140 N·s | 기존 차량 충돌 처리의 진입 기준. AI가 뒤에서 혼자 추돌해도 양쪽에 같은 값을 적용한다. |
| 벽·방호벽 | 220 N·s | 단단한 물체와의 유효 접촉 기준. 재가속 제한은 별도로 판단한다. |
| 기둥·고정 소품 | 220 N·s | 기존 기둥 충격과 고정물의 접촉 기준 |
| 가벼운 콘 | 15 N·s | 콘이 맞은 것으로 세는 기준. 고정물보다 가벼워 별도로 둔다. |
| 지면·연석 | 제외 | 정상적인 바퀴 접지와 연석 통행 |

우선순위는 같은 틱에 한해 위 표의 순서다. 경계값부터 실패하며 이전 틱의 실패 사유는 바꾸지 않는다. 주행 경로가 끊기지 않고 모든 관문을 순서대로 지나는 짧은 이탈은 허용한다. 120틱 연속 이탈부터 실패한다. 개인 최고·고스트의 유효 랩은 기존의 더 엄격한 이탈 규칙을 따른다. 결승을 지난 물리 틱까지 판정하며 다음 틱부터 자동 운전·정차·관전 중 충격은 소급하지 않는다. 연속 랩의 선 통과 틱은 끝난 랩에만 반영한다.

## 1.78.1에서 검증한 입력과 기대값

시드는 71이고 이전 비교본은 1.78.0이다. 1.67.1 ZIP은 전체 계획의 최초 기준이다. 접촉 시험장은 실제 차체와 물체를 쓴다. 코스 관문은 따로 검증하며 시험장 주행에 트로피를 주지 않는다.

| 주행·판정 표본 | 기대 | 측정 |
| --- | --- | --- |
| [시험장 연석과 벽](data/drive/58a/contacts.json) | 높이 11cm 연석 및 약한 접촉 허용, 강한 충돌 무효 | 연석 허용, 같은 벽에 215.02 N·s 허용, 280.88 N·s 305틱 무효, 직선 충돌 281틱·GP 방호벽 241틱 무효 |
| 벤치·가로등·콘 | 물체별 경계 적용 | 각각 281틱 무효, 콘 15.53 N·s |
| GP에서 AI가 뒤에서 추돌 / 플레이어가 뒤에서 추돌 | 양쪽 모두 도전 무효, 경기 판정과 별개 | 각각 31틱 5,378.23 N·s / 32틱 5,309.45 N·s |
| [경계와 종료](../tests/clean-run.test.ts) | 결승 틱 포함. 다음 틱부터 제외 | 4종별 경계 −0.001 N·s만 허용. 경계와 +0.001 N·s 무효. 자동 정차와 다음 랩 분리 |
| 단독 이탈·복구 | 짧은 이탈만 허용. 복구·리셋 뒤 새 출발 필요 | 119틱까지 허용, 120틱부터 무효. 짧은 이탈 시 개인 기록은 그대로 무효. 관문 생략·층 이동·역주행·주로 밖 결승 불인정 |
| [저속·보조](data/drive/58a/slow.json)와 [솔로 재생](data/drive/58a/solo.json.gz) | 주행 속도·보조에 관계없이 정상 통과 인정 | GP 응답 90%, 역조향·안정화 100%, 최고 36.04km/h, 521.084초 인정. 18대 5경로 4,488,840틱 재생에서 기존 기록·고스트 일치 |
| [배틀·레이스](data/drive/58a/events.json) | 전체 경로 통과 시 패배·역할 교대도 인정. 다회전은 랩별로 판정. 상대가 실격해 조기 승리하면 미완주 | 배틀 3승·3패·4교대, GP 8대 중 6위의 5랩 모두 인정. 대기 설정과 무관. 짧은 섹터 12쌍에서는 도전을 시작하지 않음. 상대의 관문 실격을 주입한 경기에서 승리 1회, 인정 0회 |

## 재현

- `python3 dev/drive/audit-clean.py`로 보관한 결과와 [직전 입력과 궤적](data/drive/57c/field.json.gz)을 대조한다. `pnpm exec vitest run tests/clean-run.test.ts`는 정상·실패 입력과 결승 틱의 충격 경계를 반복한다.
- `REDLINE_VIEWS_DIR=artifacts/drive/58a/solo python3 dev/drive/routes.py solo`로 솔로 주행을 다시 생성한다. `node --import tsx dev/drive/clean-contacts.ts`, `node --import tsx dev/drive/clean-slow.ts`로 접촉 10종과 저속 주행을 두 번씩 확인한다.
- [57C 재현 절차](drive-results.md#mixed)에 따라 1.78.0에서 `python3 dev/drive/routes.py mixed`와 `python3 dev/drive/routes.py grids`로 생성한 입력을 `artifacts/drive/57c/` 아래에 유지한다. `node --import tsx dev/drive/clean-events.ts`는 SHA-256을 대조한 뒤 1틱씩과 64틱씩 정산한다. `node --import tsx dev/drive/finish.ts`와 `node --import tsx dev/drive/places.ts`로 짧은 배틀과 레이스 순위를 검사한다. 새 결과를 보관할 때만 `python3 dev/drive/audit-clean.py --save`를 쓴다.
- `REDLINE_VIEWS_DIR=artifacts/drive/58a/perf node --import tsx dev/drive/budget.ts --detail --drive --routes=race,mountain,sports,legends`로 Chrome 두 렌더러의 심야 1440×900을 각각 60초 측정한다. `node --import tsx dev/drive/audit.ts docs/data/drive/58a race mountain sports legends`로 보관한 프레임을 대조한다.
- 게임 소스 `a6fb4af`에서 솔로와 레이스를 포함해 위 8조건을 측정했다. 배틀에서 상대가 먼저 실격하는 경우를 수정한 `cefc6ab`는 `REDLINE_VIEWS_DIR=artifacts/drive/58a/final`과 `--routes=duel-gp,mountain`으로 두 경로를 다시 측정한다. `node --import tsx dev/drive/audit.ts docs/data/drive/58a/final duel-gp mountain`으로 검산한다.
