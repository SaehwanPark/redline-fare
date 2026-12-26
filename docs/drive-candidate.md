# 운전하자운전 · Drive, Let's Drive! 1.84.1 통합 검증

[게임 열기](https://saehwanpark.github.io/drive-lets-drive/) · [이전 사용자 안내](drive-pages.md) · [23개 이슈](roadmap.md#drive) · [검증 자료](data/drive/62a) · [재현](#replay)

<a id="comparison"></a>

## 어떤 빌드를 검사했나

[1.67.1](haruna-candidate.md)은 Phase 51 시작 전 기준선이다. [51A~61D의 검증 기록](drive-results.md)은 각 변경 직전 버전과 대조했다. #225에서는 **1.84.1 ZIP 하나로** 복원, 주행 판정, 저장, 재접속과 실시간 성능을 확인했다. [공개된 1.84.0](drive-pages.md)은 별도로 같은 주행을 재생한 비교본이다. 새 주소에 한 번 수동으로 배포한 뒤 추가 배포하지 않았다.

| 비교 대상 | 대조 결과 |
| --- | --- |
| **후보 1.84.1** · 게임 소스 `a6af6ff` | [ZIP과 파일별 해시](data/drive/62a/candidate.json.gz) · 9,568,875바이트 · SHA-256 `e83b221f8fd1e7c8477562dd41c152712e492db9c76dce0c159f23cd71f14e1c` |
| **공개본 1.84.0** · 배포 `c729ffc` · 대조 `5362547` | [ZIP과 파일별 해시](data/drive/62a/published/candidate.json.gz) · 9,568,883바이트 · SHA-256 `a42ae1bc549cde1b241091e6717313c8549dea5d37c4f275afa759c04be107a4` |
| 후보 해제본과 [Chrome 응답](data/drive/62a/site.json.gz) | 로컬 두 경로에서 루트와 88개 파일 16,228,626바이트를 각각 대조. 양쪽 렌더러와 두 언어 8건에서 크레딧 v1.84.1 확인 |
| [수동 배포](https://github.com/SaehwanPark/drive-lets-drive/actions/runs/51905203747)와 [공개 응답](data/drive/61d/live.json.gz) | 공개본 해제 파일 88개와 루트 일치. [새 주소에서 다시 연 4건](data/drive/62a/published/site.json.gz)은 크레딧 v1.84.0 확인 |
| 새 프로필에서 첫 화면까지 | 양쪽 렌더러에서 각각 9건. [후보 로컬 서버](data/drive/62a/fresh.json.gz) 2,317,814바이트, [공개 Pages](data/drive/61d/fresh.json.gz) 2,337,041바이트. 20MB 초기 전송과 50MB ZIP 한도 통과 |

[두 ZIP 비교](../dev/drive/compare-packages.py)에서 81개는 경로와 바이트가 동일했다. 자바스크립트 6개의 해시가 붙은 파일명과 HTML을 포함한 참조를 맞추면 크레딧의 버전 문자열 한 곳만 다르다. 새 검증 코드는 배포에 포함되지 않았다. [공개본의 별도 주행](data/drive/62a/published)도 같은 시드로 90개 조합씩 완주했다.

로컬 HTTP 서버에서는 Chrome이 받은 각 응답을 같은 ZIP의 목록과 대조했다. 오디오의 부분 응답은 범위를 검사하고 같은 경로의 전체 파일을 다시 받아 확인했다. [개발용 관찰 코드](../dev/duel/watch.ts)는 로컬 Chrome 디버거로 세션을 찾아 읽는다. 배포 파일은 수정하지 않는다.

<a id="profiles"></a>

## 기존 사용자가 다시 주행한 결과

Chrome 159.0.8154.113, 800×500의 두 프로필에서 [1.82.0의 저장](data/drive/61a/saves.json.gz)과 [개인 고스트](data/drive/61a/personal.json.gz)를 사용했다. 개인 기록과 고스트는 같은 사이트의 브라우저 저장소에 남아 있는 조건이다. 진행 파일에 고스트가 들어 있다고 가정하지 않았다.

| 확인 항목 | [WebGPU · 한국어](data/drive/62a/chain-gpu.json.gz) | [WebGL2 · 영어](data/drive/62a/chain-gl.json.gz) |
| --- | --- | --- |
| 영업·트로피 복원 | 기존 저장 자동 인식 | 진행과 트로피가 없는 상태에서 이전 백업 파일 선택 |
| 도심과 자유 연습 | 2대 보유, 10 → 212달러, 50 → 15km/h | 동일 |
| 심야 GP 혼합 레이스 | 8대 중 7위, 대기 끔 | 8대 중 7위, 대기 켬 |
| 하루나산 Classic 후행 | 다운힐 333.040초 | 업힐 337.837초 |
| 앞선 틱 → 차체 분리 → 추월 인정 | 622 → 662 → 781 | 2,137 → 2,175 → 2,294 |
| 승리 확정과 관전 | 40,385틱에 확정, 상대 미완주 상태로 결과 표시 | 40,960틱에 확정, 상대 60,283틱까지 관전 |
| 새 탭과 내려받은 백업 | 트로피 3 → 4 → 5개, 잔액 212달러 | 동일 |

1. **필라델피아**에서 차고의 911 Heritage와 면허를 확인했다. 시드 20261219에서 실제 키 입력 3,390프레임을 50ms씩 재생해 승차와 하차 후 두 번째 운송을 마쳤다. 운송 중 충돌 1회로 22달러를 공제한 정산액이 202달러였다. 화면을 다시 열고 자유 연습에서 추적 시점으로 가속과 제동을 확인했다.
2. **GP**에서 시드 71, 야간, 보닛 시점으로 Skycrest GT-32를 운전했다. 1랩, 플레이어 통과 27,467틱, 마지막 차량 27,561틱이다. 두 대기 설정에서 모든 결승 시각과 순위가 같았다.
3. **하루나산**에서 시드 71, 심야, 운전석 시점으로 Proto 919 Evolution이 Civic Hatch를 추월했다. 첫 직선에서 플레이어의 조향 목표만 옆으로 최대 2.22m 옮겨 만든 [입력](data/drive/62a/inputs.json.gz)을 사용했다. 원래 도로와 충돌체, 상대 AI, 관문과 판정은 그대로 뒀다. 두 방향 모두 접촉 없이 120틱 연속 앞서고 9.307km를 완주했다. 두 경기에서 플레이어 결승까지 양측의 관문 순서와 통과 틱이 헤드리스 재생과 일치했다.
4. **저장**을 확인할 때는 진열장에서 새 두 칸을 열고 탭을 닫았다. 같은 프로필의 새 탭에서 설정, 트로피 시각과 횟수, 내려받은 진행 파일을 대조했다. 기존 3개는 그대로였다. [업힐을 마친 뒤 새 탭에서 확인한 화면](images/drive/1.84.1/chain-gl-case-again.jpg)에 5/90과 완주 시각이 표시된다. GP 31,094바이트와 산길 69,034바이트의 개인 고스트가 원본과 일치했고 경쟁 모드에서 개인 최고나 고스트를 추가하지 않았다. 진열장의 글자가 먼저 나타나는 경우를 확인해 차량 이미지가 표시될 때까지 기다린 뒤 촬영하고, 차종·이미지·표시 위치까지 검사했다. [1.74.0의 두 코스 각 13대](data/drive/61b/restore.json.gz)도 양쪽에서 52건을 다시 열어 확인했다.

| 유효 추월 직후의 운전석 | 승리 확정 뒤 상대 관전 |
| --- | --- |
| ![다운힐에서 선두로 올라선 후행 차량의 운전석](images/drive/1.84.1/chain-gpu-down-drive.jpg) | ![업힐 결승을 지난 뒤 영어판에서 상대를 관전하는 화면](images/drive/1.84.1/chain-gl-up-line.jpg) |

<a id="laps"></a>

## 18대 × 5개 코스

별도의 새 프로필에서 진열장의 미획득 칸을 열어 GP·북쪽·남쪽·다운힐·업힐에 진입했다. [헤드리스 기준](data/drive/62a/solo)과 [WebGPU](data/drive/62a/laps-gpu.json.gz)·[WebGL2](data/drive/62a/laps-gl.json.gz) **각각 90회, 4,489,010틱, 관문 19,422개, 무충돌 트로피 90/90**이다. 모든 칸은 첫 획득 1회였고 새로고침 후에도 개인 기록과 고스트 90쌍이 모두 일치했다.

- 시뮬레이션 시드 71, 서킷 운전자 71, 산길 운전자 41001을 사용했다. 41001은 기존 [58B 검증](data/drive/58b/earn-gpu.json.gz)과 대조하는 데만 썼다. 각 틱의 가속·제동·조향과 위치 세 축·속도, 완주 시각·판정, 저장한 기록과 고스트를 각각 비교했다. 날짜와 임의 발급 ID는 프로필별로 검증했다.
- 120Hz 입력으로 경기를 빠르게 재생할 때는 실제 세션의 한 틱 진행 함수를 호출했다. 정지 화면 촬영 동안에는 물리를 진행하지 않았다. 프레임 간격은 아래의 실시간 주행에서만 측정했다.
- 예비 검사에서 57C의 일반차 산길 입력을 그대로 쓰면 다운힐 Civic Hatch가 23,925틱에 벽에 닿았다. [최초 차이](data/drive/62a/initial.json.gz)는 첫 틱 속도였다. [재현 검사](../dev/drive/candidate-start.ts)는 57C의 입력 60,181틱을 다시 만들어 해시를 검증하고 두 출발 조건에 동시에 넣는다. 57C 시험장이 출발 전 순정 사양을 한 번 더 초기화해 같은 입력에서도 다른 경로를 따랐다. 배포본의 출발 절차와 58B 운전 입력으로 기준을 다시 만들자 60,189틱에 정상 완주했다. 물리나 무충돌 기준은 바꾸지 않았다.

| 혼합 레이스 출발 후 | 전체 조합을 마친 뒤 새로고침 |
| --- | --- |
| ![보닛 시점으로 8대 혼합 GP를 달리는 장면](images/drive/1.84.1/chain-gpu-race-drive.jpg) | ![무충돌 트로피 90개를 모두 채운 진열장](images/drive/1.84.1/laps-gpu.jpg) |

<a id="performance"></a>

## 심야 실시간 성능

macOS arm64, Apple M3 Max, Chrome 159, 1440×900, 배율 1, 시드 71. 음향, 지도, 자세한 코너 안내와 적응형 해상도를 켰다. 8대 혼합 레이스는 5랩 설정, 산길은 전체 Classic이다. 운전석에서는 세 서킷과 산길 양방향을, 추적 시점에서는 [57C](data/drive/57c)에서 가장 많은 그리기 호출이 필요했던 남쪽과 다운힐을 검사했다.

가상 표준 게임패드의 축과 페달을 매 프레임 갱신했다. 운전석은 `V` 두 번으로 전환했다. 추적 시점의 산길은 화면에 표시된 `W`로 출발했다. 첫 시도에서 입력 전에 소리 활성화를 기다려 0틱에 머문 실행은 제외했다. 출발 입력을 보낸 뒤 두 렌더러의 예비 주행부터 다시 확인했다.

디버거를 끄고 경기 시작 뒤 360틱을 준비한 다음 60초와 7,200틱을 모두 채웠다. 실제 브라우저 프레임 간격과 활성 음원 수, 해상도 배율을 기록했다. 각 프레임에서 네이티브 API와 렌더러 집계 중 큰 값을 사용했다. [운전석 표본](data/drive/62a/timing) · [추적 표본](data/drive/62a/chase) · [공개본 비교](data/drive/62a/published/timing)

각 칸은 **프레임 간격 p95(ms) / p99(ms) / 프레임당 최대 호출 수** 순이다. 기준은 17ms / 33.4ms / 100콜이다.

| 시점 | 주행 | WebGPU | WebGL2 |
| --- | --- | ---: | ---: |
| 운전석 | GP 8대 | 16.7 / 16.8 / 66 | 16.7 / 16.8 / 66 |
| 운전석 | 북쪽 8대 | 16.8 / 16.8 / 64 | 16.7 / 16.8 / 64 |
| 운전석 | 남쪽 8대 | 16.7 / 16.8 / 84 | 16.7 / 16.8 / 84 |
| 운전석 | 다운힐 | 16.7 / 16.8 / 63 | 16.7 / 16.8 / 63 |
| 운전석 | 업힐 | 16.7 / 16.8 / 49 | 16.7 / 16.8 / 49 |
| 추적 | 남쪽 8대 | 16.7 / 16.8 / 97 | 16.7 / 16.8 / 97 |
| 추적 | 다운힐 | 16.8 / 16.8 / 76 | 16.8 / 16.8 / 76 |

후보 14건에서 50,414프레임과 100,828틱을 집계했다. 가장 긴 프레임 간격은 16.8ms였고, 해상도 배율은 100%, 활성 음원은 16개였다. 산길의 상대는 운전석에서 Civic Hatch, 추적 시점에서 Skycrest GT-32였다. 공개본 운전석 10건은 총 36,010프레임에서 p95와 p99가 각각 최대 16.8ms, 최대 84콜이었다.

| 남쪽 8대 · 추적 시점 | 다운힐 Classic · 운전석 |
| --- | --- |
| ![야간 남쪽 코스의 순위, 근접 차량, 지도와 코너 안내](images/drive/1.84.1/mix-south-8-gpu-60.jpg) | ![하루나산의 선행 차량, 주행 경로, 코너 안내와 실내 계기](images/drive/1.84.1/duel-down-gpu-60.jpg) |

오른쪽 화면에서 운전석과 하단 계기의 회전수는 4,931rpm과 4,918rpm이다. 운전석은 매 프레임, 산길 하단 계기는 50ms마다 갱신한다. [별도 재생](data/drive/62a/meters.json.gz)에서 시드 71의 같은 다운힐을 6초간 가속하고 마지막 0.2초에 좌회전했다. 두 렌더러의 20·60Hz 고정 재생에서 운전석 964프레임의 핸들·속도·회전수·기어와 하단 계기 484회 갱신값이 각각의 입력 시점과 일치했다.

20Hz에서는 매번 일치했다. 60Hz에서는 갱신 사이 최대 4틱(33.3ms) 전의 수치가 남았다. 578틱에 앞차와 접촉하면서 운전석은 75km/h, 하단은 102km/h를 두 프레임 동안 표시했고, 582틱에는 둘 다 76km/h였다. 회전수 차이는 최대 454rpm이었다. 이 접촉은 표시 지연을 확인한 별도 시험이며, 위의 무충돌 완주나 실시간 성능 표본에는 포함하지 않았다.

<a id="risks"></a>

## 판정과 남은 범위

**1.84.1을 통합 후보로 채택했다.** #203~225의 필수 조건을 확인했다. 위 시나리오에서 해결하지 못한 진행 차단, 데이터 유실, 오판정은 각각 0건이었다. Node 22와 26에서 `pnpm run verify`의 테스트 617건과 모듈 경계 검사를 통과했다. 헤드리스 실행과 MCP 표준 입출력 9건도 통과했다.

- 두 ZIP에서 `pnpm run check:names`의 허용 목록 밖 표기는 0건이었다. 묶음의 이전 저장 접두어 5곳은 시작 언어와 기존 데이터를 읽는 용도다. 원 저작권 문구, 과거 검증 기록과 엔진 회전수 표현은 보존했다.
- [기존 Pages 주소](drive-pages.md)는 404다. 새 주소로 즐겨찾기를 바꿔야 한다. 같은 Chrome 프로필의 같은 origin에서 데이터를 읽는다. 다른 사이트나 프로필로 옮길 때 영업과 트로피는 파일로 이전할 수 있다. 개인 기록·고스트와 대회 진행은 백업 대상에서 빠진다.
- 이 결과는 데스크톱 Chrome과 위 장비의 측정값이다. Safari, Firefox와 다른 기기의 프레임 간격, 사람이 느끼는 재미와 조작감은 평가하지 않았다. [미러 실험](drive-camera.md)은 예산을 넘겨 제외했고 후방 보기를 제공한다.
- [수동 배포](../.github/workflows/deploy-pages.yml)와 [수동 PR 검사](../.github/workflows/verify-pr.yml)를 유지한다. GitHub Release 추가, 별도 스토어 게시와 상업적 권리 검토는 이번 검사 범위 밖이다.

<a id="evidence"></a>

## 단계별 근거

[공통 기준](drive.md#criteria)과 [각 PR의 실제 결과](drive-results.md)를 함께 확인한다.

| 단계 | 이슈 | 확인할 자료 |
| --- | --- | --- |
| 51 | #203~204 | [추월과 분리 판정](../tests/battle-pass.test.ts) · [결승과 교대](../tests/battle.test.ts) |
| 52 | #205~206 | [배틀 대기](data/drive/52a) · [순위와 승점](data/drive/52b) |
| 53 | #207~208 | [계기 가림](drive-results.md#meters) · [감속과 방향](drive-results.md#corners) |
| 54 | #209~210 | [산길 양방향](drive-results.md#pass-map) · [서킷과 근접 차량](drive-results.md#circuit-map) |
| 55 | #211 | [네 가지 진입 경로와 도심 복귀](drive-results.md#title) |
| 56 | #212 | [18대와 표시명](drive-fleet.md) · [기존 기록](drive-results.md#fleet) |
| 57 | #213~215 | [스포츠](drive-results.md#sports) · [Legends](drive-results.md#pass-legends) · [혼합 편성](drive-results.md#mixed) |
| 58 | #216~217 | [무충돌 경계](drive-clean.md) · [트로피와 백업](drive-clean.md#save) |
| 59 | #218 | [진열장과 코스 선택](drive-clean.md#case) |
| 60 | #219~220 | [운전석과 후방 보기](drive-camera.md) · [18대 실내](data/drive/60b) |
| 61 | #221~224 | [이름·저장·공개 표기](drive-rename.md) · [배포와 복구](drive-pages.md) |
| 62 | #225 | [실행 자료](data/drive/62a) · [집계 코드](../dev/drive/candidate.py) |

<a id="replay"></a>

## 재현

### 보관 자료만 확인

저장소 루트에서 `pnpm install --frozen-lockfile`로 의존성을 설치한다. Python 3의 기본 모드에서 검사한다. 첫 명령은 파일별 해시, 저장과 경기, 90조합 및 프레임별 추가 계측을 확인한다. 다음 세 명령은 프레임 간격, 물리 시간과 호출 수를 원본에서 재집계한다.

```sh
python3 dev/drive/candidate.py
node --import tsx dev/drive/audit.ts docs/data/drive/62a/published/timing mix-gp-8 mix-north-8 mix-south-8 duel-down duel-up
node --import tsx dev/drive/audit.ts docs/data/drive/62a/timing mix-gp-8 mix-north-8 mix-south-8 duel-down duel-up
node --import tsx dev/drive/audit.ts docs/data/drive/62a/chase mix-south-8 duel-down
```

### ZIP에서 새로 주행

로컬 원본 폴더는 후보 `artifacts/drive/62a-final`, 공개본 `artifacts/drive/62a`다. Node 22.24.0, pnpm 12.30.1로 압축했다. Chrome 주행과 집계는 Node 26.15.1에서 실행했다. 기준 ZIP을 바꾸지 않도록 새 디렉터리를 지정한다. 출력에는 JPEG 화면, 120Hz 입력 원본과 gzip으로 압축한 JSON이 포함된다.

```sh
pnpm run verify
pnpm run package:release
export DRIVE_CANDIDATE=artifacts/drive/62a-new
python3 scripts/art-candidate.py "$DRIVE_CANDIDATE"
pnpm run check:names -- artifacts/drive-lets-drive-1.84.1.zip
export DRIVE_BUILD_DIR="$DRIVE_CANDIDATE/site"
DRIVE_VIEWS_DIR="$DRIVE_CANDIDATE/local" node --import tsx dev/drive/deployment.ts
DRIVE_VIEWS_DIR="$DRIVE_CANDIDATE/restore" node --import tsx dev/drive/restore-cars.ts
node --import tsx dev/drive/candidate-title.ts
node --import tsx dev/drive/candidate-start.ts
node --import tsx dev/drive/candidate-meters.ts
DRIVE_VIEWS_DIR="$DRIVE_CANDIDATE/solo" python3 dev/drive/routes.py solo
node --import tsx dev/drive/candidate-laps.ts
node --import tsx dev/drive/candidate-laps.ts --gl
node --import tsx dev/drive/candidate-inputs.ts
node --import tsx dev/drive/candidate-route.ts
node --import tsx dev/drive/candidate-route.ts --gl
node --import tsx dev/drive/candidate-budget.ts
node --import tsx dev/drive/candidate-budget.ts --chase
python3 dev/drive/candidate.py "$DRIVE_CANDIDATE"
node --import tsx dev/drive/audit.ts "$DRIVE_CANDIDATE/timing" mix-gp-8 mix-north-8 mix-south-8 duel-down duel-up
node --import tsx dev/drive/audit.ts "$DRIVE_CANDIDATE/chase" mix-south-8 duel-down
```

### 공개본과 비교

[공개본 재현 절차](drive-pages.md#공개-파일-재검사)에 따라 별도 작업 폴더의 `c729ffc`에서 1.84.0 ZIP을 준비한다. 1.84.1 검사 코드에서 `python3 dev/drive/compare-packages.py <공개본.zip> <후보.zip>`을 실행한다. `pnpm run check:pages`로 현재 공개 주소를 확인할 때는 `DRIVE_BUILD_DIR`을 **1.84.0 해제 폴더**로 바꾼다. 재배포하지 않는다.
