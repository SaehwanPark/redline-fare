# 운전하자운전 검증 기록

[1.84.1 통합 검증](drive-candidate.md) · [공통 기준](drive.md#criteria) · [1.67.1 기준선](haruna-candidate.md) · 각 항목의 직전 통과본과 별도로 비교한다. macOS arm64, Node 26.15.1, pnpm 12.30.1.

## 재현 환경

1. 검증할 행의 PR에서 최종 커밋을 선택하고 `pnpm install --frozen-lockfile`로 의존성을 맞춘다. 저장소의 기준선은 [1.67.1 후보 ZIP과 해시](haruna-candidate.md)다. 판정에 대한 이전 코드의 최소 상태열은 #203에 기록했다.
2. `pnpm run build` 후 `node --import tsx dev/mountain/duel.ts`로 배포 빌드의 실제 메뉴와 키 입력을 검사한다. `dev/drive`에서 개발용 빌드로 상태를 관찰하는 검사와 배포용 빌드를 여는 검사를 구분한다. [62A의 Chrome 검사](drive-candidate.md#replay)는 고정한 ZIP의 해제본을 연다. 게임의 120Hz 물리와 HUD를 사용하며 결승 상태를 주입한 화면은 실제 출발부터 완주한 결과와 구분한다. 개발용 연결은 배포본에 포함하지 않는다.
3. `node --import tsx dev/drive/verdict.ts`와 `node --import tsx dev/drive/wait.ts`로 GP와 하루나산 화면·안내 영역·깊이 검사를 통과한 차량 마스크를 저장한다. `node --import tsx dev/drive/regions.ts 51b 52a`는 FFmpeg로 프레임을 읽어 겹침을 계산한다. 51B의 우측 계기판이 보닛과 겹친 면적은 최대 4,130픽셀이다. 이 값은 53A에서 비교할 기존 패널 전체의 면적이며 속도 숫자만 측정한 값과 구분한다.
4. 52A의 `node --import tsx dev/drive/budget.ts`는 심야 GP와 산길에서 관전 중의 카메라·경관·양쪽 차량을 측정한다. 브라우저에서 플레이어의 완료 상태만 주입하고 AI가 달리는 동안 360틱을 준비한 뒤, 1440×900에서 실제 60초와 7,200틱을 모두 채운다. `artifacts/drive/budget`의 각 표본은 프레임 간격(ms), 물리 틱, 렌더러 통계와 네이티브 호출 중 큰 값 순이다. `node --import tsx dev/drive/audit.ts`는 [보관한 표본](data/drive/52a)을 다시 집계한다.

<a id="meters"></a>

### 속도와 회전수 비교

- 1.69.1 빌드 폴더를 `DRIVE_BUILD_DIR`로 지정해 `node --import tsx dev/drive/old-dials.ts`로 [기존 높이](data/drive/53a/baseline.json)를 측정한다. Chrome 159의 CSS 글꼴과 굵기에 맞춰 Canvas 2D의 숫자 100 잉크 높이를 구한다. 가로 중앙은 DOM Range의 숫자 영역으로 따로 계산한다.
- `node --import tsx dev/drive/dials.ts`는 네 환경 × 주간·심야 × Chrome 두 경로 × 3개 해상도를 검사한다. 도심은 면허 발급본과 시드 71, 나머지는 기본 차량에서 첫 가속 입력을 적용한다. 조명을 해당 시각으로 고정한다. 0/R, 99/N, 100/4, 400/D는 계기판에 주입한 표시 경계값이다. 내연기관 6,900RPM과 모터 14,600RPM, 벽 접촉 출력 제한도 화면 상태로 주입한다. 실제 최고속이나 변속 성능으로 해석하지 않는다. `node --import tsx dev/drive/shift.ts`로는 배포 빌드의 GP 2대 레이스 선두에서 W를 누른다. 같은 출발 직선에서 전동차의 D·모터 회전수와 V6 하이브리드·일반 전륜차의 1→2단 변속을 읽는다. Legends 솔로의 결승 600m 전 코너는 가속만으로 2단에 도달하지 못해 직선 조건에서 비교했다.
- `artifacts/drive/53a`에 400km/h 표시의 화면·영역·차량 마스크와 네 입력의 숫자 위치를 저장한다. [검사값](data/drive/53a/digits.json.gz)에 픽셀 수와 표시 영역도 남긴다. 3D 버퍼 해상도는 그대로 유지하고 계기판 높이를 뺀 영역에 카메라 종횡비를 맞춘다. `pnpm run test:browser:streets -- --drs`로 동적 해상도 전환 시 도심 4장면의 표시를 대조한다.
- `node --import tsx dev/drive/budget.ts --all --drive`에서 1440×900 심야 8대 GP와 하루나산 두 대의 AI 조작 주행, 시내 첫 호출 대기와 자유 연습 정지를 각각 60초씩 기록한다. `node --import tsx dev/drive/audit.ts docs/data/drive/53a race mountain city practice`로 보관한 표본을 확인한다.

<a id="corners"></a>

### 방향과 감속 확인

- 직전 1.70.0(`66c87d8`)과 같은 입력을 사용한다. `node --import tsx dev/drive/targets.ts --check`는 세 서킷과 산길 양방향의 경로를 따라 매 틱 t에서 27 + 13sin(t/460) + 5sin(t/115) m/s로 위치를 옮긴다. `node --import tsx dev/drive/guide-runs.ts --check`는 시드 71, 순정 전륜 해치백, Sport의 실제 120Hz 조작과 주행을 대조한다. 서킷 안내는 스포츠, 산길은 안전 주행이다. 두 파일을 이전 소스의 `dev/drive`에 복사하고 `--check`를 빼면 [고정 입력](data/drive/53b/targets.json)과 [AI 완주](data/drive/53b/runs.json)의 기준값이 나온다. 각 틱의 방향·권장 속도·거리·제동을 순서대로 해시하고 완주 검사에서는 페달·조향·차량 위치·진행 거리·속도도 비교한다.
- `node --import tsx dev/drive/guide-views.ts`는 양쪽 Chrome에서 Classic 출발 후 두 차를 다섯 단면 간격으로 배치한다. GP 182·264, 하루나산 하행 2225·2260, 상행 914·1750번 단면에 32·6m/s로 진입한 상태를 재현한다. GP 고갯마루의 보닛 시점은 수직 시선 입력 −0.19를 적용한다. 양방향의 좌우 연속 굽이와 낮·심야에서 안내의 가로 범위에 들어온 4~46단면 앞 도로 중심의 투영점과 선행차의 가시 픽셀을 대조한다. 끄기·다시 켜기·플레이어 결승 주입 뒤 HUD와 노면 화살표를 함께 확인한다. 화면과 차량 마스크는 `artifacts/drive/53b`에, [표시 위치와 교차 픽셀 수](data/drive/53b/guide.json.gz)는 압축한 JSON에 남긴다.
- `node --import tsx dev/duel/guide-ui.ts`와 `node --import tsx dev/mountain/advice.ts`는 메뉴의 선택과 N 전환, 이전 설정을 확인한다. `node --import tsx dev/drive/budget.ts --detail --drive --routes=race,mountain`으로 심야의 자세히 설정을 측정한다. `node --import tsx dev/drive/audit.ts docs/data/drive/53b race mountain`은 보관한 실시간 표본을 검산한다.

<a id="pass-map"></a>

### 하루나산 진행 지도 확인

- `pnpm exec vitest run tests/course-window.test.ts`는 양방향의 3,235단면씩에서 전방과 지나온 도로의 순서·방향·간격을 대조한다. 하행 단면 772·828은 평면 거리 21.96m, 고도 차 6.03m, 코스 거리 차 166.43m다. 저속에서 뒤쪽 단면은 전방 150m 밖에 있고 144km/h에서 범위에 들어온다. 진행 위치는 그대로다.
- `node --import tsx dev/drive/pass-map.ts`는 800×500·1440×900·1920×1080의 낮과 심야, 추적과 보닛을 분산한다. Classic 시드 71의 초기 후행 배치와 주행 시작 후 32m/s로 배치한 헤어핀(하행 2225·상행 914, 상대는 5단면 앞)을 쓴다. 시점과 조명은 검사에서 지정한다. 접촉 추월 상태열을 주입한 다음 실제 교대 150틱을 진행해 다음 배치를 확인한다. 지도를 끄고 40회 갱신한 뒤 그리기 횟수, 재접속 뒤 설정과 기존 도심 설정 원문을 대조한다.
- 같은 Chrome에서 별도 검증 시드 41001의 AI 입력으로 양방향 2,940m 주행 후 복구, 3종 연습의 출발과 결승, 왕복의 다운힐 완주와 자동 제동 후 업힐 첫 표시를 확인한다. [거리·방향과 지도 안 차량 픽셀](data/drive/54a/maps.json.gz), 화면과 마스크는 각각 저장소와 `artifacts/drive/54a`에 있다. `node --import tsx dev/mountain/duel.ts`와 `--rival`은 배포용 빌드에서 메뉴와 실제 조작을 재검사한다. `node --import tsx dev/drive/budget.ts --detail --drive --routes=mountain`으로 측정하고 `node --import tsx dev/drive/audit.ts docs/data/drive/54a mountain`으로 검산한다.

<a id="circuit-map"></a>

### 서킷 지도와 근접 차량 안내

- `node --import tsx dev/drive/map-laps.ts`는 GP·북쪽·남쪽에서 순정 FF, 시드 71로 각각 유효 2랩을 두 번 주행한다. 지도 켜기와 끄기의 120Hz 조작·위치·속도 해시, 랩과 섹터 시간, 최고 기록 원문, 고스트 바이트 해시가 같아야 한다. 출발선 양쪽에서 투영 방향과 경로를 확인하고 Arena·Karussell·Müllenbach 연습의 출발·결승 표식과 재시작 위치를 대조한다. [주행과 저장 표본](data/drive/54b/laps.json.gz)
- `node --import tsx dev/drive/map-grid.ts`는 8대 레이스 후미 출발과 경기 60틱에 연출한 코너 진입을 비교한다. 상세 안내, 32m/s, 양옆 2.45m에 상대 둘과 전방 다섯 대, 출발 문구와 무전이 동시에 보이는 조건이다. Chrome 두 경로의 주야간과 세 해상도에서 차체 마스크와 안내 영역, 지도 번호별 글자·배경 픽셀을 확인한다. [영역과 번호](data/drive/54b/grid.json.gz), 원본 화면은 `artifacts/drive/54b`에 보관한다.
- `DRIVE_VIEWS_DIR=artifacts/drive/54b/perf node --import tsx dev/drive/budget.ts --detail --drive --routes=race`로 심야 8대 경기를 측정한다. 저장 경로를 `54b/off/perf`로 바꾸고 `--no-map`으로 반복한다. `node --import tsx dev/drive/audit.ts docs/data/drive/54b race`와 같은 명령의 `54b/off`로 두 결과를 검산한다.

<a id="title"></a>

### 첫 화면과 도심 복귀

- `pnpm run build` 후 `node --import tsx dev/drive/title.ts`로 시드 20261219에서 [면허 3단계와 키보드·마우스·가상 표준 패드](data/drive/55a/entries.json.gz)를 각각 확인한다. 네 메뉴, 연습 출발, 설정·백업·제작 정보, 차고 복귀와 초점, 다음 시험이나 첫 호출을 대조한다. 발급 표본에는 500달러를 넣고 ff_exec(180달러)와 서스펜션(110달러)을 구입해 잔액과 부품을 비교한다.
- `pnpm run test:browser:license -- --full`과 `pnpm run test:browser:license-mouse`는 시험부터 첫 운송 정산까지 50ms 입력을 재생한다. `test:browser:first`는 첫 호출 기한보다 오래 기다린 뒤 출발한다. `pnpm run test:journeys`로 구매 전후 파일을 만든다. `test:browser:languages`, `test:browser:backups`, `test:browser:settings`, `test:browser:idle`은 언어, 저장과 복구, 설정, 동작 줄이기를 확인한다.
- `node --import tsx dev/drive/title-views.ts`는 검사 전용 빌드에서 첫 화면 전용 카메라를 0초·21초에 고정하고 낮·심야를 지정한다. [두 언어와 세 크기의 메뉴 영역](data/drive/55a/title.json.gz), 원본과 차량 마스크는 `artifacts/drive/55a`에 남긴다. 실제 첫 화면은 퇴근길이다. `node --import tsx dev/drive/budget.ts --routes=title`에서 그 화면의 60초 동안 도심 물리 0틱을 확인한다. `node --import tsx dev/drive/audit.ts docs/data/drive/55a title`로 검산한다.

<a id="fleet"></a>

### 차량 이름과 1.74.0 기록 대조

- [차량 이름과 ID](drive-fleet.md)에서 모델을 확인한다. 1.74.0(`6d90353`)의 별도 작업 폴더에서 `pnpm install --frozen-lockfile`로 의존성을 준비한다. 1.75.0 PR의 `dev/drive/compat-laps.ts`만 같은 상대 경로에 복사한다. 1.75.0 폴더 아래 `artifacts/drive/56a`의 절대 경로를 `OUT`에 지정한다.
- 1.74.0에서 `node --import tsx dev/drive/compat-laps.ts "$OUT/reference"`, 1.75.0에서 `node --import tsx dev/drive/compat-laps.ts "$OUT/current" "$OUT/reference/comparison.json"`을 실행한다. 각 빌드의 시드 71, Sport, 순정 입력과 위치·속도를 120Hz마다 해시한다. 이름과 설명만 뺀 사양, 가격표·부품, 기록과 인코딩한 개인 고스트의 [해시와 판정 틱](data/drive/56a/comparison.json)을 대조한다. 두 `samples.json.gz`는 1,307,056바이트, SHA-256 `6e4adfb26a1d30e5e0bbc5d62414e38370f3bb0c9e2f9804ab58f189772f82da`였다.
- 1.75.0에서 `pnpm run build` 후 `node --import tsx dev/drive/restore-cars.ts`로 1.74.0의 실제 기록과 고스트를 각각 localStorage와 IndexedDB에 넣는다. GP의 이전 설정과 하루나산의 새 선택 기억을 구분한다. [한국어 WebGPU와 영어 WebGL2](data/drive/56a/restore.json.gz)에서 조회한 기록과 차량, 개인 고스트, 영업 저장 격리를 확인한다. 산길은 상대를 고른 뒤 다시 접속해 같은 ID가 선택되는지도 확인한다.
- `node --import tsx dev/competition/filter.ts`는 양쪽 언어와 렌더러에서 패드·키보드·마우스 전환, `node --import tsx dev/mountain/duel.ts`와 `--rival`은 배틀과 이어 달리기다. `node --import tsx dev/drive/fleet-views.ts`는 두 언어로 직접 편성한 두 쌍의 이름과 [48개 장면의 영역](data/drive/56a/views.json.gz), 기권 뒤 결과를 검사한다. 화면·마스크는 `artifacts/drive/56a`에 저장한다. `dev/drive/budget.ts --detail --drive --routes=race,mountain` 계측은 `node --import tsx dev/drive/audit.ts docs/data/drive/56a race mountain`으로 확인한다.

<a id="sports"></a>

### 스포츠의 서킷 기록

- `node --import tsx dev/drive/solo.ts`는 시드 71, 고정 Sport와 기본 보조로 출발한다. GP는 차마다 연속 5랩, 북쪽과 남쪽은 한 랩을 달린다. `artifacts/drive/57a`의 `<코스>-<차량>.f64.gz`는 120Hz의 가속·제동·조향 순서다. 동일 입력 재생에서 관문 틱, 위치·속도 해시, 구간·랩·개인 고스트를 대조한다. GP의 120km/h 이상 제동에서 속도가 30km/h 넘게 내려간 뒤 최저점보다 30km/h 빨라지는 첫 가속 틱까지 검사한다.
- `node --import tsx dev/drive/sports.ts`는 Chrome에서 각 차의 개인 최고를 새로 저장한 다음 다시 접속해 재생한다. 첫 다섯 조합은 연습을 마친 뒤 원래 기록이 같은지도 본다. 15개 메뉴와 재생 화면, 전조등이 올라온 Nexis NA-1의 GP 1,100틱 공통 화면 24장 및 마스크는 같은 폴더에 저장한다. `node --import tsx dev/drive/audit-solo.ts`로 [헤드리스 관문과 제동](data/drive/57a/solo.json.gz) 및 [Chrome 첫 랩](data/drive/57a/laps.json)의 결승 틱과 시간을 대조한다.
- `node --import tsx dev/drive/compat-laps.ts artifacts/drive/57a/regression docs/data/drive/56a/comparison.json`은 예전 26개 기록과 고스트를 재생성해 비교한다. `pnpm run circuit:cars -- --sports --check`는 같은 환경에서 5대의 메뉴 WebP를 대조한다. 첫 스포츠 선택 전에는 요청하지 않는다. `dev/drive/budget.ts --detail --drive --routes=sports`는 심야 GP 자유 주행에서 같은 사양 AI와 Skycrest GT-32를 출발시킨다. `node --import tsx dev/drive/audit.ts docs/data/drive/57a sports`로 60초씩의 간격과 호출을 다시 계산한다.

<a id="pass-legends"></a>

### Legends의 하루나산 기록

- `node --import tsx dev/drive/pass-legends.ts`는 검증 시드 41001에서 차량별 고정 사양으로 전 구간을 달린다. `artifacts/drive/57b`의 방향·차량별 F64 입력은 120Hz 가속·제동·조향이다. 재생 시 관문 순서, 통과 틱, 동력계·궤적과 개인 고스트를 대조한다. 출발은 양방향 10번 단면이다. 복귀와 연습은 별도 주행이다. [원본 수치](data/drive/57b/pass.json.gz)의 여유는 실제 방호벽 충돌면 양쪽과 차량 길이·폭·회전각을 적용한 사각형 사이의 수평 거리다.
- [지정 헤어핀](haruna.md#주행-방법)의 꼭짓점(다운힐 7,095.47m, 업힐 2,211.99m) 앞뒤 35m에서 매 틱 관측했다. 접지 신호와 실제 수직 하중은 별도로 검사한다. Volt ID-X의 다운힐은 619틱 중 22틱, Proto 919 Evolution은 661틱 중 51틱에 바퀴 하나 이상의 수직 하중이 0이었다. 후자는 이 중 8틱에 세 바퀴만 접지했다. 다른 9개 주행은 네 바퀴 접지다. 물리 계수는 유지했다.

| 차량 | 폭(m) | 방호벽 여유 하행 / 상행(m) | 각 출발(kWh) | 다운힐 결승 → 정차(kWh) | 업힐 결승(kWh) |
|---|---:|---:|---:|---:|---:|
| Flat Six GT2-R | 1.88 | 2.102 / 1.840 | — | — | — |
| Flat Six GT3-R | 1.90 | 2.074 / 1.810 | — | — | — |
| Volt ID-X | 2.35 | 1.646 / 1.497 | 165 | 157.424 → 157.514 | 155.389 |
| Apex One Hybrid | 2.01 | 1.941 / 1.688 | 8.4 | 6.256 → 6.301 | 4.449 |
| Proto 919 Evolution | 1.90 | 1.839 / 1.718 | 6 | 5.994 → 6.000 | 6.000 |

- `node --import tsx dev/drive/pass-views.ts --solo`는 Chrome의 게임 시드 71에서 같은 운전자(41001)로 [개인 최고 저장·재접속](data/drive/57b/solo.json.gz) 후 헤어핀 재생과 복귀를 확인한다. 10개 편도의 추적·보닛 화면과 다운힐 7,070m의 Proto 919 Evolution 24개 공통 화면은 같은 폴더에 남긴다. `--trip`은 [전동·하이브리드의 왕복](data/drive/57b/trips.json.gz)에서 업힐 250m 재시작 후 첫 구간을 다시 달린다. 두 방향 모두 유효해야 왕복 슬롯을 쓴다. 새로고침 후 첫 구간은 0초이며 이전 왕복 최고만 남는다.
- `dev/drive/budget.ts --detail --drive --routes=legends`로 심야 다운힐 Proto 919 Evolution을 측정하고 `node --import tsx dev/drive/audit.ts docs/data/drive/57b legends`로 양쪽 렌더러를 대조한다.

<a id="mixed"></a>

### 18대 혼합 편성과 저장 복구

- [동급 기준](data/drive/57c/classes.json.gz)은 `node --import tsx dev/competition/classes.ts --archive`로 대조한다. 측정 소스는 `53a7b41`이다. `DRIVE_VIEWS_DIR=artifacts/drive/57c/calibration`을 내보내고 `python3 dev/competition/matrix.py --solo`를 실행한 뒤 같은 JS 명령에서 `--archive`를 뺀다. 세 코스에서 순정 Sport, 난이도 4단계와 시드 71·607·9001을 사용한다. 실제 경주와 같은 사양별 코너링·제동 자료를 적용해 Legends의 중앙값을 갱신하고 스포츠 5대를 추가했다. 일반차 8대의 중앙값은 이전과 같다. `node scripts/competition-grids.mjs`는 [1.46.0의 468랩](competition-grids.md)과 두 기준표를 별도로 재검산한다. 현재 216개 조건 중 GP Rookie를 제외한 Volt ID-X와 Proto 919 Evolution의 22조건은 ±5% 안에 다른 차가 없어 같은 차종을 배정한다.
- 위 환경 변수를 해제한 뒤 `python3 dev/drive/routes.py solo`를 실행하고 마지막 인자를 `same`, `mixed`, `grids`로 바꿔 반복한다. 시드 71의 120Hz 조작을 같은 조건에서 재생해 차량·관문·궤적·기록 또는 승패와 순위를 대조한다. 두 배틀은 전 구간 Classic의 선행·후행이다. 혼합은 스포츠 5대와 Legends 5대의 25쌍에서 플레이어 차량도 서로 바꾼다. `artifacts/drive/57c`에 원본 입력과 결과가 남는다. `python3 dev/drive/aggregate.py --save`는 원본 입력 해시를 확인한 뒤 [집계 자료](data/drive/57c/field.json.gz)를 갱신한다. `--save`를 빼면 보관한 결과를 재검산한다.
- 솔로 90회의 관문 19,422개, 배틀 680회의 두 차량 관문 293,488개를 재생했다. 같은 차종에서는 180회 모두 교대했다. 혼합은 후행의 유효 추월 선착 108회와 교대 392회다. 집계 과정에서 산길 결승 뒤 첫 관문을 다시 세던 검증 코드의 종료 조건을 고쳐 양방향 36회를 다시 측정했다.
- 자유 편성은 Pro, 정지 출발, 후미의 Skycrest GT-32와 [참가 순서](../dev/drive/mixed-fields.ts)대로 편성한 상대 1·3·5·7대다. 2·4·6대는 1랩, 8대는 5랩을 달린다. 6랩은 시작 전에 거절한다. 매 틱 잔량을 출력·회생·손실과 대조하고, 각 차량의 코스상 위치에서 출발·결승 시각을 별도로 계산해 순위를 확인한다. 60대가 156랩을 달렸다. 8대 경기의 마지막 선을 지날 때 각 차의 잔량은 다음과 같다.

| 5랩 직후 (kWh) | Proto 919 Evolution | Apex One Hybrid | Volt ID-X |
| --- | ---: | ---: | ---: |
| GP | 5.9708 | 1.4937 | 139.2615 |
| 북쪽 | 6.0000 | 0.7500 | 77.3664 |
| 남쪽 | 6.0000 | 0.8988 | 140.6942 |

- `node --import tsx dev/drive/mixed-views.ts`는 산길·서킷 배틀과 GP 8대의 선택·재접속·출발을 확인한다. [36개 출발 화면의 수치](data/drive/57c/views.json.gz)와 `artifacts/drive/57c/views`의 JPEG·차량 마스크를 대조한다. 배포 빌드에서 `node --import tsx dev/competition/filter.ts`로 한국어·영어와 키보드·마우스·패드 전환을 확인한다.
- `f43f9ea`를 별도로 풀고 의존성을 설치한 뒤 해당 디렉터리에 이 버전의 `dev/drive/old-events.ts`만 같은 경로로 복사한다. 거기서 `node --import tsx dev/drive/old-events.ts old-events.json`으로 생성한 [1.77.0 표본](data/drive/57c/old-events.json)은 고정 입력으로 만든 저장 예제다. 현재 버전에서 `node --import tsx dev/drive/restore-events.ts`로 양쪽 Chrome의 챔피언십 2차전·첫 라이벌 승리와 다음 상대 해금·산길 1–0 재개, [실제 출전 차](data/drive/57c/restore.json)와 세 원본 문자열을 대조한다.
- `routes=$(printf 'mix-%s\n' {gp,north,south}-{2,4,6,8} | paste -sd, -)`로 경로를 정한다. `DRIVE_VIEWS_DIR=artifacts/drive/57c/perf node --import tsx dev/drive/budget.ts --drive --detail --routes="$routes"`는 심야 1440×900, 지도·상세 안내와 음향을 켠 상태에서 각 60초를 측정한다. `node --import tsx dev/drive/audit.ts docs/data/drive/57c mix-{gp,north,south}-{2,4,6,8}`로 저장한 24개 표본을 대조한다. `--routes=duel-gp,duel-north,duel-south,duel-down,duel-up`은 Proto 919 Evolution 후행과 Skycrest GT-32 선행의 전 구간 Classic이다. `57c/duels` 하위 폴더에 저장하고 `audit.ts`에 `docs/data/drive/57c/duels duel-{gp,north,south,down,up}`을 전달한다.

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

## 54A · #209 · 1.72.0

1.71.0(898d416) 대비 [시드 71·41001 지도 검사](#pass-map)에서 하행·상행 6,470단면의 방향과 3종 연습 12회, 교대·복구·왕복 10건의 첫 갱신이 일치했다. 보닛 시점에서 위치 보정 뒤 48장면의 차량 겹침 0px, 끄기 후 갱신당 그리기 0회, 도심 내비게이션 설정 유지. 계약 37건, Chrome 159 심야 산길 1440×900 각 60초에서 p95 16.7~16.8ms, p99 16.8ms, 최대 74콜, 초기 15.02MiB 통과.

## 54B · #210 · 1.73.0

1.72.0(abaa920)에서 확장한 [세 코스 지도 검사](#circuit-map)에서 각 2랩씩 322,823틱의 입력·위치·시간·저장과 고스트가 표시 전후 일치했다. 세 구간 재시작, 고스트 2,711회 표시, 72장면의 상대 번호 504개와 차량 겹침 0px, 계약 109건 통과. Chrome 159 심야 8대 레이스 1440×900 각 60초에서 켜기 p95 16.7ms, 끄기 16.7~16.8ms, 양쪽 p99 16.8ms, 최대 77콜. 초기 15.02MiB.

## 55A · #211 · 1.74.0

1.73.0(e13b3b3) 대비 [시드 20261219의 첫 화면과 도심](#title) 18개 경로의 진입·복귀 및 시험 분기 일치. 48장면의 차량 겹침 0px. 키보드 4회 모두 시험 입력 267.5초 후 첫 호출과 정산 일치, 마우스 두 경로 100점씩·첫 운임 147달러, 구매 잔액 210달러. 계약 49건, Chrome 159 첫 화면 시드 71 각 60초에 물리 0틱, p95·p99 16.8ms, 최대 82콜, 초기 15.03MiB 통과.

## 56A · #212 · 1.75.0

1.74.0(6d90353)과 [기존 13대씩의 선택·기록](#fleet)을 비교했다. 18개 ID와 사양·도심 가격·부품 일치, 26회 1,057,630틱의 입력·궤적·기록·고스트 일치, 이전 기록 조회 52건·차량 전환 12건·표시 48장면·계약 107건 통과. Chrome 159 심야 8대 서킷과 산길 배틀 각 60초 p95 16.7~16.8ms, p99 16.8ms, 최대 77·74콜, 초기 15.03MiB.

## 57A · #213 · 1.76.0

1.75.0(3958d58) 대비 [스포츠 주행](#sports) 시드 71의 15조합 35랩·1,254,052틱을 재생해 관문 5,325건과 저장 일치. GP 5대 연속 5랩에서 158.0~182.8km/h 제동 뒤 각 30km/h 이상 재가속. Chrome 159 재접속 15회·연습 5회·기존 26개 기록·계약 55건 통과, 주행 39장면 차체 겹침 0px. 심야 GP 동급 AI와 양쪽 렌더러 60초씩 p95 16.7ms, p99 16.8ms, 최대 72콜. 번들 15.19MiB, 미리보기 166,148바이트 지연 로딩.

## 57B · #214 · 1.77.0

1.76.0(7dcd358) 대비 [양방향 Legends](#pass-legends) 시드 41001의 10회 432,113틱·관문 2,090건과 고스트 재생 일치. 헤어핀 여유 ≥1.497m, 3~4륜 접지. 복귀 호출 4,060회·연습 30회·왕복 3대와 재시작, Chrome 재접속 10회·차체 겹침 없는 주행 44장면·기존 26개 기록·계약 62건 통과. 심야 하행 60초씩 Chrome 159 두 경로 p95 16.7ms, p99 16.8ms, 최대 73콜, 번들 15.19MiB.

## 57C · #215 · 1.78.0

1.77.0(f43f9ea) 대비 [혼합 편성 검사](#mixed) 시드 71에서 솔로 90회, 동일 차종 배틀 180회·혼합 500회, 레이스 12회 총 41,261,782틱 재생 일치. 1.74.0의 26개 기록·고스트 및 1.77.0의 대회 3종 복원, 36장면 계기·안내와 차량 교차 0px. Chrome 159 심야 1440×900 두 렌더러 각 60초 34조건의 p95 16.7~16.8ms, p99 16.8ms, 레이스 최대 97콜·배틀 76콜. 전체 계약 546건과 경계 검사 통과, 초기 15.19MiB.

## 58A · #216 · 1.78.1

[접촉 경계와 재현](drive-clean.md) · 시드 71, `python3 dev/drive/audit-clean.py`로 1.78.0 대비 90조합 4,488,840틱 일치, 접촉 10종·보조 저속·배틀 3승 3패 4교대·8대 GP 6위 5랩 및 대기 양쪽 일치, 섹터·조기 승리 제외. `pnpm run test:contacts`, 1.74.0 기록·고스트 26건, 관련 계약 227개 통과. [Chrome 실측](data/drive/58a) 심야 각 60초 12조건 p95·p99 최대 16.8ms, 최대 77콜, 초기 15.19MiB.

## 58B · #217 · 1.79.0

[저장과 복원](drive-clean.md#save) · `node --import tsx dev/drive/audit-trophies.ts`로 1.78.1 판정과 시드 71·산길 41001의 Chrome 양쪽 각 90칸(8,978,020틱), 새로고침·중복·2탭·17칸 중단 후 재시도·손상·백업 1~3·왕복·5랩·실패 안내 12장면 확인. 전체 564개 통과. [심야 60초 6조건](data/drive/58b) p95·p99 최대 16.8ms·77콜·초기 15.20MiB. WebGL2 27,513틱의 50ms 1회는 저장·고스트 분리 12회에서 미재현.

## 59A · #218 · 1.80.0

[진열장과 주행 표시](drive-clean.md#case) · `node --import tsx dev/drive/audit-case.ts`로 1.79.0 대비 시드 71·산길 41001의 30회 완주 틱·시간, 양쪽 각 90칸 설정과 취소, 한영·세 입력·4단계 수집 48건, 2탭 복원, 첫 화면·주행 96장면 확인. 1,151틱 벽 접촉 후 주행 유지, GP 두 랩 첫 획득 효과 1회. 전체 568개 통과. [60초 8조건](data/drive/59a) p95·p99 최대 16.8ms·82콜·초기 15.22MiB.

## 60A · #219 · 1.81.0

[대표 차량 운전석](drive-camera.md) · 1.80.0 대비 시드 71·41001, `dev/drive/{view-controls,cabin-views,earn,budget}.ts`로 Chrome 159 양쪽 420장면(세 해상도·주야간·두 언어·세 시점), 운전석 300장면의 전방 중앙 가림·계기와 핸들 오차·근접면 교차 0, 도심 618틱·GP 1585/1350틱·산길 2023/1637틱 충격과 복구, 시점 60회·재접속·저장 거부·실내 요청 실패, 완주 30건 1,443,586틱의 기록 일치, 심야 8조건 각 60초 p95/p99 최대 16.8/16.8ms·최대 77콜(정지 화면 87콜) 통과. `artifacts/drive/60a`와 [계측값](data/drive/60a), `node --import tsx dev/drive/audit-cabin.ts`에서 재검사한다.

## 60B · #220 · 1.82.0

[18대 실내와 후방 보기](drive-camera.md) · 1.81.0 대비 시드 71·41001, Chrome 159 양쪽에서 실내 216·시야각 72·주행 420·안내 72·후방 72장면과 교체 260회, 앞유리 중앙 가림·계기 오차·반복 자원 증가 0. 미러는 최대 142콜로 제외했다. 심야 60초 전방 8조건 최대 82콜·후방 6조건 최대 72콜·p95와 p99 최대 16.8ms. `artifacts/drive/60b`와 [계측값](data/drive/60b), `node --import tsx dev/drive/audit-interiors.ts`로 구성과 표본을 확인한다.

## 61A · #221 · docs

[이름·저장·전환 전 자료](drive-rename.md) · 1.82.0 `6e9c96a`의 2,806개 추적 경로(숨김 14개)와 1.67.1 공개·1.82.0 QA 파일 84·86개를 조사해 [519개 경로와 양쪽 14개씩](data/drive/61a/inventory.json.gz)을 분류했다. 첫 화면과 소개에서 세 지역과 연습 구분, 저장 세 세대·시드 71 개인 고스트 26쌍과 기존 ZIP·설정 보관, 두 주소의 3개 경로 200/404 확인. 문서와 표본만 변경했다.

## 61B · #222 · 1.83.0

[저장·패키지 전환](drive-rename.md) · 1.82.0 대비 `acfabdc`, Chrome 159 시드 71, `tests/storage-transfer.test.ts`의 세 저장 세대·중단 14지점과 `dev/drive/transfer-db.ts`의 고장·격리 12조건, 양쪽 렌더러에서 26대·코스 조합의 기록과 바이트 52건, 대회 6건 일치. 3해상도의 백업 선택과 1.82.0·1.67.1 복귀 시 면허·차고·117달러, 트로피 3개·0개를 각각 확인했다. `artifacts/drive/61b`와 [검사값](data/drive/61b), `pnpm run check:names`로 재검사한다.

## 61C · #223 · 1.84.0

[제품 표기와 전환 사전 검사](drive-rename.md) · 1.83.0 대비 `b622caf`, 시드 71·20261219. Chrome 159 양쪽의 한영·3해상도·주야간 48장면에서 차체·메뉴 겹침 0, 입력 18건, 대기 12장·결과 24장의 안내와 접근성 이름, 백업 오류·크레딧과 저작권 원문, 로컬 두 경로에서 루트와 88개 파일·고스트·연습 직접 링크를 확인했다. `artifacts/drive/61c`와 [비교 자료](data/drive/61c), `node --import tsx dev/drive/deployment.ts`로 대조한다.

## 61D · #224 · docs

[공개 주소와 복구](drive-pages.md) · `c729ffc` 1.84.0, [단일 수동 배포](https://github.com/SaehwanPark/drive-lets-drive/actions/runs/51905203747). 저장소 ID와 `main`·태그·릴리스·247개 번호, 새 복제와 기존 원격 두 곳, 옛 Pages 404와 새 200, 동일 origin과 ZIP 88파일을 확인했다. 시드 71, Chrome 159 두 렌더러·두 언어, 첫 방문과 1.82.0 저장에서 네 메뉴·직접 링크·고스트·복구를 확인했다. `pnpm run check:pages`와 `dev/drive/deployment.ts`, `artifacts/drive/61d`와 [대조표](data/drive/61d)에서 재검사한다.

## 62A · #225 · 1.84.1

[1.84.1 통합 후보](drive-candidate.md) · `a6af6ff` ZIP 88파일과 Chrome 159 응답 일치. 시드 20261219와 71, 산길 검증 전용 41001에서 WebGPU·WebGL2 각각 트로피 90/90, 이전 기록·고스트 총 52건을 확인했다. 자동·파일 복원부터 차고·운송·연습, 8대 GP 7위와 산길 추월 승리(대기 끔 다운힐 40,385틱, 켬 업힐 40,960틱), 재접속까지 일치했다. 심야 14건의 p95·p99는 각각 최대 16.8ms, 최대 97콜이었다. `python3 dev/drive/candidate.py`로 [저장 자료](data/drive/62a)를 대조한다. 공개본은 1.84.0을 유지했다.
