# 솔로 서킷 1.25.0 통합 검증

[플레이](https://saehwanpark.github.io/drive-lets-drive/) · [첫 주행과 조작](circuit-driving.md) · [코스와 계측 판정](circuit-validation.md) · [조정 전후 비교](circuit-tuning.md) · [자료 권리와 복원 범위](circuit-sources.md)

2026-12-21 · [#88](https://github.com/SaehwanPark/drive-lets-drive/issues/88) · [#89](https://github.com/SaehwanPark/drive-lets-drive/issues/89) · [PR #96](https://github.com/SaehwanPark/drive-lets-drive/pull/96)

검증 대상은 데스크톱 Chrome용 웹 게임이다. Apple M3 Max, 메모리 64GiB, macOS 27.3, Chrome 159.0.8154.108, Node 26.15.1에서 검사했다. 세 코스, 8차종, 네 구동 방식과 세 주행 모드의 검증 결과를 아래에 나눠 기록했다. 주행 판단은 개발용 자동 운전자가 했고, 배포본에는 이 운전자가 없다.

## 채택한 주행 설정

지속적인 강한 제동 중에는 바퀴별 접지 한도에 맞춰 제동력을 조절한다. 회전 중에는 옆으로 버틸 힘을 남기도록 구동력을 줄이며 핸드브레이크·후진에는 개입하지 않는다. [후보 17개](circuit-tuning.md#채택과-기각--1250--88)에서 첫 제동을 지나치게 바꾸거나 구동 방식의 차이를 지우는 후보를 제외했다. 서킷 물리 버전을 2로 올렸다. 구버전 개인 최고와 고스트는 삭제하지 않고 비교에서 제외한다.

| 표본 | 급제동 중 큰 슬립 시간 비율 중앙값 | 130→80km/h 제동거리 중앙값 | 탈출 중 큰 구동 슬립 시간 비율 p95 | 탈출 속도 중앙값 |
| --- | ---: | ---: | ---: | ---: |
| GP, 시드 71 | 92.40% → 8.29% | 33.11 → 31.88m | 29.66% → 0% | 114.49 → 114.49km/h |
| 별도 구간, 시드 8039 | 92.81% → 8.55% | 32.37 → 30.61m | 28.16% → 0% | 118.55 → 118.55km/h |

위 표는 같은 운전자에게 다시 판단시킨 결과다. 비율은 슬립률이 −0.16 미만 또는 +0.16 초과인 바퀴가 하나라도 있는 틱의 비중이다. 0%는 95백분위수다. 별도 구간의 최악 탈출에서는 3.49%가 남았다. 제동 초기에 순간 슬립률이 1.20까지 올라가고 일부 짧은 제동과 회전 오차가 소폭 나빠진 조건도 있다. [원입력 재생과 차종별 보호 기준](circuit-tuning.md#두-변경을-함께-적용한-결과)을 함께 확인한다.

## 랩 기준과 재현 키

한 조건은 코스 ID·팩 버전·물리 버전·차량 ID·모드·부품·장치·시드·보조 설정의 조합이다. 개발용 러너는 처음 배치한 뒤 120Hz로 입력하며 운전 중 이동 보정과 리셋을 허용하지 않는다. 같은 운전자의 두 주행에서 매 틱 입력과 결과가 일치해야 하고, 저장 입력을 넣은 세 번째 주행에서도 같은 결과를 요구한다. **표의 조건과 랩 수에 반복 검사용 주행은 중복 합산하지 않는다.**

- [시드 71의 최초 144쌍](circuit-tuning.md#플라잉-랩)은 운전자 v2로 정한 후보 검증 기준이다. 한 코스당 순정·전 부품 2단계로 8차종과 Comfort·Sport·Drift를 한 번씩 대조했다. 유효 랩, 최고 속도, 상한 개입과 네 바퀴 접지를 비교했다.
- [시드 14729의 연속 주행](metrics/1.25.0-five-laps-matrix.json.gz)에서는 같은 144조건마다 5랩 연속으로 계측했다. 36,122,938틱, 시뮬레이션 83.62시간, 출발선 전 구간 포함 8,111.12km다. 위치 보정·복구·충돌·계측 누락·타임아웃·속력 및 수직 보호 상한 개입은 0회였다. 각 행의 `analysis`는 첫 번째 계측 랩, `valid`와 `peak`, `maxSide`, `limits`는 준비 구간을 포함한 전체 주행 기준이다.

| 코스 | 유효 랩 / 시도 | 준비 구간 포함 km | 최고 km/h | 최대 중심 이탈 m | 네 바퀴 동시 비접지 틱 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GP | 240 / 240 | 1,241.09 | 207.74 | 1.095 | 0 |
| 북쪽 | 240 / 240 | 5,005.21 | 229.46 | 1.066 | 0 |
| 남쪽 | 240 / 240 | 1,864.83 | 220.51 | 0.865 | 0 |

### 검사 도구에서 발견한 차이

북쪽 순정 RR Classic, Sport, 키보드, 시드 71에서 전체 랩 일괄 검사와 배포본용 기준 운전자의 기록이 각각 773.683333초와 773.877797초였다. [6ed2d0c의 러너](https://github.com/SaehwanPark/drive-lets-drive/blob/6ed2d0c/dev/circuit/run.ts)는 출발 전 첫 틱에 인덱스만 설정한 투영점의 거리 0을 참조했다. 브라우저·구간 검사에서는 계측기가 20,716.894m로 초기화한 위치를 읽었다. [55aaab9](https://github.com/SaehwanPark/drive-lets-drive/commit/55aaab9)에서 전체 랩 운전자도 같은 계측기의 위치를 사용한다. 주행 중 위치를 바꾸거나 게임의 기록을 수정하지 않았다. 초기값이 달라진 전체 랩 러너를 v3로 구분하고, 처음 설정한 채택 기준과 v2 결과도 남겼다.

### 세 입력 방식 비교

조정 전과 조정 후에 같은 v3 운전자로 세 입력 방식을 모두 검사했다. [개별 결과](metrics/1.25.0-control-laps.json.gz)의 `before`와 `after`에서 같은 `key`의 값을 대조했다. 각 행은 3코스 × 8차종 × 3모드 × 2부품 구성이다. 최고 속도와 중심 이탈은 조정 후, 시간과 속도의 악화 폭은 모든 조건에서 가장 많이 나빠진 값이다.

| 입력 | 전후 모두 유효 | 단축 / 동일 / 증가 | 최대 시간 증가 | 최대 최고속 감소 | 최고 km/h | 최대 중심 이탈 m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 아날로그 축 | 144 / 144 | 104 / 15 / 25 | 0.0053% | 0.0048% | 229.46 | 1.170 |
| 키보드 | 144 / 144 | 55 / 25 / 64 | 0.1109% | 0.1063% | 228.92 | 1.483 |
| 마우스 조향 | 144 / 144 | 72 / 16 / 56 | 0.1376% | 0.0258% | 229.32 | 1.144 |

구동력 조절은 일부 조건의 랩 시간을 늘렸다. `gp-awd_rally-Comfort-1-mouse`에서 200.190942→200.466429초로 증가율이 가장 컸다. 최고 속도는 `south-awd_rally-Drift-1-keyboard`에서 219.785→219.552km/h로 가장 많이 줄었다. 사전 기준인 랩 시간 1%와 최고 속도 2% 한도를 키보드·마우스까지 넓혀 적용했을 때 벗어난 조건은 없었다. 키보드·마우스는 아래 배포본과 같은 60Hz 입력을 쓴다. 아날로그 축은 120Hz로 명령을 바꾸므로 40Hz 가상 패드와 따로 측정했다.

같은 파일의 `five`는 v3 운전자, 시드 14729, 아날로그 축으로 연속 5랩을 다시 확인한 144조건이다. 세 코스에서 각 240랩씩 **720/720 유효**, 총 36,122,929틱, 83.62시간, 8,111.12km다. 준비 거리부터 최고 229.46km/h, 최대 중심 이탈 1.098m를 기록했다. 네 바퀴 동시 비접지·누락·보호 상한 개입은 0회였다. 위에 남긴 v2 결과보다 총 9틱이 적으며, 두 결과는 별도로 집계했다.

## 연습, 복구와 저장

[세션·메모리·패키지 원자료](metrics/1.25.0-circuit-runs.json.gz)의 `lab`, `fault`, `practice`, `profile`, `probes`, `revisit`에 개별 결과가 있다.

- v3 운전자로 최초 시험장 순정 24조건을 통과했다. 이탈 감지 검사는 `lab-ff_compact-Comfort-0-analog`, 시드 71, `--fault`로 실행했다. 출발 후 가속을 유지하며 362틱째부터 전타하자 477틱째 중심에서 6.026m 떨어져 `off`로 종료됐다. 고정 입력 재생에서도 같은 틱에 유효 랩 0회였다.
- 북쪽 RR Classic Sport를 순정과 전 부품 2단계로 각각 4랩 주행했다. 충돌 청크가 바뀐 물리 스텝 547개씩의 중앙값·p95·최대는 순정 0.060·0.083·0.178ms, 2단계 0.029·0.036·0.153ms였다. 계측선을 지날 때 GC를 요청한 Node 힙은 순정 19.918→20.413MiB, 2단계 20.317→20.588MiB다. 같은 프로세스에서 순정부터 실행했으므로 두 차의 연산 속도를 비교하는 자료로 쓸 수 없다.
- 24개 구간 × 순정 8차종의 192조건에서 바로 재시작해 초기 속도·앞바퀴 각도·접지와 시간, 진입·최저·탈출 속도를 대조했다. 비유효 연습과 전체 랩의 저장을 분리했다.
- 개발 전용 계측 빌드에서 두 Chrome 경로와 한국어·영어 800×500으로 코스 파일을 한 번 차단한 후 재시도를 확인했다. 복구로 첫 랩을 무효화한 뒤 정상 랩을 만들고 재접속했다. 같은 RR Classic의 기록은 GP 206.025829초, 북쪽 765.284890초, 남쪽 267.940629초였다. 고스트를 표시하면 코스별 콜이 35→36, 35→36, 34→35로 늘었다. 저장된 북쪽 고스트는 107,184바이트였다. 아래의 실제 입력 검사와는 운전자 조작 주기가 다르다.
- 북쪽에서는 경사와 연석을, 남쪽에서는 세 곳의 방호벽 충돌 뒤 정차 복구를 확인했다. GP에서는 손상된 IndexedDB 값과 용량 부족을 각각 만들었다. 고스트를 생략하고 개인 최고 기록을 유지했다. 차고·면허·잔액·영업 백업을 분리했다.
- 패드만으로 들어가면 오디오가 준비되지 않던 문제를 재현했다. 이제 브라우저의 재생 허용 여부에 따라 소리를 시작하거나 **클릭해 소리 켜기** 버튼을 표시한다. 자동화가 사용자 동작을 먼저 발생시키지 않도록 페이지 안에서 패드 입력을 시작했다. 실제 AudioContext의 중단·재생·종료와 다시 들어갈 때의 자동 재생을 확인했다.
- 같은 탭에서 한 경로당 48번 코스를 열고 출발·시점 변경·일시정지·메뉴 복귀를 했다. 매 6회마다 첫 화면으로 돌아갔다. 총 96회에서 주행 캔버스 잔류, 영업 기록·설정 변경, 페이지 오류는 없었다. 자동화 도구가 과거 화면을 붙잡으면 측정치가 커지므로 DOM 핸들을 보관하지 않고 메뉴에서 GC 후 표본을 수집했다.

| 렌더러 | 24회 → 48회 JS 힙 MiB | 외부 버퍼 바이트 | DOM 노드 | 이벤트 리스너 |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | 24.232 → 24.553 | 6,853,793 → 6,853,793 | 340 → 340 | 48 → 48 |
| WebGL2 | 24.247 → 24.562 | 6,853,167 → 6,853,167 | 340 → 340 | 46 → 46 |

## 배포본의 주행 입력과 기록

[코스·장치별 원입력](metrics/1.25.0-inputs) · [구간 기록과 프레임별 표본](metrics/1.25.0-circuit-controllers.json.gz) · [재현 도구](../dev/circuit/production.ts)

압축을 푼 게임을 HTTP로 제공하고 960×600의 WebGPU와 WebGL2에 같은 입력을 전달했다. 순정 Sport와 기본 보조, 시드 71이다. 테스트는 브라우저의 프레임 시계, 표준 패드, 키보드·마우스 이벤트, 드로우 콜 카운터를 제어한다. 게임 코드에 주행 명령이나 위치 보정 경로를 추가하지 않는다.

9조건 × 2경로 각각에서 120Hz 기준 주행과 **랩, 세 섹터, 10m마다 저장한 경과 시간 전체, IndexedDB 고스트의 모든 바이트**가 일치했다. 비교 시 반올림하지 않았다. 아래 시간은 초, 괄호 안은 고스트 바이트다. 각 장치의 보조와 입력 주기가 다르므로 장치 사이의 기록 차이를 순위로 해석하지 않는다.

| 코스 / 차 | 표준 패드 | 키보드 | 마우스 조향 | 최대 콜 |
| --- | ---: | ---: | ---: | ---: |
| GP / ff_compact | 221.831756 (31,108) | 225.038519 (31,556) | 223.555828 (31,346) | 36 |
| 북쪽 / rr_classic | 765.501106 (107,226) | 773.877797 (108,388) | 770.002040 (107,856) | 36 |
| 남쪽 / awd_hatch | 280.165628 (39,270) | 282.557950 (39,606) | 280.794686 (39,354) | 35 |

원입력은 gzip을 푼 뒤 리틀 엔디언 Float64 세 값씩 읽는다. 패드는 40Hz로 왼쪽 스틱 가로축·RT·LT, 키보드는 60Hz로 A(+1)·D(−1) 또는 중립과 W·S, 마우스는 왼쪽 드래그 중 60Hz 상대 가로 이동 픽셀과 W·S다. 패드와 키보드는 설정에서 키보드 조작, 마우스는 마우스 조향을 사용했다. 파일 이름과 압축 해제 후의 SHA-256을 결과에 기록했다. 한 랩 검사는 빠르게 재생하므로 실제 프레임 간격을 측정하지 않는다.

### 화면 갱신 속도와 기록

배포본에 전달하는 패드 입력을 100ms마다 바꾸면 20·30·60·120Hz에서 각각 2·3·6·12프레임씩 유지할 수 있다. 네 조건 모두 한 입력이 물리 12틱을 차지한다. 이 검사에서는 위의 40Hz 기준 주행과 따로 [세 입력 파일](metrics/1.25.0-inputs)과 [24건의 결과](metrics/1.25.0-circuit-refresh.json.gz)를 남겼다. 파일 이름은 코스 ID와 `-refresh.f64.gz`를 이어 붙인다.

| 코스 | 입력 수 | 두 렌더러 × 네 갱신 속도 합계 프레임 | 랩 시간 초 | 고스트 바이트 |
| --- | ---: | ---: | ---: | ---: |
| GP | 2,325 | 106,950 | 222.179515 | 31,150 |
| 북쪽 | 7,780 | 357,880 | 766.770206 | 107,394 |
| 남쪽 | 2,897 | 133,262 | 280.854649 | 39,368 |

총 598,092프레임에서 24건 모두 기준 운전자와 유효 랩·섹터·10m 경과 시간·고스트 바이트가 일치했다. 코스마다 랩 전체 JSON과 고스트 전체의 SHA-256도 8건 모두 같았다. 화면 갱신 속도는 가상 시계로 바꿨으므로 120Hz 모니터에서 초당 120프레임을 그렸다는 뜻은 아니다.

### 업데이트 후 이전 기록

같은 탭, 같은 출처에서 1.24.0 → 1.25.0 → 1.24.0 → 1.25.0 순서로 압축 해제한 게임을 열었다. 처음 두 번은 순정 FF Compact Sport로 GP 한 랩씩을 달리고 이후 두 번은 코스를 다시 열었다. Chrome 두 경로에서 저장소에 미리 값을 넣지 않고 검사했다.

| 버전 | 첫 진입 개인 최고 | 재진입 개인 최고 | 재진입 고스트 |
| --- | --- | --- | ---: |
| 1.24.0 · 물리 1 | 없음 | 3:44.956 | 31,542바이트 |
| 1.25.0 · 물리 2 | 없음 | 3:45.039 | 31,556바이트 |

더 빨랐던 구버전의 기록도 새 버전의 개인 최고와 섞이지 않았다. 첫 방문부터 네 번째 방문까지 저장된 랩과 고스트는 각각 1·2·2·2개였다. [두 입력과 기준 해시](metrics/1.25.0-versions.json)를 사용해 매 방문마다 localStorage 랩 전체와 IndexedDB 고스트 전체를 대조했다. 영업 저장은 생성되지 않았다. 재진입 때 HUD의 개인 최고와 고스트 사용 가능 여부를 [결과의 versions](metrics/1.25.0-circuit-runs.json.gz)에서 확인할 수 있다.

## 도시와 면허

[1.20.0과 물리 변경 직후의 비교 목록](metrics/1.25.0-city.json.gz)을 남겼다. 기존 `6b652f0`과 변경한 `0b233f8`에 같은 Node와 잠금 파일을 사용했다. 390개 JSON, 65,104,636바이트에서 커밋과 매번 새로 뽑는 `sweepId`만 정규화했다. 5개는 파일 자체가 같고 나머지도 정규화한 바이트가 모두 같았다. 키 이름, 순서, 수치나 입력은 바꾸지 않았다.

| 검사 | 결과 |
| --- | --- |
| 직선·노면 | 1,944회와 전환 768회, 경고 0회, 전환 후 회복 최대 13틱 |
| 저속·조향·코너 | 저속 576조건 2,572,442틱, 키·축·마우스 복귀 576조건 중립 최대 408ms, 반대 방향 초과 0°, 기존 코너 검사 통과 |
| 재가속 | 1,296회, 일정한 조향 1,296회, 두 차례 가속 해제 4,320회 통과 |
| 연습·시험 | 72조건과 1.20.0 입력 재생의 차이 0건. 기능 100점, 도로 97점, 면허 복원 후 첫 운송 21,659틱과 152달러 |
| 영업·구매·저장 | 조작 216조건, 연속 운송, 배차 256회, 앵커 44회 통과. 44회 중 교착 탐지 48건은 모두 회복 |
| Chrome | 연습·도로·페달·조향·회전·설정·첫 호출·한영 정산·언어·백업·면허·저장 용량 부족·마우스 응시·기본 조작·대기 화면 16종 통과 |

기존 검사에서 서킷 진입 버튼도 연습 버튼으로 선택하던 문제는 선택자를 분리했다. 마우스 드래그는 기존 버전도 500ms 후 이미 중립에 가까워져 있었다. 조향 반응은 100ms, 복귀는 500ms, HUD에서 시작한 드래그는 두 시점 모두 확인한다. 재가속의 `--balance`와 `--repeat`를 함께 지정한 첫 명령은 실행 전 거부돼 두 검사를 각각 실행했다.

별도 계측 빌드에서는 음소거와 일시정지 때 양쪽 출력이 모두 0이 되고 복귀 때 다시 재생됐다. 도심 첫 정산의 1,000프레임 이후 2,348프레임을 4,096바이트 간격으로 표본 추출했다. 회수한 객체와 외부 라이브러리를 포함한 추정 할당량은 WebGPU 108,042바이트/프레임, WebGL2 124,940바이트/프레임이었다. 이는 도심 장면 전체의 할당 추정치다. 서킷 주행에서 프레임별 할당량이 0임을 입증한 것은 아니다. [원자료](metrics/1.25.0-circuit-runs.json.gz)의 `audio`와 `allocations`에 음향 표본과 할당 위치를 남겼다.

## 실시간 장거리 주행

[주행 결과와 도심 입력](metrics/1.25.0-endurance.json.gz) · [서킷 재생](../dev/circuit/production.ts) · [도심 재생](../dev/browser/endurance.ts)

배포 ZIP에서 북쪽 코스는 40Hz 패드 입력, 도심은 20Hz 키 입력에 맞춰 실제 시간으로 재생했다. 브라우저가 게임에 전달하는 프레임 시계는 일정하게 유지했다. 실제로 소요한 시간과 시뮬레이션 시간을 구분했다. 이 실행에는 다른 검사가 동시에 진행된 시간이 있어 GPU 성능 판정에는 쓰지 않았다.

### 북쪽 코스

순정 RR Classic Sport로 두 바퀴를 완주하고 세 번째 랩까지 달렸다. 두 경로에서 각각 72,119프레임, 시뮬레이션 1,802.975초였다. 주행 시간은 첫 랩 765.501106초, 두 번째 랩 765.525008초였다. 최고 랩의 세 섹터는 260.865028·270.739950·233.896127초, 고스트는 107,226바이트다. 두 경로 모두 기준 주행과 기록 전체 및 고스트 바이트가 같았다. [패드 입력](metrics/1.25.0-inputs/shipping-north-30min.f64.gz)은 압축 전 1,730,856바이트다.

| 렌더러 | 실측 시간 초 | 최대 드로우 콜 | 브라우저 힙 범위 MiB | 오류 |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | 1,806.425 | 36 | 96.451~181.957 | 0 |
| WebGL2 | 1,805.723 | 36 | 96.200~173.024 | 0 |

힙 범위는 경로당 61개 표본에서 얻었다. 여기서는 GC를 강제하지 않았다.

### 도심 영업

다른 출처의 iframe에서 영어·기취득 운전자로 시작했다. 시드 20261219의 연속 운송 8건에서 매 정산의 저장값 전체를 기준 주행과 대조하고 페이지를 다시 열어 마지막 저장값을 비교했다. 정산 순서대로 잔액이 147→406→638→878→1,000→1,188→1,302→1,520달러였다. 두 경로의 정산 시점과 잔액이 모두 같았다.

| 렌더러 | 실측 시간 초 | 시뮬레이션 초 | 프레임 | 최대 드로우 콜 | 재접속 | 오류 |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| WebGPU | 2,009.817 | 2,007.35 | 40,147 | 84 | 일치 | 0 |
| WebGL2 | 2,009.703 | 2,007.35 | 40,147 | 84 | 일치 | 0 |

패드로 시작할 때 소리를 켜는 동작을 수정하기 전의 1.25.0 후보와 최종 ZIP에도 같은 장거리 입력을 적용했다. 북쪽 두 랩의 시간·섹터·고스트 용량, 도심 8건의 정산 수치와 정산 프레임, 재접속 결과는 그대로였다. 위 표에는 최종 ZIP의 실행만 포함했다.

## 주야간 프레임과 로딩

[프레임별 원자료](metrics/1.25.0-circuit-performance.json.gz) · [계측 방법](../dev/circuit/budget.ts)

다른 주행 검사를 끝낸 뒤 각 조건을 별도 Chrome에서 순서대로 측정했다. 임시 계측 빌드, DPR 1, 적응형 그래픽, 음향 켬, 북쪽 순정 RR Classic Sport다. 첫 유효 랩을 마치고 두 번째 랩 11km에서 감속해 고스트를 앞에 뒀다. 3초 예열 후 Karussell과 Hohe Acht를 지나며 조건당 180초 동안 실제 `requestAnimationFrame` 간격을 기록했다. 연산과 게임 코드가 같은 두 커밋 `b11eee1`과 `d82f917` 사이의 차이는 장거리 주행 보고서와 입력 자료뿐이다.

![북쪽 고스트 추격 장면. 위는 WebGL2, 아래는 WebGPU, 왼쪽은 심야, 오른쪽은 주간이다.](images/circuits/comparison-1.25.0.jpg)

| 해상도 | 조건 | p95 ms | p99 ms | 최대 ms | 힙 피크 MiB | GC 후 전후 MiB | 첫 화면→선택 ms | 출발→첫 렌더 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1440×900 | WebGPU · 낮 | 16.7 | 16.8 | 16.8 | 111.45 | 27.06 → 28.23 | 729 | 481 |
| 1440×900 | WebGL2 · 낮 | 16.7 | 16.8 | 16.8 | 116.62 | 27.14 → 28.35 | 850 | 558 |
| 1440×900 | WebGPU · 밤 | 16.7 | 16.8 | 16.8 | 112.36 | 26.99 → 28.32 | 726 | 489 |
| 1440×900 | WebGL2 · 밤 | 16.7 | 16.8 | 16.8 | 116.71 | 27.15 → 28.36 | 859 | 564 |
| 1920×1080 | WebGPU · 낮 | 16.7 | 16.8 | 16.8 | 111.49 | 27.05 → 28.24 | 700 | 479 |
| 1920×1080 | WebGL2 · 낮 | 16.7 | 16.8 | 16.8 | 112.58 | 27.15 → 28.38 | 879 | 559 |
| 1920×1080 | WebGPU · 밤 | 16.8 | 16.8 | 16.8 | 114.91 | 27.01 → 28.25 | 696 | 485 |
| 1920×1080 | WebGL2 · 밤 | 16.7 | 16.8 | 16.8 | 117.21 | 26.96 → 28.38 | 857 | 564 |

- 조건당 10,799개, 총 86,392개 간격에서 33.4ms 초과 0회였다. 8조건 모두 p95 ≤17ms, p99 ≤33.4ms, 드로우 콜 ≤100을 충족했다. 실제 콜은 36회, 삼각형 최대 149,309개, 동적 해상도 100%였다. 이 장비에서는 평균 약 60fps였다.
- 측정 종료 시 163,868틱에서 진행 거리 15,241.611m, 120.737km/h, 3차원 위치와 계측 시간이 8조건에서 같았다. 배열 `frames`에는 간격 ms, 드로우 콜, 삼각형 수, 해상도 배율, 진행 거리 m, JS 힙 MiB가 순서대로 반복된다.
- 첫 화면부터 코스·차종·시간대 선택까지와 출발부터 최초 렌더링까지의 실측 시간에는 테스트 입력 대기가 들어간다. 로컬 서버에서 첫 렌더링 직후 집계한 리소스 전송량은 2,337,992~2,613,664바이트였다. 아래의 배포본 첫 화면만 따로 측정한 전송량과 범위가 다르다.

## 배포 파일과 한계

- Node 22.24.0과 26.15.1에서 `npm run verify`로 47개 파일, 207개 테스트를 통과했다. 개발 도구·MCP·모듈 경계 위반은 0건이다. 빌드 예산 검사 10.03MiB/20MiB, Chrome의 캐시를 끈 첫 화면은 양쪽 모두 HTTP 응답 9건, 네트워크 전송 2,170,489바이트였다. 첫 화면에서 코스 JSON과 라디오를 요청하지 않았다. Vite의 2,500kB 초과 청크 경고가 남는다.
- [게임 코드 e15ea5a](https://github.com/SaehwanPark/drive-lets-drive/commit/e15ea5a)로 만든 배포용 ZIP과 별도 Python QA ZIP은 파일 32개, 5,001,898바이트/50MiB다. SHA-256 `e34708733369f1f7d792c06b93b03d69df0f065a7ea1d12c69e71382c9795e84`로 두 ZIP 자체가 같았다. 별도 폴더에 9ef83d8을 풀고 Node 22에서 새로 설치해 만든 ZIP도 일치했다. JS·CSS 누락, 등록하지 않은 JS·CSS·WASM, 연결되지 않은 청크와 깨진 의존성 등 변형 7건을 거부했다.
- Chrome 두 경로에서 에셋 44건, 고지 6종, 지도·자료 목록과 라이선스 다운로드를 원본과 대조했다. [원자료 이용 조건](circuit-sources.md)을 참고한다. 화면에 쓰는 차량 미리보기는 주행용 메시에서 생성한 WebP다.
- 42초의 주행 영상은 1920×1080, 60fps, 2,520프레임이다. 각 차종으로 한 장면씩 주행하고 120Hz 물리 두 틱당 한 프레임을 캡처했다. 엔진·노면음을 같은 계측값으로 합성한 48kHz 스테레오다. 이 영상의 인코딩 속도는 성능 판정에 사용하지 않았다.
- 작업 범위는 Chrome과 웹 배포다. 실제 컨트롤러·휠, 다른 GPU와 운영체제, Steam 클라이언트·Steam Deck, Safari·Firefox, 실차 비교와 사람의 손맛·재미는 평가하지 않았다. 남쪽 복원판에는 소실 구간과 옛 시설의 추정이 포함된다. [코스 명칭·윤곽 및 차량 권리](circuit-sources.md#상업-출시-검토)의 판매 허락이나 Steam 심사·상점 등록은 진행하지 않았다.

### 원본에서 다시 만들기

별도 폴더에서 오프라인으로 시험장, 세 코스와 미리보기 지형, 에셋 고지문을 다시 만들었고 모두 원본과 일치했다. 차량 WebP는 첫 재생성에서 276,494바이트, 다음에 275,372바이트로 달랐다. 캐시를 비우고 채우는 검사를 네 번 반복해 같은 차이를 재현했다. Vite가 첫 실행에서 Three.js를 두 번 불러오면서 스튜디오 조명 중 하나를 인식하지 못했다.

[차량 이미지 생성기](../dev/circuit/render-cars.ts)에 전용 캐시와 시작 파일을 지정한 뒤 Node 22와 26에서 캐시를 비운 경우와 다시 쓴 경우 각 4번 모두 동봉한 275,372바이트와 일치했다. 다른 조명의 파일을 주면 `--check`가 원본을 쓰지 않고 거부하는 것도 확인했다. 일반 빌드에서는 동봉한 이미지를 사용한다. 다른 GPU의 렌더 결과까지 바이트 일치를 요구하지 않는다.

캐시가 비어 있는 개발 서버와 압축 해제한 게임을 별도로 열어 세 코스를 두 Chrome 경로로 확인했다. GP 1366×768, 북쪽 1920×1080, 남쪽 800×500에서 25km/h를 넘긴 뒤 창 포커스를 잃는 이벤트를 보냈다. 일시정지 중 1024×600으로 크기를 바꾸고 복귀·시점 변경·차량 복구를 거쳐 첫 화면으로 돌아왔다. 12회 모두 정지 중 계측값과 영업 저장을 유지했다. 요청한 코스 JSON은 선택 순서대로 한 번씩이었으며 Three.js 중복이나 조명 누락 경고가 없었다.

## 재실행

저장소 루트에서 실행한다. `test:driving`이 생성하는 저장 기록을 정산과 백업 검사에서 사용한다. 한 장치의 재현 키 예시는 `north-rr_classic-Sport-0-keyboard`이며 0은 순정, 1은 네 부품 모두 2단계다. `--all`을 생략하면 순정만 실행한다.

```bash
npm ci
uv --offline run tools/circuits/generate.py
npm run licenses:generate
npm run circuit:cars -- --check
npm run verify
npm run compare:circuits
npm run test:circuit -- --record --repeat --out=artifacts/circuits/v3-lab
npm run test:circuit -- --one --fault --out=artifacts/circuits/v3-fault
npm run test:circuit -- --track=north --device=keyboard --car=rr_classic --mode=Sport --diagnose --record --repeat
npm run test:circuit:practice -- --all
node --expose-gc --import tsx dev/circuit/run.ts --track=north --car=rr_classic --mode=Sport --all --laps=4 --profile --out=artifacts/circuits/v3-profile
for track in gp north south
do
  for device in analog keyboard mouse
  do
    npm run test:circuit -- --track="$track" --device="$device" --all --diagnose --record --repeat --out="artifacts/circuits/v3-after-$device/$track"
  done
  npm run test:circuit -- --track="$track" --all --diagnose --record --repeat --seed=14729 --laps=5 --out="artifacts/circuits/v3-five-analog/$track"
done
npm run test:straight -- --stress
npm run test:cornering
npm run test:steering -- --all
npm run test:low-speed -- --stress
npm run test:reaccel -- --stress
npm run test:reaccel -- --stress --balance
npm run test:reaccel -- --stress --repeat
npm run test:assists
npm run test:skills
npm run test:road
npm run test:courses
npm run test:license
npm run test:driving
npm run package:release
python3 scripts/package-qa.py
export DRIVE_BUILD_DIR="$(mktemp -d)"
python3 -m zipfile -e artifacts/redline-fare-1.25.0.zip "$DRIVE_BUILD_DIR"
npm run test:browser:cold
npm run test:browser:credits
npm run test:browser:circuit-controls -- --repeat
for track in gp north south
do
  for device in pad keyboard mouse
  do
    npm run test:browser:circuit-production -- --track="$track" --device="$device"
  done
  npm run test:browser:circuit-production -- --track="$track" --refresh
done
npm run test:browser:circuit-production -- --track=north --minutes=30 --out=artifacts/browser/circuit-production/shipping-north-30min
npm run test:browser:endurance -- chrome
npm run test:browser:endurance -- chrome --webgl2
for suite in center road pedal steering turns settings first rides languages backups license-mouse idle
do
  npm run "test:browser:$suite"
done
npm run test:browser:rides -- --ko
npm run test:browser:license -- --full
npm run test:browser:license -- --quota
npm run test:browser -- chrome fallback
unset DRIVE_BUILD_DIR
npm run test:browser:audio
npm run test:browser:allocations
npm run test:browser:circuit -- --track=gp --storage
npm run test:browser:circuit -- --track=north
npm run test:browser:circuit -- --track=south
npm run test:browser:circuit-budget
npm run test:browser:circuit-budget -- --1080p
npm run capture:circuit -- --1080p
```

### 조정 전 재주행과 버전 전환

v3가 적용된 1.25.0 소스에서 위의 전체 랩 검사를 실행한 뒤 다음 명령으로 비교한다. 조정 전 소스에서는 전체 랩을 구동하는 두 파일만 가져온다. 커밋을 포함한 원자료까지 같게 만들려면 조정 후 주행 소스도 `55aaab9`로 고정한다. `report-circuit-controls.mjs`는 주행별 결과에서 코너별 수치와 청크 구간별 표본만 생략한다. 이 표본은 각 출력 폴더의 `results.json`에 남는다.

```bash
root="$PWD"
before="$(mktemp -d)"
git archive f090b57 | tar -x -C "$before"
git archive 55aaab9 dev/circuit/run.ts dev/circuit/devices.ts | tar -x -C "$before"
git rev-parse f090b57 > "$before/SOURCE_REVISION"
ln -s "$root/node_modules" "$before/node_modules"
for track in gp north south
do
  for device in analog keyboard mouse
  do
    (cd "$before" && npm run test:circuit -- --track="$track" --device="$device" --all --diagnose --record --repeat --out="$root/artifacts/circuits/v3-before-$device/$track")
  done
done
node scripts/report-circuit-controls.mjs
```

아래 명령으로 [1.24.0 ZIP](circuit-validation.md)과 동일한 SHA-256의 파일을 별도 폴더에 다시 빌드했다. 브라우저 테스트에는 압축을 푼 두 폴더를 오래된 버전부터 지정한다. 키 입력은 물리 버전별로 만든 두 랩을 저장소에서 읽는다.

```bash
old="$(mktemp -d)"
git archive 4cf1cb6 | tar -x -C "$old"
(cd "$old" && npm ci && npm run package:release)
python3 -m zipfile -e "$old/artifacts/redline-fare-1.24.0.zip" "$old/previous"
python3 -m zipfile -e artifacts/redline-fare-1.25.0.zip "$old/current"
node --import tsx dev/circuit/versions.ts "$old/previous" "$old/current"
```
