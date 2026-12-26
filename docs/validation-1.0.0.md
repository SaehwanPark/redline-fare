# Redline Fare v1.0.0 · 데스크톱 Chrome 검증

> 이 기록은 제목 변경 전 버전을 기준으로 한다. 당시 빌드를 재현할 수 있도록 파일명과 저장 키, 환경 변수는 원래 표기를 유지했다. 현재 빌드 명령은 [README](../README.md)를 참고한다.

[플레이](https://saehwanpark.github.io/drive-lets-drive/) · [운행과 저장 안내](phase-5.md) · [시청각 비교](phase-4.md) · [로드맵](roadmap.md) · [작업 기록](https://github.com/SaehwanPark/drive-lets-drive/issues/6) · [릴리스와 측정 원본](https://github.com/SaehwanPark/drive-lets-drive/releases/tag/v1.0.0)

[출시 후보 bf553d7](https://github.com/SaehwanPark/drive-lets-drive/commit/bf553d732c3c3042983c89f409ae013a80b5563f)의 게임·의존성·배포 파일을 고정했다. [PR #19](https://github.com/SaehwanPark/drive-lets-drive/pull/19)에서 프레임 간격과 실제 시간 연속 재생을 별도로 검증했다. 개발용 시뮬레이션과 계측용 빌드의 결과는 배포 ZIP에서 확인한 동작과 구분했다.

**사람 주행 평가는 비동기·선택 사항이다.** 이번에는 실시하지 않았다. 손맛, 체감 속도, 피로, 재미, 첫 이용자의 이해도는 미판정이다. [평가 기록지](human-playtest.md)는 나중에 사용할 수 있다. 다른 브라우저와 itch.io 배포는 범위에서 제외했다.

## 환경과 배포 파일

- Apple M3 Max 통합 GPU, macOS 27.3, 데스크톱 Google Chrome 159.0.8154.108. WebGPU 기본 경로와 `navigator.gpu`를 사용할 수 없도록 한 WebGL2 폴백에서 실제 백엔드를 확인했다. 이 기기는 고성능 노트북이다. 보급형 내장 GPU의 결과까지 보장하지 않는다.
- Node.js 26.15.1과 독립된 Node.js 22.24.0 환경에서 같은 잠금 파일로 빌드했다. 각각 `npm run verify`에서 포맷, 린트, 타입, 27개 파일의 113개 테스트, 빌드와 경계 검사가 통과했다. 프로덕션 모듈 112개를 검사했고 모듈 경계 위반은 0건이다.
- [배포 파일 검사](../scripts/shipping.ts)와 [ZIP 검사](../scripts/package-qa.py)로 개발 전용 MCP·테스트 코드의 격리와 매니페스트, 지도, 고지문을 확인했다. Node 두 환경의 출시 ZIP과 QA ZIP의 바이트가 같고, 압축 해제본의 파일과 `dist`가 일치한다.

| 검사 대상 | 결과 | 기준 |
| --- | ---: | ---: |
| 정적 파일 19개 합계 | 8,410,667바이트 | 20MiB 이하 |
| Chrome 로컬 첫 화면, 캐시 없음 | 양쪽 모두 응답 9개, 2,113,416바이트 | 20MB 이하 |
| `philly-fare-1.0.0.zip` | 4,080,834바이트 | 50MB 이하 |

출시 ZIP의 SHA-256은 `c4db9c26d2edc636d4782a07457f6469ad0b5f932ca48a0012b410f88b81b014`이다. 첫 화면의 전송량은 [Chrome 네트워크 응답](../dev/browser/cold.ts) 기준이다. 사용자 입력 뒤 불러오는 라디오 등은 파일 합계와 ZIP에 포함한다.

[README의 Python 서버 실행 절차](../README.md#로컬에서-실행하기)도 빈 폴더에서 확인했다. 압축을 풀고 `127.0.0.1:8751/philly-fare-1.0.0/` 아래 파일 19개의 해시를 대조했다. 기본 실행 옵션과 성능 검사 옵션 양쪽에서 WebGPU는 Apple Metal 3, WebGL2는 ANGLE Metal의 Apple M3 Max를 보고했다. 네 번 모두 호출을 수락하고 20km/h 이상 가속한 뒤 일시정지했다.

## 시뮬레이션과 운송 회귀

| 검사 | 결과 |
| --- | --- |
| `headless:smoke`, `test:mcp` | 120Hz 360틱, 실제 stdio 도구 9개 통과 |
| `playtest -- --phase=all`, `soak` | 화이트박스 30/30, 미니 시티 8/8, 필라델피아 7/7. 소크의 위치 보정 16건과 모의 수입은 아래 운행 집계에서 제외 |
| `test:handling` | 8차종 × 9설정 × 3노면 216건, VIP 감점 비교 72건 |
| `test:journeys` | 미니 시티 27건, 실제 배차 20건으로 두 번째 차량 구매, 복원 뒤 1건 더 정산 |
| `test:matrix` | 순정 128건 순수입 합계 23,844달러, 부품 모두 2단계 128건 22,453달러. 교착 412건 전부 해소 |
| `test:anchors` | 기본 44개 경로 44/44, 교착 54건 전부 해소 |
| `test:long-journeys` | 8차종 × 3시드로 기본 위치에서 자연 배차. 각 2시간 이상, 총 21,253,928틱, 684건 정산. 교착 1,800건 전부 해소, 운전자 후진 1회 |

장기 주행의 시간은 120Hz 시뮬레이션 기준이다. 24회 중 가장 짧은 주행은 865,774틱이었다. 자동 운전자의 입력으로 얻은 수입은 플레이어의 예상 수입이나 부품의 우열을 뜻하지 않는다.

두 Node 환경에서 공통 파일 5개, 기본 앵커 검사 45개, 조건별 운행 257개, 기본·혼합 순서쌍 각 1,893개, 장기 운행 25개를 비교했다. 실행마다 생성하는 `sweepId`를 제외한 **4,118개 JSON의 내용이 모두 일치했다.** 여기에는 각 묶음의 요약 파일이 포함된다. Node 22의 독립 사본에는 [원본 커밋](../dev/headless/revision.ts)을 `SOURCE_REVISION`에 적었다. 이 환경에서 시드 20261219, 1337, 99999로 각각 화이트박스 30건과 미니 시티 8건도 통과했다.

### 전체 경로와 도착 시각

[44개 지점의 서로 다른 출발·도착 순서쌍](../dev/headless/anchors.ts)을 두 번씩 검사했다. 각 회차의 첫 배치 이후 위치 보정, 리셋이나 시간 초과 없이 하차하고 정산해야 완주다. 승객이 요청한 도착 시각을 넘겨도 정산할 수 있으므로 정시 도착은 따로 집계했다.

| 조건 | 완주 | 정시 도착 | 해소한 교착 | 우회 | 틱 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 순정 FF, 일반/VIP | 1,892/1,892 | 1,858 | 2,618/2,618 | 872 | 30,836,541 |
| 혼합 | 1,892/1,892 | 1,711 | 2,993/2,993 | 738 | 30,839,394 |

혼합 검사는 8차종 × 4시간대 × 3주행 모드 × 3승객 티어 × 3부품 설정의 864가지 조합을 경로마다 하나씩 배정했다. 700개 조합은 두 번씩, 164개는 세 번씩 실행했다. 지연 181건 중 지각 임박 승객이 118건, 스릴 승객이 52건, 일반/VIP가 11건이었다. 노선과 조건이 함께 바뀌므로 이 수치만으로 특정 차량이나 설정의 영향을 분리할 수 없다.

## 압축 해제본을 연 Chrome

| 항목 | 확인한 결과 |
| --- | --- |
| 타이틀·첫 호출 | 26초 기다린 뒤에도 $133 제안과 초기 상태 유지. 시작 후 안내, 즉시 수락과 차고 복귀 확인 |
| 정산과 저장 | 각 렌더러에서 미니 시티 3건과 필라델피아 3건 연속 정산. 잔액 87달러와 766달러. 최대 57콜, 76콜 |
| 입력·설정·복귀 | 마우스와 키보드 감도, 화면 배율과 HUD 크기, 음량 저장, 일시정지와 리스폰. 다른 출처의 iframe에서 포인터 잠금 해제 및 거부, 입력과 소리 복귀 확인 |
| 정지 화면 | 동작 줄이기 타이틀과 일시정지는 각각 120회 표시 주기 동안 추가 그리기 0회. 복귀 후 60/60회 갱신 |
| 백업·복원 | 20건, 27달러, 보유 차량 2대. 두 경로 각각 잘못된 입력 5종을 거부하고 취소·되돌리기·저장 공간 부족·다른 탭의 변경·손상된 기존 저장을 확인 |
| 크레딧 | 에셋 25개와 라이선스 6건, 지도·고지문 다운로드 대조 |
| 네 시간대 | 낮·노을·심야·아침의 도로, 차체, 보도와 벽 밝기 기록. 8개 장면에서 최대 70콜 |

[첫 화면과 운행 안내](phase-5.md), [개발 중 관찰한 결함·수정과 당시 측정](phase-4.md), [v0.4.1 기준선](validation-0.4.1.md)을 함께 참고할 수 있다.

별도로 동작 줄이기를 켠 타이틀에서 차고·설정·백업·크레딧을 각 25회씩 열고 닫았다. 각 렌더러에서 100회 복귀 후 호출·가속·일시정지·재개가 정상 작동했다. 여섯 시점에 가비지 수집을 요청한 후 CDP가 보고한 노드 수 132개와 이벤트 리스너 수 32개가 유지됐다. 이 검사는 메뉴를 반복해도 남은 요소가 계속 늘지 않는지 확인한다.

## 30분 이상 실제 시간 연속 운행

[Chrome 실시간 재생](../dev/browser/endurance.ts)은 압축 해제본을 다른 출처의 960×540 iframe에서 열었다. [기본 출발점부터 기록한 키 입력](../dev/browser/keyboard.ts) 한 프레임은 50ms, 물리 6틱이다. 각 경로에서 실제 시간으로 30분 이상 재생하고 정산할 때마다 진행 기록 전체를 대조했다. 아래 경과 시간은 시작 후 여섯 번째 정산까지다.

| 렌더러 | 실제 경과 | 재생 프레임 | 최대 드로우 | 정산 후 저장 | 새로고침 | 오류 |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| WebGPU | 34분 33.698초 | 41,405 | 73 | 6/6 일치 | 일치 | 0 |
| WebGL2 | 34분 33.424초 | 41,405 | 73 | 6/6 일치 | 일치 | 0 |

- 두 경로에서 3,399 → 10,675 → 16,414 → 24,687 → 32,741 → 41,405번째 프레임에 정산했다. 잔액은 86 → 331 → 766 → 994 → 1,199 → 1,563달러였다.
- 페이지·콘솔·셰이더 오류와 크래시가 없었고, 다시 불러온 화면에 6건이 표시됐다. 입력 중 프레임별 그리기 명령 수는 모두 1~100회 범위에 들었다.
- `--fast` 사전 검사에는 같은 입력을 사용해 각각 91.366초와 35.209초가 걸렸다. 두 실시간 검사와 가속 검사의 시뮬레이션 시간은 모두 2,070.25초였다. 실제 FPS 판정에는 아래 주행을 사용했다.

## 퇴근길 실시간 성능

[계측용 빌드](../dev/browser/budget.ts)로 1280×720, DPR 1, 시드 20261219에서 8초를 예열하고 180초간 실제 주행했다. 프레임 간격은 500ms를 넘는 표본도 제외하지 않고 브라우저 표시 시각으로 집계했다. 네 번 모두 위치 보정 없이 청크를 10번 전환하고 한 건씩 정산했다.

| 렌더러와 조건 | 프레임 | 평균 FPS | p95 / p99 | 최대 간격 | 최대 드로우 | 80% 프레임 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGPU 기본 | 10,801 | 60.00 | 16.7 / 16.8ms | 16.8ms | 73 | 0 |
| WebGL2 기본 | 10,801 | 60.00 | 16.7 / 16.8ms | 16.8ms | 73 | 0 |
| WebGPU 해상도 조절 | 10,801 | 60.00 | 16.7 / 16.8ms | 16.8ms | 73 | 8,660 |
| WebGL2 해상도 조절 | 10,801 | 60.00 | 16.7 / 16.8ms | 16.8ms | 73 | 8,661 |

[해상도 조절 검사](../dev/browser/budget-observer.ts)는 주행 6~150초 사이에 조절기에 제공하는 신호만 최소 30ms로 높였다. 실제 렌더링·물리와 프레임 간격은 그대로 계측했다. 두 경로에서 모두 100 → 95 → 90 → 85 → 80%로 내려간 뒤 역순으로 복귀했다. 80% 구간의 p95와 p99도 16.7ms와 16.8ms였다. 이 실험은 부하 신호에 대한 반응과 해상도별 실제 프레임 비용을 확인한다. GPU가 실제로 포화되는 상황의 성능은 미판정이다.

총 43,204프레임에서 17ms 초과는 없었다. 각 주행에서 가장 긴 프레임이 나온 위치는 표 순서대로 `(298.56, -619.29)`, `(300.20, -619.29)`, `(294.83, -619.29)`, `(290.62, -619.29)`m다. [로드맵](roadmap.md)의 60Hz 목표(p95 ≤17ms, p99 ≤33.4ms, 최대 100콜)를 충족했다.

## 시야·음향·힙 할당

아래 항목에는 계측용 사본을 사용했다. 개발용 관측 코드는 배포하지 않는다.

- [시야](../dev/browser/streets.ts) — 두 렌더러에서 네 장면을 재현했다. 브로드·I-676 합류·파크웨이·올드 시티의 기준 위치 오차가 1cm 이내이고 해당 프레임의 드로우 콜은 차례로 69·63·66·64회였다. 3D 배율 100%와 80%에서 속도계·회전 안내·미니맵의 전경을 따로 비교했다. DPR 1과 2에서 배경 흐림 효과를 제외한 48쌍이 바이트 단위로 일치했다.
- [카메라](../dev/browser/camera-compare.ts) — 장면 네 곳 × 설정 네 가지 × 시점 25개로 400개 표본을 검사했다. 기본 카메라로 I-676에 합류할 때 25/25개 시점에서 안내점이 하나 이상 보였다. 올드 시티는 승차 구역 중앙이 차량에 가리는 시점이 4/25개 있었다. [연석 옆 승객 표식과 비교 장면](phase-4.md#카메라를-바꿔-확인한-합류-안내)을 함께 확인한다.
- [음향](../dev/browser/audio.ts) — 최대 동시 음원 16개. 좌회전 안내의 좌·우 RMS는 0.0738·0.0514, 우회전은 0.0450·0.0709였다. 미끄러짐이 커질 때 타이어 대역 신호가 0.0158에서 0.0310으로 증가했다. 음소거·일시정지에서 신호는 0이었다. 실제 운전 중 안내가 편하게 들리는지는 미판정이다.
- [할당](../dev/browser/allocations.ts) — 프로덕션과 자바스크립트 바이트가 일치하는 빌드에서 1,001~3,399번째 재생 프레임을 표집했다. CDP 표집 간격은 4,096바이트다. 물리 6틱을 진행하는 재생 프레임당 추정 할당은 WebGPU 97,781바이트, WebGL2 112,779바이트였다. Three.js와 Rapier 및 [차량 물리](../src/physics/vehicle-rig.ts#L595)·[교통](../src/traffic/traffic-manager.ts#L388)에서 할당이 관측됐다. **제로 할당 목표는 미달성이다.** 회수된 객체를 포함하므로 누수 여부는 이 표본으로 판정할 수 없다.

## 공개 배포 확인

[GitHub 릴리스](https://github.com/SaehwanPark/drive-lets-drive/releases/tag/v1.0.0)에 최종 배포 커밋, Actions 실행, 공개 주소의 검사 결과와 `philly-fare-1.0.0-evidence.zip`을 함께 제공한다. 압축을 풀면 `evidence/v1.0.0/package.json`에서 정적 파일의 해시를, `published/published.json`에서 루트와 개별 파일의 공개 응답 해시를 확인할 수 있다. `headless`의 경로별 기록과 `instrumented/budget`의 프레임 CSV, `zip/endurance`의 실시간 정산·저장 대조도 포함한다.

## 재현 순서

[저장소](https://github.com/SaehwanPark/drive-lets-drive)에서 v1.0.0 소스를 받아 Node.js 22.24.0 또는 26.15.1, Python 3, 데스크톱 Google Chrome으로 확인한다. 아래 명령은 저장소 루트에서 순서대로 실행한다. `test:driving`이 만들어 둔 저장 파일을 Chrome 구매·복구 검사에 사용한다.

```bash
npm ci
npm run verify
npm run package:release
npm run package:qa
npm run headless:smoke
npm run playtest -- --phase=all
npm run playtest -- --phase=all 1337
npm run playtest -- --phase=all 99999
npm run soak
npm run test:mcp
npm run test:driving
npm run test:anchors -- --all
npm run test:anchors -- --mixed
npm run test:long-journeys

python3 -m zipfile -e artifacts/philly-fare-1.0.0.zip artifacts/extracted
export PHILLY_BUILD_DIR="$PWD/artifacts/extracted"
npm run check:boundaries -- --dist="$PHILLY_BUILD_DIR"
npm run test:browser -- chrome fallback
npm run test:browser:rides
npm run test:browser:rides -- --webgl2
npm run test:browser:first
npm run test:browser:settings
npm run test:browser:backups
npm run test:browser:credits
npm run test:browser:idle
npm run test:browser:visibility
npm run test:browser:cold
npm run test:browser:endurance -- chrome
npm run test:browser:endurance -- chrome --webgl2
```

다음 검사는 같은 소스의 임시 빌드에서 진행한다. 프레임과 힙을 측정하는 동안 다른 장시간 검사를 함께 실행하지 않는다.

```bash
npm run test:browser:streets
npm run test:browser:streets -- --camera
npm run test:browser:streets -- --drs
npm run test:browser:streets -- --drs --hidpi
npm run test:browser:audio
npm run test:browser:allocations
npm run test:browser:budget
npm run test:browser:budget -- --drs
```

배포 뒤에는 [공개 파일 대조](../scripts/check-pages.mjs)로 루트 주소와 파일을 확인한다. 공개 사이트는 이후 `main`에 반영된 변경에 따라 달라질 수 있다. 로컬과 공개 주소의 결과를 모두 보관하려면 다시 실행하기 전에 `artifacts/browser`를 따로 복사한다.

```bash
export PHILLY_URL=https://saehwanpark.github.io/drive-lets-drive/
npm run check:pages
npm run test:browser:cold
npm run test:browser:first
npm run test:browser:settings
npm run test:browser:backups
npm run test:browser:credits
npm run test:browser:idle
npm run test:browser -- chrome fallback
npm run test:browser:rides
npm run test:browser:rides -- --webgl2
unset PHILLY_URL PHILLY_BUILD_DIR
```
