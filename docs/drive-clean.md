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

<a id="save"></a>

## 1.79.0 · 완주 저장과 복원

GP·북쪽·남쪽·다운힐·업힐 × 18대가 각각 한 칸이다. [무충돌 판정](../src/shared/circuit/clean-run.ts)이 확정한 실제 완주만 반영한다. 예전 개인 기록이나 고스트를 가져와도 트로피가 생기지 않는다. 랩마다, 왕복에서는 방향마다 별개로 기록한다. 같은 차와 코스로 다시 달리면 **최초 날짜와 시간**은 유지하고 횟수와 최고 시간만 갱신한다.

- [완주 내역](../src/shared/trophies.ts)은 브라우저 시계의 획득 시각과 보간한 주행 시간, 한 번 생성한 식별자를 함께 보관한다. 기기 간 파일을 합칠 때는 가장 이른 시각을 최초로 택한다. 기기 시계가 정확해야 날짜를 비교할 수 있다.
- [기록 저장](../src/trophy-store.ts)은 물리 연산 후 화면 갱신 시점에 처리한다. HTTPS 또는 localhost에서 Web Locks로 탭 사이 쓰기 순서를 정하고 최신 기록과 합친다. 저장 직후 다시 읽어 일치 여부를 확인한다. 완료 후 재호출, 이전 탭, 같은 백업을 다시 읽는 경우 모두 같은 식별자는 한 번만 센다.
- **트로피 미저장**이 표시되면 탭을 유지한 채 저장 공간을 확보하거나 사이트 저장을 허용하고 **다시 저장**을 누른다. 탭을 닫기 전 [백업](phase-5.md#backups)으로 내려받을 수도 있다. 브라우저가 기존 기록을 읽지 못하면 복구 가능한 항목만 파일에 들어간다.
- 한 칸의 JSON·합계·검사값이 손상되면 나머지 칸을 유지한다. 정상 백업을 불러오거나 해당 차와 코스로 다시 완주하면 손상 원본을 유지한 채 별도 복구 칸을 사용한다.
- 백업 형식 3은 도심 기록과 트로피를 함께 검증한다. 내려받은 파일의 크기 제한은 6MiB다. **기록 교체**는 트로피부터 합친 후 도심 진행을 교체한다. 중간에 공간이 부족하면 도심 기록은 그대로이고 이미 합쳐진 트로피는 남는다. 같은 파일로 이어서 복원한다. 형식 1·2와 이전 도심 저장 원문, **이전 기록 보기**는 트로피에 영향을 주지 않는다. 코스 개인 기록·고스트와 대회·라이벌 진행, 기기 설정은 이 파일에 포함되지 않는다.

### 재현 절차

직전 판정은 1.78.1, 최초 기준은 1.67.1 ZIP이다. `dev/drive` 아래 도구는 별도 검사 빌드를 쓰며 계측용 인터페이스를 배포 빌드에 남기지 않는다.

1. `node --import tsx dev/drive/earn.ts`와 같은 명령에 `--gl`을 붙여 양쪽 Chrome에서 차종·코스 선택부터 90회씩 순정 완주한다. 솔로 서킷 시드 71, 산길 검증 시드 41001, 매 완주 직후 같은 결과를 다시 보내고 새로고침한다. `artifacts/drive/58b`에 두 모음과 틱을 저장한다.
2. `node --import tsx dev/drive/trophy-events.ts`는 57C의 입력 파일을 대조하고 GP·다운힐 배틀과 8대 GP 5랩, 산길 왕복을 두 렌더러에 대기 설정을 나눠 실행한다. 재접속 후 방향과 차량별 완주 시간을 대조한다.
3. `node --import tsx dev/drive/trophy-restore.ts`는 첫 번째 단계의 WebGPU 완주 내역을 쓴다. Chrome 탭 두 개에서 같은 결과를 보내고 5초 빠른 기록과 10초 느린 기록을 동시에 추가한다. 백업 병합을 총 17칸에서 중단하고 재시도한다. 형식 2를 읽은 뒤 형식 3 다운로드, 로컬 한 칸 손상, 복원 후 원문과 90칸의 내역을 대조한다.
4. `node --import tsx dev/drive/trophy-retry.ts`는 GP 결승 27,497틱에서 쓰기 거부, 재실패, 저장 허용, Enter 재시도와 재접속을 확인한다. 첫 800×500 추적 화면에서 버튼이 지도 하단에 겹쳐 버튼이 있을 때만 지도를 계기판 위에 둔다. `artifacts/drive/58b/retry`에서 12화면의 차량 마스크, 속도·도전 안내와 버튼 영역을 대조한다.
5. [보관한 실측](data/drive/58b)에서 `node --import tsx dev/drive/audit-trophies.ts`로 날짜와 고유 획득, 완주 시간, 재시도와 복구를 확인한다. `REDLINE_VIEWS_DIR=artifacts/drive/58b/perf node --import tsx dev/drive/budget.ts --detail --drive --routes=finish,race,mountain`은 심야 GP 솔로의 저장 전후, 8대 레이스와 산길 배틀 실측이다. `node --import tsx dev/drive/audit.ts docs/data/drive/58b finish race mountain`으로 프레임을 검산한다.

#### 결승선의 긴 프레임

Chrome 159.0.8154.113, WebGL2 심야 GP에서 트로피를 받은 27,497틱 이후 27,513틱에 50.0ms 한 프레임을 관측했다. [원본 60초](data/drive/58b/finish-gl-60.json.gz)의 p95 16.7ms·p99 16.8ms, 7,202틱과 획득 결과는 정상이다. WebGPU의 최장 간격은 16.8ms였다.

`node --import tsx dev/drive/line-frames.ts`로 매번 빈 저장 공간에서 26,700틱까지 같은 입력을 재생한 뒤 실시간으로 결승을 통과했다. 트로피 저장과 개인 고스트 표시를 각각 켜고 끈 네 조합을 순서를 바꿔 세 번씩 실행했다. [추가 12회](data/drive/58b/line-frames.json.gz)에서 트로피 쓰기는 27,497~27,498틱, 최초 고스트 표시는 27,507~27,508틱이었다. 쓰기 호출은 최대 0.1ms, 결승 구간의 프레임 간격은 최대 16.8ms였다. 처음 측정한 긴 프레임의 원인은 확인되지 않았다.

<a id="case"></a>

## 1.80.0 · 진열장과 주행 중 표시

첫 화면의 트로피를 클릭하거나 키보드 `B`, 패드 `LB`를 누른다. 표의 행은 차량 18대, 열은 서킷 세 곳과 산길 두 방향이다. 화살표나 십자키로 움직이면 해당 칸의 차량, 첫 획득일, 최초·최고 기록과 완주 횟수가 보인다. `Enter` 또는 패드 A로 주행 준비 버튼을 선택하고 한 번 더 누르면 출발 설정이 열린다. 취소하면 두 필터, 선택 칸과 초점이 돌아온다. 진열장을 닫으면 첫 화면이나 도심 하위 메뉴의 트로피 버튼으로 돌아온다.

계기판 오른쪽의 컵은 전체 코스에서 출발 대기, 도전 중, 첫 실패 사유를 구분한다. 다음 랩이 바로 시작되면 이전 결과를 5초간 표시한다. 새 실패가 발생하면 즉시 그 이유를 보여 준다. 첫 트로피는 저장이 확인된 후 금색으로 표시한다. 재완주 때는 첫 획득 효과를 다시 재생하지 않는다. 여러 랩을 달릴 때는 마지막 랩보다 먼저 얻은 트로피도 경기 결과에 남는다. 구간 연습은 수집 대상에서 제외한다.

### 검증

1. `pnpm run build` 후 `node --import tsx dev/drive/case-links.ts`와 `node --import tsx dev/drive/case-controls.ts`를 실행한다. Chrome WebGPU와 WebGL2 각각 90칸의 차종·코스·방향·전체 경로와 취소 후 저장 원문, 800×500에서 한영·세 입력·0/1/89/90개를 확인한다. 1.79.0에서 실제 완주한 자료를 쓴다. `case-controls.ts --sync`는 다른 탭에서 90칸을 한꺼번에 복원할 때 선택이 유지되는지 확인한다. `node --import tsx dev/drive/earn.ts --case --quick`과 같은 명령에 `--gl`을 추가한 실행으로 빈칸에서 출발해 같은 칸으로 돌아온 15회씩의 완주 틱과 시간을 이전 버전과 비교한다. `REDLINE_VIEWS_DIR=artifacts/drive/59a node --import tsx dev/drive/title.ts`는 면허 세 상태의 첫 화면 진입을 대조한다.
2. `node --import tsx dev/drive/title-views.ts --trophies`와 `node --import tsx dev/drive/case-status.ts`는 800×500, 1440×900, 1920×1080에서 낮과 심야의 같은 위치를 촬영한다. 시드 71의 GP에서 884틱부터 우측으로 전타(조향 −1)하면 1,151틱에 방호벽이 첫 실패다. 1,391틱에도 같은 이유가 보이고 운전은 계속된다. 정상 주행은 27,497틱과 54,003틱에서 완주한다. 한 칸에 두 시간을 보존하고 획득 효과는 한 번만 실행한다.
3. `node --import tsx dev/drive/trophy-events.ts --status`로 57C의 GP 8대 5랩·배틀과 다운힐 교대, 왕복을 대조한다. 대기 설정을 켜면 상대가 들어올 때까지 진행한다. 역할 교대는 계기판, 승패가 확정되면 결과창에서 확인한다. `REDLINE_VIEWS_DIR=artifacts/drive/59a/retry node --import tsx dev/drive/trophy-retry.ts`로 저장 거부와 복구를 재현한다.
4. 원본과 차량 마스크는 로컬 `artifacts/drive/59a`에 쓴다. [보관한 결과](data/drive/59a)는 `node --import tsx dev/drive/audit-case.ts`로 검산한다. `REDLINE_VIEWS_DIR=artifacts/drive/59a/perf node --import tsx dev/drive/budget.ts --detail --drive --routes=finish,race,mountain,title`에서 직전 세 경로와 첫 화면의 실제 프레임을 측정하고 `node --import tsx dev/drive/audit.ts docs/data/drive/59a finish race mountain title`로 확인한다.
