# 차량과 바퀴 · 1.27.0

[계획과 통과 조건](artwork.md#phase-13) · [기준 1.26.0](art-baseline.md) · [PR #118](https://github.com/SaehwanPark/redline-fare/pull/118) · [차량별 기록](metrics/1.27.0-vehicles.json.gz) · [휠 이벤트](metrics/1.27.0-wheel-events.json.gz) · [10장면과 도심 성능](metrics/1.27.0-art.json.gz) · [북쪽 성능](metrics/1.27.0-circuit-performance.json.gz)

2026-12-21에 Apple M3 Max와 Chrome 159.0.8154.108에서 측정했다. 구현 b4770a5, ZIP 5,038,124바이트, SHA-256 `6aa14c13b20c3a50949b5d470eefeb7ecc3e252b1743091d2e1c335e33939652`다. 도심 충돌체, 타이어·현가 설정, 120Hz 물리와 서킷 기록 버전 2는 그대로다.

## #101 · 순정 FF의 세 가지 후면

각 행은 같은 주행에서 잘라낸 **기존 / 무광에 가까운 시안 / 채택한 시안**이다. 위에서부터 브로드 한낮, GP 직선 한낮, 북쪽 심야 순이다. 원본 1280×720의 (508,430)부터 264×240을 원래 해상도로 나열했다. 도심은 시드 20261219와 Comfort, 서킷은 71과 Sport다. HUD와 보조 설정은 [기준과 같다](art-baseline.md).

![브로드의 차체 반사와 창](images/art/1.27.0/draft-broad.png)
![GP에서 차체와 숲의 경계](images/art/1.27.0/draft-S1.png)
![북쪽 야간의 등화와 후면 유리](images/art/1.27.0/draft-S5.png)

| 장면 | 기존 콜 / 삼각형 | 단순화 | 채택 | 판정 근거 |
| --- | ---: | ---: | ---: | --- |
| C1 | 78 / 416,469 | 78 / 416,469 | 79 / 433,215 | 가운데는 지붕에서 주변 건물의 윤곽이 사라진다. 오른쪽은 지붕의 밝은 띠가 스포일러에서 끊기고 뒷유리의 열선과 건물 반사가 나뉜다. |
| S1 | 35 / 199,666 | 35 / 198,290 | 36 / 198,854 | 유리의 휜 윤곽, 숲의 반사, 해치의 패널 경계를 유지한다. 지붕과 유리의 반사 강도를 따로 정했다. |
| S5 | 36 / 118,692 | 36 / 116,628 | 37 / 117,040 | 양옆까지 돌아가는 미등과 보조 제동등이 서로 다른 높이에 남는다. 하단 디퓨저는 그늘에 묻히므로 제동 단서로 쓰지 않는다. |

표는 WebGPU 전체 장면의 값이다. 두 백엔드 총 18장에서 주행 상태·시점과 각 안내 영역의 연속 투영이 같다. 가운데는 [1.26.0에서 코스용 장식과 반사를 줄인 시안](../dev/art/low-gloss.patch)이다. 도심에는 주변 교통의 변화도 포함됐다. 선택한 곡면과 패널은 Three.js로 생성해 모든 차량에 적용했다. 확대 중 처음 발견한 범퍼 모서리의 빈틈을 닫았다. 기존 전장·미러 폭과 휠 중심, 차고 교체 뒤 축간거리와 트레드는 [형상](../tests/vehicle-visuals.test.ts)과 [차량 조립 검사](../tests/vehicle-rig.test.ts)에서 확인한다. 차량 한 대의 차체와 바퀴는 10,664~11,688삼각형이다.

## #102 · 네 바퀴와 접지 그림자

[마운트 보간](../src/renderer/wheel-contact.ts)은 물리 틱 직전의 접지점을 그대로 따라갈 때 생기는 진행 방향 지연을 없앤다. 보간한 차체에서 각 바퀴의 축을 찾고, 그 축 위에서 접선 평면과 중심의 거리를 타이어 반경으로 맞춘다. 마지막 접지 틱에서 차체가 들릴 때만 최대 12mm의 신장 여유를 둔다. 공중에서는 완전히 늘어난 자리에 두고 해당 접지 그림자를 끈다. 네 그림자는 한 번에 그린다.

왼쪽이 1.26.0, 오른쪽이 1.27.0이다. 각 링크는 위부터 진입·기동·이후의 세 틱을 보여 준다. 120Hz 시드 71, 순정 Comfort, 첫 위치와 속도만 정한 검사다. 옆에서 볼 수 있게 고정한 개발용 카메라와 실제 주행 시점을 분리했다.

| FF 사진 | 시작점과 자극 | 비교한 틱 | 결과 |
| --- | --- | --- | --- |
| [급제동](images/art/1.27.0/wheel-brake.jpg) | GP 표본 12, 31m/s에서 26틱부터 제동 | 18, 47, 114 | 차체 앞부분이 내려가도 휠 축을 따라간다. 측면까지 제동등이 보인다. |
| [연석](images/art/1.27.0/wheel-kerb.jpg) | GP 1,255, 17m/s, 오른쪽으로 2.12m/s | 49, 80, 151 | 오른쪽 바퀴가 흰색·적색 경계를 순서대로 밟는다. 전 차종 연석 판정은 각 35~78바퀴·틱이다. |
| [뱅크](images/art/1.27.0/wheel-bank.jpg) | 북쪽 3,749, 12m/s, 조향 0.16 | 10, 62, 120 | 콘크리트 법선에 바퀴가 맞고 차체는 별도로 기울어진다. |
| [정상과 착지](images/art/1.27.0/wheel-crest.jpg) | 남쪽 1,724, 63m/s로 이륙을 유도한 시험 | 22, 70, 101 | 70틱에서 네 바퀴가 모두 뜬다. 차체 아래의 옅은 그림자는 남고 접지 그림자만 사라진다. |

- [8차종 계측](../dev/art/wheels.ts)의 5,432틱을 각각 보간 0·0.5·1에서 확인했다. 65,184개 바퀴 자세에서 마운트 축 이탈은 최대 5.79×10⁻¹³m, 접지 중심의 반경 오차는 1.17×10⁻¹³m 이하다. 처짐과 조향에 따른 바퀴의 회전 범위를 감싸는 구와 아치 안쪽 현 사이에 최소 15.86mm가 남았다.
- 회전·좌우 반전·차종별 배율을 적용한 메시의 **모든 정점**을 접선 평면에 투영했다. 그중 가장 낮은 점의 부호 있는 거리는 −0.000015~+1.637mm다. 32각 트레드의 현과 원호 차이를 포함해 2mm 이내다. 연석 모서리 양쪽의 실제 고무 변형은 모델링하지 않는다.
- 32조건에서 표시를 하지 않은 대조 주행과 표시를 켠 주행의 120Hz 해시가 일치했다. 자세, 회전 속도, 하중 이동, 바퀴별 태그·슬립·하중·접촉 순서를 포함한다. 두 Chrome 경로의 FF 24쌍은 카메라와 바퀴 스냅샷이 같았다. Node와 Chrome 사이에서만 수치 계산의 상대 오차 10⁻¹² 이내를 허용한다.

[실제 랩의 바퀴 추적](metrics/1.27.0-wheel-stress.json.gz)도 추가했다. 시드 71, 아날로그, 세 코스와 세 모드, 순정·전 부품 2단계의 8차종으로 144번 완주했다. 처음부터 끝까지 7,326,806틱에서 각 바퀴에 세 번씩 자세를 적용했다. 87,921,672개 자세 중 아치 여유 하한이 가장 작은 구간은 북쪽 7,479.885m의 순정 RR Classic, Drift, 오른쪽 뒤, 35,339틱이었다. 회전 범위를 감싼 구로 계산한 여유가 3.381mm였다. 접지 중 중심의 반경 오차는 최대 1.26×10⁻¹³m였다. 비접지는 북쪽 FR Grand와 남쪽 FR Coupe의 전 부품 2단계에서 한 바퀴·틱씩 있었다. 이 구간에서도 그림자 수가 접지한 바퀴 수와 같았다.

## #103 · 8차종, 교통과 고스트

[추적 시점](images/art/1.27.0/fleet-chase.jpg)과 [보닛 시점](images/art/1.27.0/fleet-hood.jpg)은 아래 표의 차종 순서다. 각 행은 낮 기존·후보, 심야 기존·후보다. GP 1랩과 북쪽 2랩에서 추적을 찍고 V 키 전환 두 틱 뒤의 보닛을 다시 대조했다. 두 렌더러의 64쌍에서 입력과 궤적, 카메라, 차체와 바퀴 상태가 같았다. 고스트가 나온 32쌍은 불투명도 0.44, 깊이 쓰기 해제, 충돌 0건이다. [차량 선택 이미지](../public/circuits/cars.webp)는 게임 메시로 다시 생성했으며 같은 장치에서 다시 만든 304,826바이트와 일치했다.

![차선 변경 예고와 제동 전후의 주변 차량](images/art/1.27.0/traffic.jpg)

세단·해치백·버스는 차체 형상과 유리 영역을 나누고 바퀴 회전은 차량 슬롯마다 추적한다. 같은 960×540의 차선 변경·제동 재생에서 경고 2틱, 이동 213틱, 제동 420틱이 유지됐다. 두 경로 각각 46장에서 중앙 정지등 주변 (460,246) 40×20의 적색 픽셀은 제동 38장에만 52~87개였다. 활성 방향지시등은 [회전한 버스와 뒤차 시점](../tests/npc-lights.test.ts)에서도 확인했다.

### 주행 응답

아래는 순정 Sport, 아날로그, 시드 71이다. 북쪽에서 130→80km/h 제동 거리와 18,420m의 조향 개시 후 180틱의 요 각속도 오차 p95, GP 2,630m에서 탈출 속도를 비교했다. 수치는 변경 전후 같다.

| 차종 | 제동 m | 회전 오차 °/s | 탈출 km/h |
| --- | ---: | ---: | ---: |
| FF Compact | 36.62 | 6.26 | 99.64 |
| FF Executive | 37.01 | 5.78 | 100.78 |
| FR Coupe | 34.50 | 6.06 | 109.82 |
| FR Grand | 33.80 | 5.97 | 114.23 |
| AWD Hatch | 34.31 | 6.22 | 110.06 |
| AWD Rally | 32.30 | 6.89 | 121.16 |
| RR Targa | 32.62 | 6.78 | 114.49 |
| RR Classic | 32.52 | 6.89 | 119.26 |

[기준 기동 720건](metrics/1.25.0-exercises.json.gz)과 [별도 구간 720건](metrics/1.25.0-candidate-hold-exercises.json.gz)을 각각 다시 주행하고 120Hz 입력을 재생했다. 두 시드에서 모든 결과 행이 기준과 일치했다. 도심 직선 144건, 노면 전환 96건, 코너링과 재가속 균형 검사도 통과했다. 교통 직진·회전 각 3,600틱에서 새로 나타난 차량은 없었다. 8차종 × 8시드와 두 화면비에서 시야를 검사하고 건물에 가린 사례 16건과 노출한 대조 16건을 렌더러별로 구분했다.

| 배포 ZIP의 추가 검사 | 차종 | 랩 초 | 섹터 초 | 고스트 바이트 |
| --- | --- | ---: | --- | ---: |
| GP 패드 20·30·60·120Hz | FF Compact | 222.180 | 74.139 / 73.758 / 74.283 | 31,150 |
| 북쪽 키보드 | RR Classic | 773.878 | 264.011 / 273.868 / 235.998 | 108,388 |
| 남쪽 마우스 | AWD Hatch | 280.795 | 92.323 / 102.850 / 85.622 | 39,354 |

Chrome의 12회 모두 120Hz 대조 주행과 기록·고스트가 바이트까지 일치했다. 이 표는 가상 시계로 입력을 재생한 결과다. 별도로 렌더러별 코스 재진입 48회, 패드 선택과 소리 켜기, GP 이탈 후 유효 랩, 저장소 용량 초과와 손상을 점검했다.

[도심 운송과 교통](metrics/1.27.0-traffic.json.gz)에서 순정·전 부품 2단계 각 128회와 44개 경로를 완주했다. 감지한 교착 190건과 48건을 모두 해소했다. 교통만 분리한 위험 접근 88건은 [기존 정면 접근 기준](road-tests.md#41-npc의-위험-접근-대응--1110)을 통과했다. 의도적으로 계속 정면 돌진한 6건에만 접촉이 있었다. 초기 배치 2,000회에서 겹침은 없었다. ZIP의 WebGPU 한국어와 WebGL2 영어에서 미니 시티 4,605프레임과 필라델피아 21:9의 15,139프레임에 걸쳐 모든 프레임의 호출 수가 같았다. 각각 최대 59·88콜이었다. 필라델피아에서 세 번 운송하고 638달러로 정산해 재접속을 확인했다.

## 10장면 비교

좌측이 1.26.0, 우측이 1.27.0이다. 표의 거리는 촬영 구간에서 15점 모두가 차체 상자 밖과 화면 안에 들어온 표본 중 가장 먼 지점이다. 대비는 보호 영역의 휘도 p98−p2로, 변화가 있는 S5는 전후를 표기했다. 장면 내 목표와 관찰을 [기존 판정 기준](art-baseline.md)에 비춰 각 행을 확인했다.

| 장면 | WebGPU | WebGL2 | 목표와 양쪽의 판정 근거 | 거리 m | 대비 |
| --- | --- | --- | --- | ---: | ---: |
| C1 | [브로드](images/art/1.27.0/broad-webgpu.jpg) | [비교](images/art/1.27.0/broad-webgl2.jpg) | 지붕에서 건물 반사가 갈라진다. 시청과 교차로의 흰선은 유지된다. | 48.65 | 148.1 |
| C2 | [합류](images/art/1.27.0/merge-webgpu.jpg) | [비교](images/art/1.27.0/merge-webgl2.jpg) | 미등이 뒤 모서리를 따라 이어진다. 차선은 그대로이며 이 틱에 없는 인접 차는 별도 교통 재생에서 확인했다. | 50.00 | 164.4 |
| C3 | [파크웨이](images/art/1.27.0/parkway-webgpu.jpg) | [비교](images/art/1.27.0/parkway-webgl2.jpg) | 낮은 해가 비치는 지붕과 어두운 유리 경계가 갈린다. 횡단보도와 후미등을 식별한다. | 49.81 | 100.6 |
| C4 | [올드 시티](images/art/1.27.0/old-city-webgpu.jpg) | [비교](images/art/1.27.0/old-city-webgl2.jpg) | 좌우 제동등의 모양과 높은 보조등이 나뉜다. 승차 아이콘과 연석은 유지된다. | 38.98 | 198.9 |
| S1 | [GP 피트](images/art/1.27.0/S1-webgpu.jpg) | [비교](images/art/1.27.0/S1-webgl2.jpg) | 후면 유리에 숲이 맺힌다. 계측선 상단과 그리드 흰선이 보인다. | 115.24 | 204.3 |
| S2 | [제동](images/art/1.27.0/S2-webgpu.jpg) | [비교](images/art/1.27.0/S2-webgl2.jpg) | 유리와 해치 사이에 이음새가 남고 100m 표지와 정점 안내가 보인다. | 115.58 | 212.1 |
| S3 | [고속](images/art/1.27.0/S3-webgpu.jpg) | [비교](images/art/1.27.0/S3-webgl2.jpg) | 뒤 범퍼 아래 바퀴 그림자가 양쪽에 남는다. 정상의 차선이 이어진다. | 115.39 | 185.4 |
| S4 | [카루셀](images/art/1.27.0/S4-webgpu.jpg) | [비교](images/art/1.27.0/S4-webgl2.jpg) | 뱅크를 따라 차체와 바퀴가 기울고 바닥 줄눈과 탈출 단서가 남는다. | 57.29 | 119.2 / 118.9 |
| S5 | [심야](images/art/1.27.0/S5-webgpu.jpg) | [비교](images/art/1.27.0/S5-webgl2.jpg) | 앞차의 청록색 고스트 너머로 노면이 보인다. 양쪽 방호벽과 흰선을 구별한다. | 115.01 | 129.8→129.6 |
| S6 | [경사](images/art/1.27.0/S6-webgpu.jpg) | [비교](images/art/1.27.0/S6-webgl2.jpg) | 밝은 정상과 어두운 후면의 경계가 나뉜다. 목책과 도로 폭이 보인다. | 115.79 | 196.5 |

20쌍 모두 운전자 입력, 자세, 바퀴별 하중과 슬립을 포함한 궤적, 카메라가 같다. 충돌 1,056조건 × 2회도 [기준 원자료](metrics/1.26.0-art-impacts.json.gz)와 파일 해시까지 같다. 추가로 5프레임마다 실제 도장·유리·바퀴 메시를 향해 광선을 보냈다. [15점별 가림 기록](metrics/1.27.0-silhouette.json.gz)의 화면 내 28,709개 지점 중 두 버전 모두 C2 145개와 C3 160개만 가렸다. 각 렌더러에서 새로 가린 지점은 0개다. 이 값은 차량 자체의 가림이며 주변 건물, HUD와 조명의 영향을 따로 화면에서 확인했다.

동일 후보를 가림 검사와 함께 다시 촬영해 보니 20장 중 17장은 RGB가 모두 같았다. S3 WebGPU 12픽셀, S3 WebGL2 2픽셀, S5 WebGPU 6픽셀에서만 최대 한 단계 차이가 났다.

### 재생 프레임당 추정 할당량

프로덕션과 JS 바이트가 같은 임시 빌드에서 1,001~3,348번째 첫 운송 프레임을 표집했다. 한 재생 프레임은 물리 6틱이다. CDP 표집 간격은 4,096바이트이며 회수된 객체를 포함한다.

| 경로 | 1.26.0 렌더러 코드 | 중간 6c5a089 | 1.27.0 렌더러 코드 | 전체 전→후 |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | 1,663 | 2,614 | 1,623 | 109,679→110,337 |
| WebGL2 | 1,719 | 2,506 | 1,616 | 125,081→125,832 |

중간 시안에서 접지 버퍼와 NPC 등화 계산에 새 표본이 잡혔다. 접지 정점을 버퍼에 직접 쓰고 등화 장착 행렬을 재사용했다. NPC 휠 행렬도 직접 작성하는 실험에서는 개선을 못 봐 기존 변환을 유지했다. 최종 빌드의 두 변경 함수에서 반올림한 추정치는 각각 0바이트다. 교통 차체는 TSL로 도장·유리·장식을 한 번에 그려 별도 재생의 최대 콜을 중간 59에서 57로 줄였다. Three.js와 Rapier 등을 포함한 전체 할당과 표집 오차가 남는다. 전체 제로 할당과 장기 누수 여부를 이 표로 판정할 수 없다.

<a id="replay"></a>

## 재현

Node, npm, 데스크톱 Chrome과 FFmpeg를 사용한다. 다음 명령의 `base`는 [1.26.0의 원본 폴더](art-baseline.md#100-이후-판정)다. 1.27.0 구현에 이 PR의 개발용 계측기까지 있는 소스에서 실행한다. 각 체크아웃에서 `npm ci`와 `npm run package:release`를 먼저 한다. 구현과 근거 문서의 커밋은 다르므로 다시 만든 패키지는 SHA-256으로 대조한다. 한 후보의 모든 계측을 마칠 때까지 소스와 커밋을 유지한다.

```sh
base="$PWD/artifacts/art/p12"
run="$PWD/artifacts/art/p13f"
simple="$PWD/artifacts/art/simple"
export REDLINE_VIEWS_DIR="$run"
npm run art:city
npm run art:circuit
npm run art:contacts
npm run art:compare -- "$base" "$run"
npm run art:gate -- "$base" "$run" --preflight
npm run art:wheels
node --import tsx dev/art/wheel-laps.ts --stress
npm run test:straight
npm run test:cornering
npm run test:reaccel -- --balance
npm run test:driving
npm run test:conflicts
npm run test:continuity
npm run test:circuit:diagnostics -- --case=exit
npm run test:circuit:diagnostics -- --repeat --record --out="$run/exercises"
npm run test:circuit:diagnostics -- --repeat --record --holdout --out="$run/holdout"
unset REDLINE_VIEWS_DIR
```

단순화 시안은 `1c04441`을 별도 폴더에 풀어 `patch -p1 < /경로/dev/art/low-gloss.patch`를 적용한 뒤 패키지를 만든다. 이 시안의 ZIP은 `8475ed15107ae1ddc9bc72c2a2399f89145c30c6b0a4dc44bef4b7b173585210`이다. 그 폴더에서 `REDLINE_VIEWS_DIR="$simple" npm run art:city -- broad`와 `REDLINE_VIEWS_DIR="$simple" npm run art:circuit -- S1 S5`를 실행한다.

차량·추가 가림 검사는 패치하지 않은 `1c04441`과 1.27.0에서 순서대로 한다. 이전 버전에는 이 PR의 `dev/art/{fleet,mounts,trace,sight,circuit}.ts`와 `dev/browser/{streets,quality-run,conflicts}.ts`만 복사한다. Git 메타데이터가 없는 소스에는 루트의 `SOURCE_REVISION`에 원본 커밋 전체 해시를 쓴다. 각 버전에서 만든 ZIP을 해당 체크아웃의 `artifacts`에 둔다. 아래 첫 블록을 기존·후보 순으로 한 번씩 실행한다. `run`과 `base`는 처음 지정한 절대 경로를 쓴다.

```sh
out="$base"
unset REDLINE_COMPARE_DIR
# 후보 폴더에서는 위 두 줄 다음에 out="$run" 과 export REDLINE_COMPARE_DIR="$base/fleet" 를 실행한다.
export REDLINE_WHEEL_RUN="$run/wheels.json.gz"
REDLINE_VIEWS_DIR="$out/fleet" node --import tsx dev/art/fleet.ts
REDLINE_VIEWS_DIR="$out/fleet" node --import tsx dev/art/fleet.ts --mounts
REDLINE_VIEWS_DIR="$out/npc" npm run test:browser:conflicts -- --stills
REDLINE_VIEWS_DIR="$out/mesh" npm run art:city -- --mesh
REDLINE_VIEWS_DIR="$out/mesh" npm run art:circuit -- --mesh
npm run test:browser:allocations
mkdir -p "$out/allocations"
cp artifacts/browser/allocations/*.json "$out/allocations/"
```

후보 폴더에서 가림과 생산 빌드를 비교한다. 서버에 별도로 올리지 않고 ZIP을 풀어 재생한다.

```sh
unset REDLINE_COMPARE_DIR REDLINE_WHEEL_RUN
npm run art:compare -- "$run" "$run/mesh" --repeat
npm run art:compare -- "$base/mesh" "$run/mesh"
node scripts/art-silhouette.mjs "$base" "$run"
npm run test:browser:continuity -- --routes
npm run circuit:cars -- --check
npm run test:browser:circuit-controls -- --repeat
npm run test:browser:circuit -- --track=gp --storage
unzip -q artifacts/redline-fare-1.27.0.zip -d "$run/site"
export REDLINE_BUILD_DIR="$run/site"
npm run test:browser:rides -- --ko
npm run test:browser:rides -- --webgl2
npm run test:browser:circuit-production -- --track=gp --refresh --out="$run/refresh"
npm run test:browser:circuit-production -- --track=north --device=keyboard --out="$run/north"
npm run test:browser:circuit-production -- --track=south --device=mouse --out="$run/south"
unset REDLINE_BUILD_DIR
node scripts/art-vehicles.mjs "$base" "$simple" "$run"
```

모든 구현 PR에서 사전 검사 뒤 실제 시간으로 측정한다. `art:gate`는 주행·시야와 비용을 검사하고 `art:package`는 검증한 측정과 ZIP 해시를 대조해 축소 비교표와 원자료를 만든다. 저장소만 있을 때는 마지막 명령으로 공개한 프레임 원자료와 20개 화면의 기록을 확인할 수 있다.

```sh
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run test:browser:cold
npm run verify
npm run art:gate -- "$base" "$run" --collect
npm run art:package -- "$base" "$run"
node scripts/art-review.mjs 1.27.0
```

## 판정

**Phase 13 통과.** `npm run verify` 49파일 210건, 경계 위반 0건, 정적 파일 10.08MiB, 첫 전송 양쪽 각각 2,177,315바이트다. 북쪽은 고스트와 음향을 켰다. 모든 측정은 180초, DRS 100%다. 힙은 해당 구간의 표본 최댓값이다. 1.26.0의 북쪽은 코드 변화가 없는 기존 두 측정(b11eee1, d82f917)을 인용했다. 이번에는 열 조건을 모두 같은 구현에서 새로 측정했다.

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 10,801 | 16.8 / 16.8 / 16.8 | 86 / 514,639 | 90.71 |
| 도심 1280×720 | WebGL2 | 10,801 | 16.7 / 16.8 / 16.8 | 86 / 514,639 | 92.74 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 112.51 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 112.30 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 115.78 |
| 북쪽 1440×900 심야 | WebGL2 | 10,800 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 116.55 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 112.68 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.8 / 16.8 / 16.8 | 37 / 148,513 | 114.50 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 115.79 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 116.50 |

직접 운전한 사람의 선호와 다른 장비의 프레임 간격은 미측정이다. 추가 전방 관찰 시점에서 보인 거꾸로 비치는 거리 표지 뒷면은 #105의 시설물 검토 대상이다.
