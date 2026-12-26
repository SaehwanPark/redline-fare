# Phase 5 · Chrome에서 첫 운행과 복귀

[플레이](https://saehwanpark.github.io/drive-lets-drive/) · [개발 기록](https://github.com/SaehwanPark/drive-lets-drive/issues/6) · [로드맵](roadmap.md) · [v1.0.0 검증 기록](validation-1.0.0.md) · [거리와 주행 화면 비교](phase-4.md)

데스크톱 Chrome의 WebGPU와 WebGL2 폴백을 확인한다. **사람 주행 평가는 비동기·선택 사항이다.** 자동화로 확인한 화면, 입력과 정산을 기록하고 주관적 재미와 조작감은 미판정으로 둔다. 다른 브라우저와 itch.io 배포는 별도 검토한다.

1.18.0부터 신규 운전자는 [기능 시험과 도로주행](driving-center.md)을 통과한 뒤 첫 호출을 받는다. 유효한 이전 기록은 기취득자로 이어진다. 아래 버전은 해당 작업이 들어간 시점이다. 타이틀·호출·길 안내·일시정지 화면은 v1.0.0 압축 해제본에서 다시 촬영했다.

## 첫 운행 · v0.9.0

| 첫 화면 | 호출 수락 |
| --- | --- |
| [![브로드 스트리트와 저장 차량](images/phase-5/menu.webp)](images/phase-5/menu.webp) | [![호출 카드에 승객과 경로, 금액, 남은 시간이 표시된다](images/phase-5/offer.webp)](images/phase-5/offer.webp) |
| **Start shift** 또는 `Enter`로 운행을 시작한다. `G`로 차고를 열어도 호출 시간이 줄지 않는다. | `F` 또는 **Accept**로 수락한다. 첫 화면에서도 `F`로 곧바로 수락할 수 있다. |

| 픽업 경로 | 승차 |
| --- | --- |
| [![다음 회전과 조작 키, 오른쪽 승객 카드](images/phase-5/directions.webp)](images/phase-5/directions.webp) | [![정차 후 출발 키가 보이는 승차 지점](images/phase-5/waiting.webp)](images/phase-5/waiting.webp) |
| `W` 가속, `A`와 `D` 조향, `S` 제동. 왼쪽 상단은 다음 회전까지의 거리, 오른쪽은 목적지까지의 거리다. | 파란 표식에 도로와 같은 방향으로 시속 30km 이하로 들어간다. 차가 스스로 정렬한 뒤 `W`로 출발하거나 대기가 끝날 때까지 기다린다. |

| 하차 | 정산 |
| --- | --- |
| [![하차 직전 감속 안내와 승객 만족도](images/phase-5/to_dropoff.webp)](images/phase-5/to_dropoff.webp) | [![수리비 차감 내역과 지갑](images/phase-5/settled.webp)](images/phase-5/settled.webp) |
| 초록색 하차 구역도 같은 방법으로 접근한다. 우측에서 승객의 남은 시간·만족도와 반응을 확인한다. | 예시 주행에서는 기본 $133에서 수리비 $47을 뺀 $86을 받았다. `F`를 누르면 다음 운행을 시작한다. |

우측 상단의 **Quick controls**에서 모드·구동계·조작·맵을 선택한다. **Perf**를 누르면 노면과 가속도, 렌더링 통계를 확인할 수 있다. 미니맵 아래 시간을 클릭하거나 `L`을 누르면 시간대가 바뀐다. 미니 시티와 테스트 트랙의 바로 가기는 타이틀을 거치지 않는다.

### 재현 조건

[PR #14](https://github.com/SaehwanPark/drive-lets-drive/pull/14)에서 시드 20261219의 기본 호출과 순정 FF Compact로 확인했다. 그림은 Chrome 159.0.8154.108의 WebGPU 경로를 WebP로 변환한 것이다. 시간과 금액은 특정 입력의 결과다.

- `npm run test:browser:first`는 첫 화면에서 26초 이상 기다린다. 두 경로 모두 첫 25초짜리 제안은 시작 후에만 줄었고, 그 전에 음원 요청이나 게임 저장이 없었다. 120프레임의 타이틀 표본에서 최대 62드로우를 기록했다. 시스템의 모션 줄이기를 켠 화면은 750ms 간격으로 두 번 캡처해 픽셀이 일치했다.
- `npm run test:browser:rides`와 `-- --webgl2`는 실제 키 입력을 50ms씩 재생한다. 접근·정렬·만족도·정산 항목과 재접속을 확인한다. 자동 운전자는 정렬 중 이미 가속해 대기를 건너뛴다. 대기 중 출발 안내는 별도 재생에서 가속을 풀고 확인했다. 정산 비교용 키 순서는 바꾸지 않았다.
- 필라델피아 1260×540에서 경로별 16,414프레임, 최대 76드로우, 정산 $86 + $245 + $435 = $766이었다. 미니 시티 960×540에서는 경로별 6,336프레임, 최대 57드로우, 정산 $5 + $31 + $51 = $87이었고 필라델피아에 저장되지 않았다. 가속 재생은 실시간 성능의 기준으로 쓰지 않는다.
- `npm run test:browser -- chrome fallback`으로 차고·탭 간 저장 충돌·포인터 잠금 허용 및 거부를 확인했다. `npm run test:browser:visibility`로 네 시간대의 노면과 차체, 건물 밝기를 확인했다. 첫 조작 안내가 벽을 덮는 영역은 제외하고 y=158~210에서 같은 건물 벽을 측정했다.
- 1280×720에서 3D 해상도 100%와 80%를 비교했다. DPR 2에서 속도계의 CSS 기울임 변환을 쓰면 198×134 영역의 73픽셀이 최대 RGB 2단계 달랐다. 그림자를 끄고도 6픽셀에서 차이가 남았다. 글꼴 자체를 기울이는 방식으로 바꾸고 그림자를 다시 켰다. [비교용 캡처](../dev/browser/streets.ts)는 원본을 저장한 뒤 3D 배경과 반투명 카드 배경만 분리한다. DPR 1·2, 두 렌더러, 네 구역의 속도 숫자·안내판·미니맵 48쌍이 모두 일치했다.

지도 데이터 © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) · ODbL 1.0. 이미지의 게임 요소와 글꼴은 [에셋 목록](../ASSETS_LICENSE.md)에 기록했다.

<a id="settings"></a>

## 설정과 복귀 · v0.10.0

[PR #15](https://github.com/SaehwanPark/drive-lets-drive/pull/15)의 **Settings**는 타이틀과 일시정지에서 연다. 선택 즉시 바뀌고 **Reset**은 현재 탭만 초기화한다. `drive-lets-drive:settings:v1`은 이 기기의 브라우저에 저장하며, 진행 기록과 분리한다. 저장할 수 없을 때는 **Session only**가 표시된다.

| 화면 | 조작 |
| --- | --- |
| [![화면 해상도와 길 안내](images/phase-5/display.webp)](images/phase-5/display.webp) | [![조작 방식과 세 가지 감도](images/phase-5/controls.webp)](images/phase-5/controls.webp) |
| **Adaptive**는 부하에 따라 3D 해상도를 80~100%로 조절한다. **Performance**는 80%에 접지 그림자만 유지하고 **Quality**는 100%에 동적 그림자를 유지한다. | 키보드 조향과 복귀 속도, 마우스 조향, 시점 이동을 개별 조절한다. 기본값 100%는 기존 조작과 같다. |
| [![음소거와 다섯 가지 믹스 레벨](images/phase-5/audio.webp)](images/phase-5/audio.webp) | [![일시정지 후 계속 주행하거나 복귀](images/phase-5/pause.webp)](images/phase-5/pause.webp) |
| **Audio**에서 전체·엔진과 타이어·교통·안내와 효과·라디오를 조절한다. 음소거해도 각 슬라이더 값은 유지된다. | **Resume**으로 복귀한다. 일시정지에서 차고나 설정을 열었다 닫으면 정지 상태다. **Respawn**은 이번 운송을 끝내고 시작점으로 돌아간다. |

### Chrome 검사

`npm run test:browser:settings`는 로컬 빌드, `DRIVE_BUILD_DIR`의 압축 해제본 또는 `DRIVE_URL`의 공개 주소에서 실행한다. WebGPU와 WebGL2 모두 960×540에서 모션을 줄인 채 화질 우선 → 성능 우선 → 화질 우선으로 바꿨다. 3D 버퍼는 960×540 → 768×432 → 960×540, 네이티브 드로우 명령은 62 → 56 → 62였다. HUD는 960×540을 유지했다. 이 수치는 타이틀 장면의 측정값이다.

[테스트 트랙 비교](../dev/browser/steering.ts)는 가속 2.1초 뒤 왼쪽 조향 키를 누르거나 마우스를 185픽셀 왼쪽으로 옮겼다. 계기판의 횡가속도 절댓값을 읽었다. 두 렌더러에서 표시가 같았다.

| 조작 | 50%에서 50ms 후 | 150%에서 50ms 후 | 50%에서 350ms 후 | 150%에서 350ms 후 |
| --- | ---: | ---: | ---: | ---: |
| 키보드 | 0.09G | 0.16G | 0.69G | 0.69G |
| 마우스 | 0.05G | 0.17G | 0.25G | 0.74G |

브라우저를 다시 열었을 때 음량 0과 음소거, 입력과 해상도를 따로 복원했다. 라디오가 0일 때는 음소거를 풀어도 음원을 요청하지 않았다. 일시정지 중 설정과 차고를 오가도 속도가 유지됐고, 복귀 후 라디오가 이어졌다. 다른 출처의 iframe에서 잠금 해제, 클릭 복귀와 키보드 전환을 확인했다. 오디오 전용 임시 검사에서는 3D 캔버스가 없어 로딩 문구가 버튼을 가리던 문제를 수정하고 16음원 상한과 정지 시 무음을 다시 검사했다.

입력 리플레이의 기존 v1 자료는 그대로 읽는다. 기본값에서 벗어난 키보드 응답은 변화 시점에 `keyboardResponse`로 기록한다. [재생 계약](../tests/simulation.test.ts)에서 조향키를 누르는 중에 감도를 바꾸고 최종 차량 위치를 대조한다.

<a id="backups"></a>

## 진행 기록 옮기기 · v0.11.0

[PR #16](https://github.com/SaehwanPark/drive-lets-drive/pull/16)에서 필라델피아 타이틀과 일시정지에 **Backups**를 추가했다.

1. **Download backup**으로 이 탭의 기록을 내려받는다. 수입과 잔액, 완료·평가 횟수와 별점 합계, 차량·부품과 현재 선택 차량을 포함한다. 1.18.0부터는 면허 진행 단계도 포함한다. 1.79.0부터는 [무충돌 완주 트로피](drive-clean.md#save)도 포함하며 복원할 때 기존 트로피와 합친다. 이전 버전 파일은 트로피를 변경하지 않는다. 기기 설정과 진행 중인 운행은 포함하지 않는다.
2. 다른 기기에서 **Choose file**로 JSON을 연다. 두 기록을 비교한다. **Cancel**이나 Esc로 닫으면 현재 운행과 저장값을 유지한다.
3. **Replace progress**를 누르면 기록을 교체하고 새 차량이 시작점에 선다. 일시정지 중에 복원했다면 창을 닫고 **Resume**을 누른다. **Review previous**로 직전에 교체한 로컬 기록 한 개를 확인하고 같은 방법으로 되돌릴 수 있다.

| 저장 전 비교 | 복원 후 확인 |
| --- | --- |
| [![두 차의 잔액과 운송 기록 비교](images/phase-5/backup-compare.webp)](images/phase-5/backup-compare.webp) | [![복원한 차량과 이전 기록 확인 버튼](images/phase-5/backup-restored.webp)](images/phase-5/backup-restored.webp) |

운전하자운전은 [이전 두 세대의 저장](drive-rename.md)을 복사한다. 진행 기록(`drive-lets-drive:progression:v1`), 직전 기록(`:previous`), 손상된 원본(`:recovery`), 설정을 각각 처리한다. 정상인 새 값이 우선이고, 손상된 기본 키를 보존할 때는 `:repair`를 쓴다. 예전 타이틀의 버전 1 백업도 불러올 수 있다.

[파일 검사](../src/shared/save-backup.ts)는 완주 식별자를 포함하는 버전 3부터 6MiB로 크기를 제한하고, 차량·부품·금액·평점 형식과 버전을 확인한다. SHA-256은 정규화한 내용의 변경을 감지한다. 작성자를 인증하지는 않는다. 진행 기록만 담은 JSON은 체크섬이 없다고 안내하고, 평점이 없던 시절의 기록은 평가 0건으로 읽는다. HTTPS 또는 localhost에서 이용한다.

[저장소](../src/progression-store.ts)는 교체 직전에 현재 값을 다시 읽는다. 다른 탭이 기록을 변경했으면 이 탭의 내용을 먼저 내려받고 새로고침한다. 공간이나 사이트 권한 문제로 실패하면 도심 기록을 교체하지 않는다. 이미 합쳐진 트로피는 유지하며 같은 파일을 다시 선택해 이어서 복원할 수 있다. 기존 기록을 읽지 못한 경우 다음에 저장할 때 `:recovery`에 원문을 보관한다. 정상적인 직전 저장본은 `:previous`에 남는다. 두 사본 모두 브라우저의 사이트 데이터를 지우면 사라진다.

### Chrome 검사

`npm run test:journeys` 후 `npm run test:browser:backups`를 실행한다. 두 렌더러에서 20회 운송한 기록을 실제로 내려받고 1,321바이트 파일을 다시 열었다. 잔액 $27, 누적 수입 $2,017, 차량 2대, 비활성 차량의 터보, 별점 합계 37.5와 재접속 뒤의 저장값까지 대조했다. 손상 JSON, 숫자 변경, 다른 버전, 중복 차종, 용량 초과를 각각 거부했다. 교체 취소, 주행 중 일시정지와 복원, 직전 기록 복원, 저장 공간 부족, 다른 탭의 변경, 읽을 수 없는 원본 보관과 기기 설정 유지를 확인했다.

<a id="credits"></a>

## 출처와 배포 파일 · v0.12.0

[PR #17](https://github.com/SaehwanPark/drive-lets-drive/pull/17)에서 타이틀이나 `P` 화면의 **Credits**로 들어가 배포한 자료를 확인할 수 있게 했다. **Overview**는 제작자, [지도](https://www.openstreetmap.org/copyright)와 Figtree, **Assets**는 [매니페스트](../assets-manifest.json)의 에셋 25개, **Software**는 게임과 배포 코드의 고지문을 표시한다. 라이선스 원문은 선택할 때만 읽고 **Download**로 내려받는다. **Download map**은 이 버전에 들어간 [필라델피아 데이터](../src/data/generated/philly-pack.json)를 제공한다.

| 제작자와 지도 | 에셋별 출처 | 소프트웨어 고지 |
| --- | --- | --- |
| [![크레딧 첫 화면](images/phase-5/credits-overview.webp)](images/phase-5/credits-overview.webp) | [![매니페스트와 에셋별 정보](images/phase-5/credits-assets.webp)](images/phase-5/credits-assets.webp) | [![Rapier의 Apache 2.0 원문](images/phase-5/credits-license.webp)](images/phase-5/credits-license.webp) |

- `npm run licenses:generate`로 [에셋별 고지](../ASSETS_LICENSE.md)를 만든다. 빌드는 [등록 정보와 패키지 라이선스](../scripts/generate-licenses.mjs)를 대조하고 Vite의 모듈 선로딩 코드에 대한 고지도 포함한다.
- [프로덕션 모듈 검사](../scripts/shipping.ts)는 출력 모듈 ID를 확인한다. `npm run check:boundaries -- --dist=경로`로 압축을 푼 디렉터리에서 개발 도구와 브리지 표식, 공유 메모리 사용, 전체 크기를 다시 검사할 수 있다.
- `npm run package:qa`는 [ZIP 검사](../scripts/package-qa.py)에서 등록된 미디어와 지도, 각 패키지의 라이선스를 원본과 대조하고 상대 경로로 참조되는 스크립트와 스타일만 포함한다. `DRIVE_BUILD_DIR=경로 npm run test:browser:credits`는 [브라우저에서 실제로 내려받은 파일](../dev/browser/credits.ts)을 대조한다.

기존 고정 파일 목록은 새 라디오 파일을 거부했다. 수정 후 19개 파일을 두 차례 같은 해시로 압축했다. v0.12.0 기준 4,080,598바이트다. 압축 해제본을 Chrome 양 경로에서 열어 지도, 목록, 매니페스트, Figtree와 소프트웨어 고지 6건을 확인했다. 800×480에서 960×540으로 창 크기를 바꿔 가며 키보드와 클릭 복귀를 확인했다.

별도 사본에 고지 누락, 원문·음원·지도 변경, 불필요한 JS, 개발용 TS, HTML의 루트 기준 절대 경로, 번들의 브리지 코드를 각각 넣어 거부를 확인했다. 개발용 식별 문자열 없이 문서 제목만 바꾸는 모듈도 `dev/`에서 가져오면 Vite가 배포를 거부했다.

<a id="idle"></a>

## 정지 화면과 복귀 · v0.12.1

[PR #18](https://github.com/SaehwanPark/drive-lets-drive/pull/18)에서 일시정지·메뉴와 동작을 줄인 타이틀은 화면을 유지한 채 다음 3D 프레임 요청을 중단한다. 캔버스 크기, 그래픽·길 안내, 차량 변경이나 복원 때는 다시 그린다. 복귀 시 타임스탬프를 갱신하고 대기 시간을 120Hz 물리나 DRS에 누적하지 않는다. 일반 타이틀의 교통과 카메라는 계속 움직인다.

[Chrome 검사](../dev/browser/idle.ts)는 먼저 각 상태에서 브라우저 표시 주기 6개를 보낸 뒤, 다음 주기 동안 실제로 제출한 그리기 명령의 합계를 센다. 창 크기는 960×540, DPR 1이다. v0.12.0 압축 해제본에는 `DRIVE_BUILD_DIR=경로 npm run test:browser:idle -- --baseline`, 수정본에는 `npm run test:browser:idle`을 사용했다.

| 상태 | 표시 주기 | 이전 WebGPU / WebGL2 | 수정 후 WebGPU / WebGL2 |
| --- | ---: | ---: | ---: |
| 동작을 줄인 타이틀 | 120 | 7,440 / 7,440 | 0 / 0 |
| 크레딧 | 60 | 3,660 / 3,660 | 0 / 0 |
| 주행 중 일시정지 | 120 | 8,052 / 8,055 | 0 / 0 |
| 키보드 감도 설정 | 30 | 2,010 / 2,010 | 0 / 0 |

초기 실험에서 WebGPU 정지 화면을 한 번만 그리자 1280×720으로 바꿨다가 돌아온 화면과 43픽셀이 달랐다. 연속 프레임에 두 번 그려도 재현됐다. 첫 제출이 끝난 뒤에도 화면이 정지 상태일 때만 한 번 더 그리자 창 크기를 바꾸기 전후의 PNG가 일치했다. WebGL2에서는 추가 제출이 필요하지 않았다.

두 경로에서 포인터와 키보드 초점을 맞춘 뒤 조작 감도를 바꾸고 돌아온 일시정지 화면도 일치했다. 설정 중에도 화질 변경은 62 → 56 → 62회로 각 한 장씩 갱신했다. 동작 줄이기 해제와 메뉴 닫기 이후 각 30개, 주행 복귀 후 60개 표시 주기 모두 장면을 다시 그렸다. 복귀 중 최대치는 각 68회였다. 이 검사는 게임의 드로우 명령을 측정하며 브라우저 전체 소비 전력이나 실행 중 힙 할당을 판정하지 않는다.
