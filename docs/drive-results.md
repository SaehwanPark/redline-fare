# 운전하자운전 검증 기록

[공통 기준](drive.md#criteria) · [1.67.1 기준선](haruna-candidate.md) · 각 항목의 직전 통과본과 별도로 비교한다. macOS arm64, Node 26.15.1, pnpm 12.30.1.

## 재현 환경

1. 검증할 행의 PR에서 최종 커밋을 선택하고 `pnpm install --frozen-lockfile`로 의존성을 맞춘다. 저장소의 기준선은 [1.67.1 후보 ZIP과 해시](haruna-candidate.md)다. 판정에 대한 이전 코드의 최소 상태열은 #203에 기록했다.
2. `pnpm run build` 후 `node --import tsx dev/mountain/duel.ts`로 배포 빌드의 실제 메뉴와 키 입력을 검사한다. `dev/drive`의 Chrome 검사는 매번 별도 개발용 빌드를 만든다. 게임의 120Hz 물리와 HUD를 사용하며 결승 상태를 주입한 화면은 실제 출발부터 완주한 결과와 구분한다. 개발용 연결은 배포본에 포함하지 않는다.
3. `node --import tsx dev/drive/verdict.ts`와 `node --import tsx dev/drive/wait.ts`로 GP와 하루나산 화면·안내 영역·깊이 검사를 통과한 차량 마스크를 저장한다. `node --import tsx dev/drive/regions.ts 51b 52a`는 FFmpeg로 프레임을 읽어 겹침을 계산한다. 51B의 우측 계기판이 보닛과 겹친 면적은 최대 4,130픽셀이다. 이 값은 53A에서 비교할 기존 패널 전체의 면적이며 속도 숫자만 측정한 값과 구분한다.
4. 52A의 `node --import tsx dev/drive/budget.ts`는 심야 GP와 산길에서 관전 중의 카메라·경관·양쪽 차량을 측정한다. 브라우저에서 플레이어의 완료 상태만 주입하고 AI가 달리는 동안 360틱을 준비한 뒤, 1440×900에서 실제 60초와 7,200틱을 모두 채운다. `artifacts/drive/budget`의 각 표본은 프레임 간격(ms), 물리 틱, 렌더러 통계와 네이티브 호출 중 큰 값 순이다. `node --import tsx dev/drive/audit.ts`는 [보관한 표본](data/drive/52a)을 다시 집계한다.

<a id="meters"></a>

### 속도와 회전수 비교

- 1.69.1 빌드 폴더를 `REDLINE_BUILD_DIR`로 지정해 `node --import tsx dev/drive/old-dials.ts`로 [기존 높이](data/drive/53a/baseline.json)를 측정한다. Chrome 159의 CSS 글꼴과 굵기에 맞춰 Canvas 2D의 숫자 100 잉크 높이를 구한다. 가로 중앙은 DOM Range의 숫자 영역으로 따로 계산한다.
- `node --import tsx dev/drive/dials.ts`는 네 환경 × 주간·심야 × Chrome 두 경로 × 3개 해상도를 검사한다. 도심은 면허 발급본과 시드 71, 나머지는 기본 차량에서 첫 가속 입력을 적용한다. 조명을 해당 시각으로 고정한다. 0/R, 99/N, 100/4, 400/D는 계기판에 주입한 표시 경계값이다. 내연기관 6,900RPM과 모터 14,600RPM, 벽 접촉 출력 제한도 화면 상태로 주입한다. 실제 최고속이나 변속 성능으로 해석하지 않는다. `node --import tsx dev/drive/shift.ts`로는 배포 빌드의 GP 2대 레이스 선두에서 W를 누른다. 같은 출발 직선에서 전동차의 D·모터 회전수와 V6 하이브리드·일반 전륜차의 1→2단 변속을 읽는다. Legends 솔로의 결승 600m 전 코너는 가속만으로 2단에 도달하지 못해 직선 조건에서 비교했다.
- `artifacts/drive/53a`에 400km/h 표시의 화면·영역·차량 마스크와 네 입력의 숫자 위치를 저장한다. [검사값](data/drive/53a/digits.json.gz)에 픽셀 수와 표시 영역도 남긴다. 3D 버퍼 해상도는 그대로 유지하고 계기판 높이를 뺀 영역에 카메라 종횡비를 맞춘다. `pnpm run test:browser:streets -- --drs`로 동적 해상도 전환 시 도심 4장면의 표시를 대조한다.
- `node --import tsx dev/drive/budget.ts --all --drive`에서 1440×900 심야 8대 GP와 하루나산 두 대의 AI 조작 주행, 시내 첫 호출 대기와 자유 연습 정지를 각각 60초씩 기록한다. `node --import tsx dev/drive/audit.ts docs/data/drive/53a race mountain city practice`로 보관한 표본을 확인한다.

<a id="corners"></a>

### 방향과 감속 확인

- 직전 1.70.0(`66c87d8`)과 같은 입력을 사용한다. `node --import tsx dev/drive/targets.ts --check`는 세 서킷과 산길 양방향의 경로를 따라 매 틱 t에서 27 + 13sin(t/460) + 5sin(t/115) m/s로 위치를 옮긴다. `node --import tsx dev/drive/guide-runs.ts --check`는 시드 71, 순정 전륜 해치백, Sport의 실제 120Hz 조작과 주행을 대조한다. 서킷 안내는 스포츠, 산길은 안전 주행이다. 두 파일을 이전 소스의 `dev/drive`에 복사하고 `--check`를 빼면 [고정 입력](data/drive/53b/targets.json)과 [AI 완주](data/drive/53b/runs.json)의 기준값이 나온다. 각 틱의 방향·권장 속도·거리·제동을 순서대로 해시하고 완주 검사에서는 페달·조향·차량 위치·진행 거리·속도도 비교한다.
- `node --import tsx dev/drive/guide-views.ts`는 양쪽 Chrome에서 Classic 출발 후 두 차를 다섯 단면 간격으로 배치한다. GP 182·264, 하루나산 하행 2225·2260, 상행 914·1750번 단면에 32·6m/s로 진입한 상태를 재현한다. GP 고갯마루의 보닛 시점은 수직 시선 입력 −0.19를 적용한다. 양방향의 좌우 연속 굽이와 낮·심야에서 안내의 가로 범위에 들어온 4~46단면 앞 도로 중심의 투영점과 선행차의 가시 픽셀을 대조한다. 끄기·다시 켜기·플레이어 결승 주입 뒤 HUD와 노면 화살표를 함께 확인한다. 화면과 차량 마스크는 `artifacts/drive/53b`에, [표시 위치와 교차 픽셀 수](data/drive/53b/guide.json.gz)는 압축한 JSON에 남긴다.
- `node --import tsx dev/duel/guide-ui.ts`와 `node --import tsx dev/mountain/advice.ts`는 메뉴의 선택과 N 전환, 이전 설정을 확인한다. `node --import tsx dev/drive/budget.ts --detail --drive --routes=race,mountain`으로 심야의 자세히 설정을 측정한다. `node --import tsx dev/drive/audit.ts docs/data/drive/53b race mountain`은 보관한 실시간 표본을 검산한다.

## 51A · #203 · 1.68.0

57b5613에서 삭제 상태였던 package.json은 48e15ef의 원본을 복원했다. pnpm install --frozen-lockfile 후 `pnpm exec vitest run tests/battle* tests/circuit-decks* tests/mountain-{pass,rivals}*` 92건 통과. tests/battle-pass.test.ts의 무작위성 없는 120Hz 상태열은 실제 GP·하루나 양방향의 마지막 150m부터 140m를 사용한다. 두 역할에서 4m 초과 120틱 유지 후 250틱 단독 이탈 시 기존 6건 모두 인정이 사라졌다. 수정 뒤 48조건을 두 번씩 재생해 양측 거리·접촉·노면·결승·판정이 일치하고 540틱 후행 선착이 유지됐다. 접촉·이탈 중 시도와 단순 겹침은 교대, 완전 분리 후 재추월은 승리, 실격은 우선했다. 후속 대기는 tests/battle.test.ts에서 별도로 확인했다.

## 51B · #204 · 1.68.1

1.68.0 대비 후행 선착 틱에 승자와 사유를 고정했다. `pnpm exec vitest run tests/battle* tests/mountain-rivals*` 93건 통과. 두 역할에서 2틱 선착 뒤 접촉·정지·실격을 재생했고 359.9·360·360.1틱은 교대·승리·승리였다. 연속 교대 100회와 동시 실격도 확인했다. `node --import tsx dev/drive/verdict.ts`로 Chrome 159 두 경로의 GP 낮·하루나 심야에 결승 상태열을 주입해 한·영, 추적·보닛, 세 해상도의 교대와 확정 안내 24장면을 검사했다. 숫자·안내 영역과 마스크는 artifacts/drive/51b에 저장한다. `node --import tsx dev/mountain/duel.ts` 배포 빌드에서 출발·기권·재시작·복구·저장 격리도 통과했다.

## 52A · #205 · 1.69.0

1.68.1에서 추가한 결승 상태에 대기 선택을 연결했다. `node --import tsx dev/drive/finish.ts` 시드 71, GP·하루나 양방향 550m에서 두 규칙과 역할 12쌍의 플레이어 결승·승자·사유·확정 틱 일치. 설정 기본값·복원·일시정지·재시도와 메뉴 복귀를 `dev/drive/wait.ts`의 Chrome 두 경로에서 확인했다. `dev/mountain/rivals.ts`는 두 번째 경기 뒤 재접속해 4경기 점수 0–2를 확인했다. 계약 119건 통과. 관전 4조건 각 60초에서 p95 16.7~16.8ms, p99 16.8ms, 최대 70콜. 실격 가능성이 있는 교대는 다음 화면에 예정 역할을 알리고 24틱씩 계산해 확정했다.

## 52B · #206 · 1.69.1

1.69.0 대비 레이스 정산을 화면당 최대 64틱, 4틱마다 6ms 한도 검사로 분리했다. `node --import tsx dev/drive/places.ts` 시드 71, GP의 1랩 관문열 뒤 실제 결승 접근 2·4·6·8대 선두·중간·후미 11쌍과 기권 4쌍에서 순위·보간 틱·4대 승점이 일치했다. [비교값](data/drive/52b/finishes.jsonl)과 14,400틱 정체 처리·솔로 기록/고스트 키를 포함한 계약 135건 통과. `dev/drive/settle.ts`는 Chrome 159 두 경로의 결승 주입 36장면과 시리즈 3경기 각각의 취소·재접속·재시도를 확인했다. 확정 전 저장 0건, 최종 각 30점. 화면·영역·마스크는 artifacts/drive/52b에 있다. `dev/drive/budget.ts --race` 심야 8대 관전 각 60초에서 p95 16.7ms, p99 16.8ms, 최대 58콜. `node --import tsx dev/drive/audit.ts docs/data/drive/52b race`로 검산한다.

## 53A · #207 · 1.70.0

1.69.1(32eea93) 대비 1440×900 숫자 높이가 도심 69.07, 서킷 42.19, 산길 26.06, 연습 24.92px에서 모두 89.31px로 증가했다. [측정 절차](#meters)의 192회 중심 오차는 최대 0.30%, 48장면의 차량·안내·조향과 숫자 교차 0건. 실제 GP에서 순수 전동 D·하이브리드 및 일반차 2단, Chrome 두 경로에서 첫 호출·설정·언어·조향·페달·도로주행·동적 해상도를 확인했다. 800×500의 기존 메뉴 너비 초과도 수정했다. 계약 90건, 심야 8조건 각 60초의 p95 16.7~16.8ms, p99 16.8ms, 최대 87콜로 통과했다.

## 53B · #208 · 1.71.0

1.70.0(66c87d8) 대비 [코너 안내 검사](#corners)의 231,999틱과 별도 시드 71의 5경로 실제 완주 284,306틱에서 주행별 대조값이 일치했다. 완주 중 감속 46,854틱, 상태 전환 362회. Chrome 159 양쪽에서 96장면의 안내·차량 교차와 잘림 0건, 도로 중심과 최소 57.71px 여유, 시선에 따른 위치 보정 6건. 끄기와 결승 뒤 잔상 0건. 계약 83건과 1440×900 심야 자세히 4조건 각 60초에서 p95 16.7~16.8ms, p99 16.8ms, 최대 77콜, 초기 15.01MiB 통과.
