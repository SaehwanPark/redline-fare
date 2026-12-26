# Legends 기록 도전 · Phase 24

[이용법](circuit-driving.md#legends) · [통과 기준](legends.md#phase-24) · [원자료와 사양](legends-reference.md) · [검사 결과](data/legends/menu/) · [#141](https://github.com/SaehwanPark/drive-lets-drive/issues/141)

1.40.0 · 2026-12-23 · [게임과 검사 18f6d7d](https://github.com/SaehwanPark/drive-lets-drive/commit/18f6d7dbbb971d5609c06b367dbf9b5cdda26bf8) · Apple M3 Max, macOS 27.3 arm64, Node 26.15.1, Rapier 0.21.0 단일 스레드, 데스크톱 Chrome 159.0.8154.113.

## 선택과 기록

![북쪽 타임 어택을 끝낸 뒤 다시 연 800×500 화면. 개인 최고가 Bronze이고 선택한 게임 AI는 6분 46.267초다.](data/legends/menu/challenge.webp)

패드에서 기존 첫 이동은 코스 선택을 유지한다. 위로 한 칸을 더 가면 차량 그룹을 바꿀 수 있다. 일반 차량은 차종 8개와 기존 순정·부품, 주행 모드와 개인 보조를 그대로 쓴다. Legends는 5대 모두 Sport, 차종별 사양 1과 기본 보조, 서킷 물리 4로 고정한다. 주행 장치 설정과 감도는 유지한다. 일반 차량과 도심 쪽에 새 차를 등록하지 않는다.

세 코스에서 구간 연습은 계측 시작 약 180m 전, 타임 어택은 출발선 약 600m 전부터 출발한다. 연습·자유 주행은 랩 저장에서 제외한다. 북쪽 20.832km 타임 어택만 T13부터 다음 T13까지의 유효 랩과 실차 기록을 비교한다. 직전 유효 랩은 완주 직후 중앙과 일시정지 화면, 개인 최고는 왼쪽과 선택 화면에 표시한다. 표시 시간은 밀리초로 반올림하고 1ms 미만 차이는 방향을 남긴다.

[메달 판정](../src/shared/circuit/challenge.ts)은 계측한 초를 그대로 비교한다. 실차보다 빠르면 Legend, 동률부터 +1%까지 Platinum, 이후 +5%까지 Gold, +10%까지 Silver, +20%까지 Bronze다. 그 밖의 시간과 무효 랩은 미획득이다. 실차 기록의 정수 밀리초에 해당 백분율을 곱한 뒤 한 번만 나눠 경계값을 만든다. [경계 검사](../tests/legend-challenge.test.ts)는 5대 × 5개 경계의 직전·같음·직후를 인접한 64비트 부동소수점 값으로 구성해 75건을 확인했다. 무효 조건과 0, 음수, 무한대, NaN도 제외했다.

<a id="times"></a>

## 실차 기록과 게임 AI

| 선택 이름 | [실차 북쪽](legends.md#기록-주행-사양) | GP AI | 북쪽 AI | 북쪽 시드 | 남쪽 AI |
| --- | ---: | ---: | ---: | ---: | ---: |
| Flat Six Turbo · 2021 | 6:43.300 | 2:15.469 | 6:45.043 | 91009 | 2:58.559 |
| Flat Six RS · 2026 | 6:45.389 | 2:16.438 | 6:46.267 | 91009 | 2:59.675 |
| Electric Prototype · 2019 | 6:05.336 | 1:58.854 | 6:05.238 | 91009 | 2:36.941 |
| V6 Hybrid · 2024 | 6:29.090 | 2:10.036 | 6:28.930 | 14729 | 2:49.950 |
| V4 Sprint · 2018 | 5:19.550 | 1:49.274 | 5:19.652 | 58313 | 2:21.792 |

북쪽은 독립 검증 3랩 중 실제 중앙 랩, GP와 남쪽은 시드 731의 일반 아날로그 주행을 썼다. [생성기](../dev/legends/references.ts)가 해당 입력을 재생하고 차종별 저장 결과·궤적과 대조한다. [목록](../src/data/generated/legend-references.json)에 계측 시간·시드·파일·SHA-256을 담았다. 10Hz 표본 15개 파일은 총 468,622바이트다. 메뉴에는 게임 AI라는 출처와 해당 파일의 시간을 표시한다. 실제 주행에서는 선택한 파일 하나만 요청하고, 해시·시간·표본을 확인한 뒤 재생한다. 기록을 실차 시간에 맞춰 늘이거나 줄이지 않았다.

## 고스트와 저장

- [저장 키](../src/shared/circuit/setup.ts)는 코스·코스 판본·물리·그룹·차량·사양·모드·조작 설정을 포함한다. 일반 차량은 물리 3의 키와 고스트 형식을 보존한다. Legends의 개인 기록과 고스트는 키를 포함한 검사 값으로 위치가 바뀌거나 일부가 손상된 자료를 거른다. 이 검사는 로컬 데이터의 우발적 손상에 대비한 것이다.
- 브라우저의 기본 저장에는 시간과 세 섹터, 10m별 누적 시간표를 쓴다. IndexedDB에는 같은 자료와 고스트를 한 트랜잭션에 보관한다. 재접속할 때 유효한 두 기록 중 빠른 것을 읽고, 그 시간과 맞는 개인 고스트만 사용한다. 다른 탭이 더 빠른 기록을 쓴 경우에도 느린 기록으로 교체하지 않는다.
- 기준 랩은 개인 저장소에 쓰지 않는다. 꺼 두거나 개인 최고를 선택한 동안에는 새 AI 요청을 하지 않는다. 주행 중 선택을 바꾸면 이전 요청을 취소하고 뒤늦게 도착한 응답은 버린다. 네트워크 실패 뒤에는 계속 계측하면서 AI만 재시도할 수 있다. 코스 파일 요청 실패는 설정을 유지한 채 시작 버튼으로 다시 시도한다.

![GP에서 게임 AI 고스트 요청이 실패한 경우의 재시도 버튼](data/legends/menu/retry.webp)

[손상·용량 검사](../dev/legends/storage.ts)는 두 렌더러에서 GP의 V4 Sprint를 키보드로 몰아 2:02.791을 기록한 후 1:55.832로 단축했다. 기존 기록을 복원한 뒤 매번 같은 입력으로 각 실패를 독립적으로 재현했다.

| 재현 조건 | 다음 접속에서 확인한 결과 |
| --- | --- |
| 기본 기록이 잘린 JSON | 보조 기록으로 기본 기록 복원, 개인 고스트 일치 |
| 보조 기록의 누적 시간 변경 또는 고스트 1바이트 손상 | 기본 기록 유지, 잘못된 개인 고스트 숨김 |
| 다른 차량의 키를 적용한 기록을 양쪽에 삽입 | 개인 기록과 고스트 모두 제외 |
| 기본 저장만 용량 초과 | 1:55.832와 개인 고스트 복원 |
| IndexedDB만 용량 초과 | 1:55.832 유지, 이전 고스트 숨김 |
| 양쪽 모두 용량 초과 | 주행 중에는 새 기록 표시, 다시 열면 기존 2:02.791과 고스트 보존 |

브라우저 저장소를 모두 지우면 기록도 지워진다. 영업용 백업은 서킷 기록을 옮기지 않는다. [검사 값·응답 순서](../tests/legend-storage.test.ts), [다른 코스·사양·판본과 파일 바꿔치기](../tests/reference-ghost.test.ts)는 자동화한 단위 검사로 보완했다.

## 조작과 재접속

![한국어 800×500 북쪽 완주 시 개인 최고와 메달, 실차와의 차이](data/legends/menu/finish.webp)

[구간 검증](data/legends/menu/sections.json)은 GP 7곳, 북쪽 9곳, 남쪽 8곳의 24개 코너·섹터를 5대와 세 입력으로 각각 두 번 달렸다. 360쌍 모두 계측값과 틱, 입력과 차체 궤적 해시가 일치했다. 충돌·상한 개입·위치 보정과 개인 최고 기록 생성은 0건이다. [구간 전체 검사 3f6ed60](https://github.com/SaehwanPark/drive-lets-drive/commit/3f6ed602f2d6a04087ed90956afa10f3f850cb43)은 검사 범위만 넓힌 커밋이다. 게임은 같다.

Chrome 800×500에서 WebGPU·WebGL2와 한국어·영어, 가상 표준 패드·키보드·마우스를 교차했다. 이 12건에 차종과 코스를 나눴다. 한국어는 면허 취득 전, 영어는 발급 후로 시작했다. 두 경우 모두 표준과 다른 개인 보조 설정을 넣어 고정 세팅과 분리되는지 확인했다. 첫 화면부터 차량과 연습 구간 선택, 유효 완주 2회, 같은 차로 타임 어택, 고스트 3종 전환, 일시정지와 종료, 다시 접속한 뒤 복구로 무효 처리하는 순서다.

[입력 생성](../dev/legends/inputs.ts)은 시뮬레이션 시드 71, 운전자 시드 731, 주행 강도 0.8이다. 가상 패드의 데드존을 거치는 축 값, 키와 상대 마우스 이동을 60Hz로 만들어 120Hz 물리에서 예상 랩과 고스트를 구했다. [Chrome 입력](../dev/legends/controls.ts)은 배포용 빌드의 키·마우스·패드 처리에 같은 값을 전달한다. 화면 갱신 시각을 고정하므로 이 검사의 경과 시간은 실제 렌더링 성능 판정에 쓰지 않는다.

[Chrome 12건](data/legends/menu/controls.json)의 연습 시간 24개는 모두 예상 시간과 표시 단위까지 맞았다. 첫 유효 랩에서 최고 시간·세 섹터·10m마다의 시간표와 고스트 바이트가 일치했고 재접속과 무효 처리 후에도 같았다. 북쪽에서는 7:34.026과 8:02.937이 Bronze, 7:52.127과 8:05.923이 미획득이었다. GP와 남쪽 8건은 메달이 없었다. 영업·면허와 설정 저장은 검사 전후 문자열 전체가 같았다. 최대 91드로우, 브라우저 오류 0건이다.

[저장과 요청 복구](data/legends/menu/storage.json)는 각 렌더러에서 별도로 확인했다. 코스와 AI 요청 실패는 브라우저에서 최초 요청을 한 번씩 거부하고 원래의 전송 경로로 재시도했다. 저장 실패는 해당 기록의 쓰기만 용량 예외로 중단했다.

| [남쪽 구간을 반복한 뒤 결과](data/legends/menu/practice.webp) | [영어판 북쪽 일시정지와 섹터 기록](data/legends/menu/paused.webp) |
| --- | --- |
| ![한국어 구간 연습](data/legends/menu/practice.webp) | ![영어판 일시정지](data/legends/menu/paused.webp) |

초기 검사에서 첫 화면을 그린 직후 패드 입력을 놓치는 문제가 있어 화면이 뜰 때 바로 입력 감시를 시작한다. macOS의 선택 상자는 키보드로 항목 이름을 입력해 선택했고 마우스 포인터가 주행 화면에 고정된 동안에는 G와 Esc를 썼다. AI를 불러오지 못한 경우와 한쪽 저장소에만 기록이 남을 때의 안내도 나눴다.

<a id="replay"></a>

## 재현

`npm ci` 뒤 아래를 실행한다. 일반 차량은 [7e581ea에서 만든 입력](legends-physics.md#분리와-재생)을 같은 위치에 둔다. `controls.ts --row=0,1,2`처럼 0부터 11 사이 행을 지정할 수 있다. `--check`는 생성 파일을 변경하지 않는다. 마지막 두 명령은 추가 계측이 들어간 임시 빌드로 일반 차량 저장과 V4 고속 시야를 재검사한다.

```sh
set -e
npm run verify
npm run package:qa
npm run test:browser:credits
npm run circuit:cars -- --check
npm run circuit:cars -- --legends --check
node --import tsx dev/legends/references.ts --check
for id in gp north south; do
  node --import tsx dev/legends/legacy.ts "$id" artifacts/legacy136 compare
done
export DRIVE_VIEWS_DIR=artifacts/legends/menu-final
node --import tsx dev/legends/drills.ts
node --import tsx dev/legends/drills.ts --all
node --import tsx dev/legends/controls.ts
node --import tsx dev/legends/storage.ts
npm run test:browser:circuit-controls
npm run test:browser:circuit -- --track=gp --storage
DRIVE_VIEWS_DIR=artifacts/legends/inspect141 node --import tsx dev/legends/inspect.ts evo
```

`npm run verify`는 83개 파일의 336개 검사와 타입·린트·포맷·모듈 경계를 통과했다. 기존 8대 × 3코스의 물리 3 입력 24개는 궤적·계측·고스트가 일치했다. 코스별 차량 그림은 일반 304,826바이트와 Legends 187,804바이트로 동일하게 재생성했고, 두 렌더러에서 출처 139건과 지도·고지문을 대조했다. 정적 파일은 11,625,646바이트로 1.39.5보다 701,886바이트 늘었다. 기존 Rapier 청크의 Vite 크기 경고는 남아 있다. QA ZIP은 49개 파일, 5,755,199바이트다. SHA-256은 `6e92375a2af1302478fb1a330633efdb07e957389a220068025d6b4c5edeca1b`이다. 전체 성능과 출시 후보는 [Phase 25](legends.md#phase-25)에서 별도로 확인한다.

Phase 24 통과. 필수 미실행과 미해결 결함은 없다. 사람 주행과 체감 평가, 외부 배포와 상업 출시는 하지 않았다.
