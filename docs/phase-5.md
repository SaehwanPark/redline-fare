# Phase 5 · Chrome에서 첫 운행과 복귀

[플레이](https://saehwanpark.github.io/redline-fare/) · [개발 기록](https://github.com/SaehwanPark/redline-fare/issues/6) · [로드맵](roadmap.md) · [거리와 주행 화면 비교](phase-4.md)

데스크톱 Chrome의 WebGPU와 WebGL2 폴백을 확인한다. **사람 주행 평가는 비동기·선택 사항이다.** 자동화로 확인한 화면, 입력과 정산을 기록하고 주관적 재미와 조작감은 미판정으로 둔다. 다른 브라우저와 itch.io 배포는 별도 검토한다.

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

[PR #14](https://github.com/SaehwanPark/redline-fare/pull/14)에서 시드 20261219의 기본 호출과 순정 FF Compact로 확인했다. 그림은 Chrome 159.0.8154.108의 WebGPU 경로를 WebP로 변환한 것이다. 시간과 금액은 특정 입력의 결과다.

- `npm run test:browser:first`는 첫 화면에서 26초 이상 기다린다. 두 경로 모두 첫 25초짜리 제안은 시작 후에만 줄었고, 그 전에 음원 요청이나 게임 저장이 없었다. 120프레임의 타이틀 표본에서 최대 62드로우를 기록했다. 시스템의 모션 줄이기를 켠 화면은 750ms 간격으로 두 번 캡처해 픽셀이 일치했다.
- `npm run test:browser:rides`와 `-- --webgl2`는 실제 키 입력을 50ms씩 재생한다. 접근·정렬·만족도·정산 항목과 재접속을 확인한다. 자동 운전자는 정렬 중 이미 가속해 대기를 건너뛴다. 대기 중 출발 안내는 별도 재생에서 가속을 풀고 확인했다. 정산 비교용 키 순서는 바꾸지 않았다.
- 필라델피아 1260×540에서 경로별 16,414프레임, 최대 76드로우, 정산 $86 + $245 + $435 = $766이었다. 미니 시티 960×540에서는 경로별 6,336프레임, 최대 57드로우, 정산 $5 + $31 + $51 = $87이었고 필라델피아에 저장되지 않았다. 가속 재생은 실시간 성능의 기준으로 쓰지 않는다.
- `npm run test:browser -- chrome fallback`으로 차고·탭 간 저장 충돌·포인터 잠금 허용 및 거부를 확인했다. `npm run test:browser:visibility`로 네 시간대의 노면과 차체, 건물 밝기를 확인했다. 첫 조작 안내가 벽을 덮는 영역은 제외하고 y=158~210에서 같은 건물 벽을 측정했다.
- 1280×720에서 3D 해상도 100%와 80%를 비교했다. DPR 2에서 속도계의 CSS 기울임 변환을 쓰면 198×134 영역의 73픽셀이 최대 RGB 2단계 달랐다. 그림자를 끄고도 6픽셀에서 차이가 남았다. 글꼴 자체를 기울이는 방식으로 바꾸고 그림자를 다시 켰다. [비교용 캡처](../dev/browser/streets.ts)는 원본을 저장한 뒤 3D 배경과 반투명 카드 배경만 분리한다. DPR 1·2, 두 렌더러, 네 구역의 속도 숫자·안내판·미니맵 48쌍이 모두 일치했다.

지도 데이터 © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) · ODbL 1.0. 이미지의 게임 요소와 글꼴은 [에셋 목록](../ASSETS_LICENSE.md)에 기록했다.
