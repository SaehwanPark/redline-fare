# 차선·전차 선로·서킷 안내 · 1.32.0

[PR #125](https://github.com/SaehwanPark/redline-fare/pull/125) · [1.31.0의 강변과 교량](art-waterfront.md) · [10장면 판정 기준](art-baseline.md) · [도면·실측·입력과 화면 해시](metrics/1.32.0-streets.json.gz)

1.31.0의 파크웨이 역광 화면에서 보도 한쪽이 차로를 향해 뾰족하게 튀어나왔다. 브로드의 직선 구간에는 갈림길이나 신호가 없는 자리에도 횡단보도가 반복됐다. 같은 도로의 차로, 보도, 레일과 바퀴 자국을 함께 대조했다.

[1e29e51](https://github.com/SaehwanPark/redline-fare/commit/1e29e514b338eee1713b599f49db6c1b07a1ff57)의 ZIP은 5,092,934바이트다. SHA-256은 `e7175bf0053e0acfbfc13da5644377b374505693dfb7ddd54e24b22b667dd244`이다. Apple M3 Max, Chrome 159.0.8154.113에서 두 경로 모두 품질 설정, 1280×720, DPR 1, 한국어 HUD를 사용했다. 비교 대상은 [19cf5c9](https://github.com/SaehwanPark/redline-fare/commit/19cf5c97c39882395eb5fbd56b4df94b34d13a9a)의 1.31.0이다.

## 직선과 교차로

![브로드 직선, 사거리와 포트홀을 지나는 같은 입력의 전후 비교](images/art/1.32.0/junction-webgpu.jpg)

[WebGL2 같은 세 장면](images/art/1.32.0/junction-webgl2.jpg) · 각 줄의 왼쪽은 1.31.0, 오른쪽은 1.32.0이다.

[거리 조사](../dev/art/street-paint.ts)는 234개 노드에서 인접 도로의 방향을 직접 계산한다. 이름, 폭, 차로 수, 노면, 진행 방향이 그대로 이어지는지 검사하는 [게임의 분류](../src/shared/street-paint.ts)와 독립된 조사다. 길 찾기, 교통 신호, 정지 위치나 연석 충돌체는 바꾸지 않았다.

| 대상 | 1.31.0 | 1.32.0 |
| --- | ---: | ---: |
| 직선 연결점 135곳 중 중복 표식이 있던 곳 | 121 | 0 |
| 직선 연결점의 횡단보도 흰 줄 / 정지선 | 2,540 / 218 | 0 / 0 |
| 가장자리 두 줄에서 빠진 표본 / 전체 | 56,970 / 59,670 | 0 / 59,670 |
| 양방향 도로의 중앙 두 줄에서 빠진 표본 / 전체 | 49,062 / 49,062 | 0 / 49,062 |
| 남은 99곳의 횡단보도 흰 줄 / 정지선 | 3,136 / 262 | 3,078 / 262 |
| 겹치는 아스팔트 면 쌍 | 585 | 0 |

- 각 연결점 양쪽 11m를 10cm 간격으로 따라갔다. 가장자리는 도로 끝에서 안쪽 32cm, 중앙은 축 좌우 11cm다. 양방향 중앙의 노란색 두 줄 사이로 폭 9.6cm의 노면이 보인다. 한 줄 폭은 일반 도로 14cm, 고속도로 18cm다. 같은 방향의 점선은 인접 차로 중심 사이에서 길을 따라 12m 간격으로 이어진다. 구간을 반대 방향으로 읽어도 점선의 위상과 아스팔트 마모는 이어진다.
- 비스듬히 만나는 다섯 곳에서 도색을 교차각의 이등분선 안쪽으로 제한했다. 흰 줄 58개가 줄었다. 각 접근로의 횡단보도와 정지선의 진행 방향 위치는 [회귀 검사](../tests/street-paint.test.ts)로 확인한다. [배수 띠와 진입부](../src/renderer/driveways.ts) 2,280조각의 윗면은 평지에서 1.8mm다. 틈으로 차가 드나드는 곳에 솟은 연석을 그리지 않는다.
- [교차로](../src/renderer/road-deck.ts)마다 넓은 도로의 아스팔트를 유지하고 나머지 면을 잘라 맞췄다. 모서리는 접선과 곡면을 잇는다. [면적 대조](../dev/art/asphalt-audit.ts)는 완성된 다각형의 교집합을 별도로 계산한다. 306개 도로 사각형을 다시 덮었을 때 최대 오차는 6.83×10⁻¹²㎡ 미만이다. 이전 직사각형끼리 겹친 53,883.06㎡는 쌍별 합계라 한 지점을 여러 번 셀 수 있다.

첫 시안 [f531e95](https://github.com/SaehwanPark/redline-fare/commit/f531e95d310283bad91d3f34ca440ddda6907333)는 13cm의 중앙선을 썼다. WebGL2의 합류로에서 명암 폭이 164.27에서 132.96으로 줄어 [시야 기준](art-baseline.md)을 통과하지 못했다. 고속도로의 선폭과 마모 후 남기는 반사 성분을 조정해 166.68로 회복했다. WebGPU는 156.32로 이전보다 약 4.8% 낮다.

## 전차 선로와 포트홀

![15번가 전차 선로 진입, 직선 통과, 마켓에서 본 교차로와 심야 선로](images/art/1.32.0/track-webgpu.jpg)

[WebGL2 같은 네 장면](images/art/1.32.0/track-webgl2.jpg) · 레일 한 쌍씩이 각 차로에 이어지고, 타르와 이음매, 고무가 닿는 곳의 마모가 차로를 따라간다.

15번가의 105m 구간 10개에서 반복 무늬가 만든 레일 여섯 줄이 두 차로와 어긋났다. [노면에 묻은 레일](../src/renderer/embedded-track.ts)을 각 차로 중심으로 한 쌍씩 배치했다. 홈과 차륜이 닿는 강재, 바깥 녹과 이음재가 구분된다. 게임에서 타이어 마찰이 달라지는 폭 9.2m의 노면 영역은 그대로다.

레일 안쪽 간격은 [SEPTA 11번 노선 설명서 첫 장](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=Rt+11+info-Rel.pdf&ID=16704105#page=1)의 1,588mm를 참고했다. [TCRP Report 57 §4.2.2.5](https://onlinepubs.trb.org/Onlinepubs/tcrp/tcrp_rpt_57-b.pdf#page=11)는 필라델피아 시내 1,581mm와 교외 1,588mm를 구분한다. 이 게임은 압축 지도에 들어 있는 차로와 도로 폭을 유지하고 간격에만 운영기관의 수치를 참조했다. 15번가의 실제 선형·시설을 측량해 복원한 범위는 없다. 외부 그림이나 텍스처를 동봉하지 않았다.

[GPU에 넘기는 삼각형](../dev/art/street-surfaces.ts)에서 양쪽 궤간은 1,587.997mm다. 차로 중심은 도로축 좌우 2.700m다. [도색](../src/renderer/paint-film.ts)을 자르기 전 레일과 겹치는 19.2942㎡를 따로 계산했다. 잘라낸 면적과의 차이는 0.000001㎡ 이내다. 도색끼리, 도색과 레일, 진입부와 도로가 겹치는 사례는 각 0쌍이다. 면적 10⁻⁷㎡ 이하는 수치 잡음으로 본다.

[포트홀](../src/renderer/street-damage.ts) 28개의 테두리와 바퀴 충격 원 사이의 최대 차이는 78.31mm에서 0.89mm 이내로 줄었다. 이전 값은 십각형 현의 중점으로 계산했고, 새 값은 96각형의 꼭짓점과 변 중앙을 포함해 5,376점을 측정했다. 위에서 보는 원의 가장자리에서 시선을 연장해 파인 벽과 바닥 중 먼저 닿는 곳의 골재와 그늘을 그린다. 실제 서스펜션은 기존 반경과 깊이를 쓴다.

## 신호와 보도

![마켓 스트리트, 같은 시점의 신호등을 두 배로 확대](images/art/1.32.0/signal-webgpu.jpg)

마켓 스트리트에서 시청을 향해 가속했다. 왼쪽이 1.31.0, 오른쪽이 1.32.0이다. [WebGL2에서도 비교](images/art/1.32.0/signal-webgl2.jpg)했다. [신호등](../src/renderer/traffic-signals.ts)의 세 창에 금속 링과 꺼진 렌즈를 넣었다. 점등 위치는 기존 신호 주기를 따르고 기둥이 부러지면 꺼진다. 멀리서도 불빛이 유지되도록 128×128의 작은 무늬를 렌즈 지름 바깥까지 연장했다. 마지막 축소 단계에서 밝기 배율을 적용한 RGB 채널 평균이 0.821 이상에서 0.915 안팎으로 올랐다.

[원본 RGB 영역과 판정식](../scripts/art-street-views.mjs)에서 R이 135보다 크고 G·B보다 각각 70 넘게 높은 픽셀을 센다. 면적은 1픽셀의 양자화를 포함해 기존의 90% 이상, 그 안에서 R과 나머지 두 채널 중 큰 값의 차이를 합한 수치도 90% 이상이어야 한다. 세 시점의 **꺼진 두 렌즈에서 잘못 검출된 적색은 0픽셀**이었다. 후면 간판이 들어가지 않도록 각 시점에서 세 렌즈를 포함하는 고정 영역을 양쪽에 똑같이 사용한다. 72틱 WebGPU의 색 차이 합계는 5.03% 줄었다. 화면을 가리지 않는지 [점포와 안내](../dev/art/shop-visibility.ts) 검사로도 확인한다.

| 틱 | 적색 픽셀 WebGPU | 색 차이 합계 WebGPU | 적색 픽셀 WebGL2 | 색 차이 합계 WebGL2 |
| ---: | ---: | ---: | ---: | ---: |
| 72 | 44 → 44 | 7,159 → 6,799 | 43 → 44 | 6,984 → 6,758 |
| 324 | 85 → 87 | 13,883 → 13,678 | 86 → 85 | 13,955 → 13,674 |
| 486 | 1,241 → 1,301 | 203,151 → 212,087 | 1,240 → 1,302 | 202,934 → 212,253 |

[공터와 점포 앞](../src/renderer/plaza.ts)은 평평한 지면을 유지한다. 건물 197채와 랜드마크, 보도 경계, 가로수 위치로 1,024×1,024 거리·그늘 지도를 한 번 만든다. 석재 띠의 너비와 간격은 셰이더에서 미터 단위로 계산한다. 점포의 받침은 건물 좌표로 돌아간다. 회전한 건물 모서리, 도로에서 떨어진 공터와 신호의 원거리 밝기는 [수치 검사](../tests/street-finish.test.ts)에 포함했다.

## 원거리 제동과 방향 안내

[화살표](../src/renderer/circuit-guide.ts)는 12m에서 100m 사이에서 거리에 따라 외곽 폭을 바꾼다. 제동·감속·가속을 표시하는 안쪽 색상 면과 뱅크, 위치, 기울기는 유지한다. [가시성 검사](../scripts/art-guide-views.mjs)는 6장면 × 2경로 × DRS 100·80%에서 [전체, 내부만, 숨김](../dev/art/guide-mask.ts)을 같은 카메라와 깊이 검사로 다시 그린다. 색상 면이 있는 픽셀의 위치와 내부 및 배경 RGB는 채널당 1단계까지 대조한다.

![남쪽 언덕 정상에 걸린 방향 안내, 왼쪽 이전 오른쪽 변경 후](images/art/1.32.0/crest-webgpu.png)

배경과 명도가 8 이상 다른 픽셀 수와 절대 명도차의 합을 쟀다. 뒤쪽 세로 경계와 원경에 걸친 가느다란 선도 합계에 들어간다. 두 경로와 해상도의 여섯 장면 모두에서 구분되는 픽셀 수가 줄지 않았고, 합계가 이전의 98.5% 이상이었다. 언덕 위 안내는 별도로 왼쪽 위 (610, 258)부터 오른쪽 아래 (694, 326) 직전까지를 잘라 **합계 5% 이상 증가**를 확인했다. 80%에서는 좌표도 80%로 환산했다.

| 남쪽 오르막 | 구분된 픽셀 | 절대 명도차 합 | 안쪽 색상 면의 픽셀 |
| --- | ---: | ---: | ---: |
| [WebGPU 100%](images/art/1.32.0/crest-webgpu.png) | 366 → 403 | 18,920 → 21,820 | 294 → 294 |
| [WebGL2 100%](images/art/1.32.0/crest-webgl2.png) | 366 → 404 | 18,741 → 21,638 | 298 → 298 |
| [WebGPU 80%](images/art/1.32.0/crest-webgpu-80.png) | 247 → 277 | 12,575 → 14,187 | 200 → 200 |
| [WebGL2 80%](images/art/1.32.0/crest-webgl2-80.png) | 250 → 271 | 12,615 → 13,972 | 196 → 196 |

북쪽 심야 S5에서는 처음에 WebGPU의 안쪽 면이 681픽셀에서 703픽셀로 늘어난 것처럼 보였다. 추가된 22픽셀은 일반 화면과 안내를 숨긴 화면에서 RGB가 같고 안쪽 면만 남기는 진단 화면에서만 달라졌다. 같은 장면을 두 번 더 재생했을 때 화살표에서 최소 44픽셀 떨어진 곳이었다.

배경 변동을 분리하기 위해 두 버전에서 18개 화살표의 모든 꼭짓점을 투영했다. 안티앨리어싱을 고려해 각 외곽에 1픽셀을 더했고, 근평면을 가로지르면 화면 전체를 쓴다. 기존 22픽셀 모두 이 영역 밖이다. 전후 24조건씩 별도로 재방문해 **영역 안에서 일반·내부·숨김 세 화면의 차이가 있는 모든 좌표와 RGB가 바이트 단위로 일치**함을 확인했다. 보관 자료에는 영역 밖의 차이도 포함한다.

[수목과 지형의 전환](../scripts/art-transitions.mjs)은 한 버전당 52곳에서 각 7틱을 검사했다. 직전 묶음과 전환 후 묶음을 같은 카메라에서 다시 그렸을 때, 두 버전 모두 북쪽 고속 구간의 WebGPU 지형 진입에서만 1픽셀이 한 단계 달랐다. 같은 묶음을 다시 그리면 차이는 0이다. 제동판·회전 출구·고스트의 마스크 42건은 시야에 가려진 픽셀이 0이었다.

## 주행과 회귀

### 교차로 7곳의 전후 주행

[추가 촬영](../dev/browser/quay.ts)은 시드 20261219, W 가속 786틱(6.55초)으로 진행했다. 각 경로의 72·324·486·576·660·786틱에서 두 렌더러의 84쌍을 대조했다. 입력과 궤적 해시, 자세·속도·노면·충격 기록이 모두 같았다. 표의 좌표는 교차로를 가로질러 움직이는 축의 값이다. 마지막에 중심을 4m 넘게 지나야 하며, 다른 차량이나 물체에 충돌하면 실패다. 최대 85드로우였다.

| 접근 | 축 | 출발 m | 중심 m | 도착 m | 판정 |
| --- | --- | ---: | ---: | ---: | --- |
| 브로드 | z | 355 | 315 | 267.03 | 직선 도색 연속 |
| 15번가 낮 | z | −270 | −315 | −321.81 | 선로 |
| 15번가 밤 | z | 269 | 315 | 320.82 | 선로 |
| 마켓 | x | −263 | −220 | −177.29 | 신호 렌즈 시야 유지 |
| 포트홀 | z | 565 | 525 | 477.65 | 바퀴 충격 1회 |
| 사선 접근 | z | −375 | −420 | −462.95 | 도색끼리 겹치지 않음 |
| 선로 횡단 | z | 58 | 105 | 109.81 | 선로 |

초기 야간 경로는 z=158m에서 출발해 210m 교차점 직전 0.19m에서 촬영이 끝났다. 출발을 z=164m로 바꾸면 743틱에서 버스와 부딪혔다. 둘 다 독립적인 도색 비교에 부적합해 같은 도로에서 다음 교차로를 지나는 경로로 전후 모두 다시 촬영했다. 충돌을 끄거나 막힌 위치에서 옮기지 않았다.

### 가림·승차와 운송

- [기둥·교통·영업·면허](metrics/1.32.0-city-checks.json.gz)에서 소품 3,897개, 기둥 접촉 3,094회와 파손 경계 48조건, 대기 행렬 재출발 181건, 44개 앵커를 검사했다. 두 렌더러에서 한영 면허와 첫 정산, 저장 파일 다운로드와 복원을 확인했다.
- 심야 승차는 410·542·610·658·730틱에서 두 번씩 촬영했다. 10쌍의 PNG가 HUD를 포함해 바이트 단위로 같았다. 속도 표시가 35·21·19·18·3km/h로 실측 반올림 값과 일치했다. 정차 단계인 658틱까지 승객이 보이고 운송이 시작된 730틱에는 사라졌다. 처음에는 빠른 재생에서 20.55km/h에 과거 표시 22 또는 23이 남았다. [촬영 도구](../dev/art/boarding.ts)가 중간 두 장에서만 DOM 계기판의 33ms 갱신 간격을 기다리도록 했다. 승차·출발 순간은 대기 없이 확인했다.
- [건물 가림 원본](metrics/1.32.0-occlusion.json.gz)의 첫 WebGPU 시도에서 시드 23, fr_grand, 25,539틱, 카메라에서 100.72m 떨어진 건물 뒤에 차량을 추가했을 때 (504, 210)의 R이 45에서 46으로 바뀌었다. 차량 중심은 (834.27, 224.43)이다. [같은 시점 반복](../dev/art/occlusion-repeat.ts)에서 처음 달랐던 PNG가 차량을 제거해도 재현됐다. 차량이 없는 32장 중 한 장에서 이 변화, 또 한 장에서 최대 2단계의 10픽셀 차이가 있었다. 가려진 차가 있는 32장은 기본 빈 화면과 완전히 같았고, 전방 대조 8장은 모두 6,298픽셀 달랐다. WebGL2는 빈 화면과 가려진 차 64장이 일치했고 전방 대조는 6,297픽셀 달랐다. 전체 검사를 다시 실행했을 때 두 경로 모두 건물 뒤 16건, 전방 대조 16건이 기존의 전체 PNG 일치·불일치 조건을 통과했다.

[강변과 교량](metrics/1.32.0-waterfront.json.gz)은 진입 120건, 주야간 200쌍, 접촉 14,528건을 대조했다. 겹침은 최대 1.928mm, 보이는 면과 접촉점 차이는 최대 0.098mm였다. [서킷](metrics/1.32.0-art-laps.json.gz)은 세 코스 144랩의 입력 7,326,806틱을 확인했다. 물리 3의 기존 기록과 고스트를 유지한다.

| 도심 운송 | 완료 | 틱 | 감지·해소한 교착 | 미해소 |
| --- | ---: | ---: | ---: | ---: |
| 앵커의 서로 다른 순서쌍 | 1,892 | 30,451,278 | 1,919 | 0 |
| 같은 순서쌍에 864조건 분산 | 1,892 | 29,954,260 | 1,782 | 0 |
| 8차종 × 3시드, 회당 2시간 이상 | 24 | 21,123,222 | 974 | 0 |

장거리 운송은 시드 20261219·1337·99999에서 호출 697건을 마쳤다. 약 48.9시간의 시뮬레이션 결과다. AI가 막힘을 감지한 뒤 조작으로 빠져나온 횟수를 기록했다. 실제 브라우저 장거리 주행은 #114에서 다시 검사한다.

## 10장면과 성능

각 비교의 왼쪽은 1.31.0, 오른쪽은 1.32.0이다. 표의 거리는 촬영 구간에서 표본 15점이 함께 보인 최대 거리다. 영역별 명도 p98−p2, 표식의 최초 노출과 가림을 대조했다. 보호 영역 안의 포화 픽셀은 모든 장면에서 0개였다. 노출 거리와 가림은 유지했다. [장면별 시각과 카메라, 입력 해시, 접촉과 판정값](metrics/1.32.0-art.json.gz)도 함께 보관한다.

| 장면 | WebGPU | WebGL2 | 거리 m | 명암 폭 WebGPU | 명암 폭 WebGL2 | 통과 근거 |
| --- | --- | --- | ---: | ---: | ---: | --- |
| C1 브로드 | [비교](images/art/1.32.0/broad-webgpu.jpg) | [비교](images/art/1.32.0/broad-webgl2.jpg) | 48.65 | 182.21 | 182.21 | 교차로 사이의 차선이 이어지며 시청과 신호가 보인다. |
| C2 I-676 | [비교](images/art/1.32.0/merge-webgpu.jpg) | [비교](images/art/1.32.0/merge-webgl2.jpg) | 50.00 | 164.27 → 156.32 | 164.27 → 166.68 | 고속도로와 도심의 경계를 따라 차선이 이어진다. 두 경로 모두 회전 표식 유지. |
| C3 파크웨이 | [비교](images/art/1.32.0/parkway-webgpu.jpg) | [비교](images/art/1.32.0/parkway-webgl2.jpg) | 49.81 | 104.33 → 104.26 | 103.39 → 103.38 | 보도 모서리가 도로를 침범하지 않고 역광에서 횡단보도가 보인다. |
| C4 심야 승차 | [비교](images/art/1.32.0/old-city-webgpu.jpg) | [비교](images/art/1.32.0/old-city-webgl2.jpg) | 38.98 | 195.86 | 195.86 | 보도 줄눈과 점포 앞 경계가 드러난다. 승객과 승차점 유지. |
| S1 피트 | [비교](images/art/1.32.0/S1-webgpu.jpg) | [비교](images/art/1.32.0/S1-webgl2.jpg) | 115.24 | 203.68 | 203.68 | 화살표 외곽을 넓힌 뒤에도 피트 출구와 주행선이 분리된다. |
| S2 제동 | [비교](images/art/1.32.0/S2-webgpu.jpg) | [비교](images/art/1.32.0/S2-webgl2.jpg) | 115.58 | 197.39 | 197.39 | 감속 안내의 색상 면과 100m 제동판을 유지했다. |
| S3 숲길 | [비교](images/art/1.32.0/S3-webgpu.jpg) | [비교](images/art/1.32.0/S3-webgl2.jpg) | 115.39 | 176.59 | 176.38 | 고속 직선 원경의 안내 면적을 보존했다. |
| S4 카루셀 | [비교](images/art/1.32.0/S4-webgpu.jpg) | [비교](images/art/1.32.0/S4-webgl2.jpg) | 57.29 | 114.85 | 114.57 | 기울어진 노면에서 선회 안내가 방호벽 안쪽을 따른다. |
| S5 심야 | [비교](images/art/1.32.0/S5-webgpu.jpg) | [비교](images/art/1.32.0/S5-webgl2.jpg) | 115.01 | 148.48 → 148.54 | 146.39 → 147.38 | 고스트 뒤의 진행 방향과 양옆 반사판이 구분된다. |
| S6 남쪽 | [비교](images/art/1.32.0/S6-webgpu.jpg) | [비교](images/art/1.32.0/S6-webgl2.jpg) | 115.79 | 176.48 → 176.85 | 176.07 → 176.25 | 정상부 안내의 배경 대비가 두 해상도에서 모두 개선됐다. |

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 10,801 | 16.7 / 16.8 / 16.8 | 94 / 1,024,558 | 120.76 | 100 |
| 도심 1280×720 | WebGL2 | 10,801 | 16.7 / 16.8 / 16.8 | 94 / 1,024,558 | 119.82 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,553 | 138.89 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,553 | 137.82 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,553 | 135.88 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,553 | 138.28 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 140.24 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 137.55 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 139.73 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 138.05 | 100 |

각 조건에서 실제 화면 갱신을 180초 이상 기록했다. 10조건의 107,994프레임에서 간격은 최대 16.8ms였고 해상도 축소는 없었다. 도심에서 최대 94회, 서킷에서 최대 65회를 그렸다. [도심 원본](metrics/1.32.0-art.json.gz)과 [서킷 원본](metrics/1.32.0-circuit-performance.json.gz)에 프레임별 CSV가 들어 있다. 가상 시계의 픽셀 검사는 성능 측정과 분리했다.

두 경로 모두 콜드 로딩 9개 응답의 전송량이 2,227,224바이트였다. 정적 파일 32개는 10,727,156바이트, ZIP은 5,092,934바이트다. 서로 다른 체크아웃에서 생성한 ZIP 원본이 같았다. [에셋 명세](../assets-manifest.json)의 생성기와 클라이언트 고지 102건, 지도·고지 다운로드를 확인했다. [생성기 경로 검사](../tests/procedural-credits.test.ts)는 기하를 만드는 기존 호출을 대상으로 하며 두 범용 재포장 모듈은 제외한다. 새 종류의 생성기는 별도로 검토한다.

첫 정산까지 도심의 표집 할당량은 WebGPU 113,414바이트/프레임, WebGL2 126,069바이트/프레임이었다. 이 값에는 Three.js, 브라우저와 UI도 포함한다. 도로·진입부의 다각형 분할과 거리 지도 생성은 초기 구성 시 실행한다. 서킷의 안내는 기존 버퍼를 갱신한다. 개발용 관찰기 배포 제외와 모듈 경계 검사, `npm run verify`의 65개 파일 259건을 통과했다.

<a id="replay"></a>

## 재현

### 저장소 안의 기록으로 확인

```bash
set -e
for check in art-review art-city-checks art-laps art-waterfront-checks art-street-checks; do
  node "scripts/$check.mjs" 1.32.0
done
```

### 새로 촬영

두 구현과 이 문서가 있는 PR #125의 머리 커밋을 별도 폴더에 체크아웃한다. 각각 `npm ci`를 실행하고 두 구현에서 `npm run package:release`로 ZIP을 만든다. `proof`는 문서와 검증 도구가 있는 폴더다. `base`는 [1.31.0의 원본 결과](art-waterfront.md#replay), `rail`은 [물리 3](art-rails.md#replay), `mask`는 [1.28.0의 점포 비교용 촬영](art-city.md#replay)이다. `run`은 이번 결과를 저장할 빈 폴더다. 경로는 모두 절대 경로를 쓴다.

개발용 관찰기와 판정 스크립트만 새것을 쓴다. 측정 대상의 `src`와 배포 파일을 변경하지 않는다. `--mesh` 검사는 일반 화면과 진단용 패스를 구분한다. 추가 재방문은 18개 화살표의 투영과 원본 픽셀을 대조하는 데 쓴다.

```bash
set -e
# 두 체크아웃에서 공통으로 정의한다.
camera=b086436e2ea29a263c858c8a7395071c5d54b72e
old="$base/road-control"
capture() {
  local out="$1"
  REDLINE_VIEWS_DIR="$out/stripes" npm run art:quay -- --stripes
  REDLINE_VIEWS_DIR="$out" npm run art:circuit -- --drs --lights --mesh
  REDLINE_VIEWS_DIR="$out/regions" npm run art:circuit -- --drs --lights --mesh
  REDLINE_VIEWS_DIR="$out" npm run art:city -- --drs --lights --mesh
  REDLINE_CAMERA_REV="$camera" REDLINE_VIEWS_DIR="$out/fixed" npm run art:city -- --shops
  REDLINE_CAMERA_REV="$camera" REDLINE_VIEWS_DIR="$out/fixed" npm run art:circuit
}

# 1.31.0 · 19cf5c9
cp "$proof"/dev/browser/quay{,-observer}.ts dev/browser/
cp "$proof"/dev/art/{guide-mask,light-probe,street-paint,drs-probe,transitions}.ts dev/art/
mkdir -p "$old"
REDLINE_VIEWS_DIR="$old" node --import tsx dev/art/street-paint.ts --before
capture "$old"
REDLINE_VIEWS_DIR="$base/live/transitions" npm run art:transitions
```

다음은 1e29e51에서 실행한다. 동일한 결과 폴더에 재촬영할 때는 실패한 파일을 먼저 별도 보관한다. `test:browser:continuity`의 가림 재현은 같은 시점에 차량 유무를 교대로 바꾼다. 1픽셀 차이의 재발 빈도는 GPU 실행마다 다를 수 있다.

```bash
set -e
# 1.32.0 · 1e29e51
cp "$proof"/dev/art/{boarding,guide-mask,light-probe,occlusion-repeat}.ts dev/art/
cp "$proof"/scripts/art-{guide-views,transitions,street-checks,street-views}.mjs scripts/
mkdir -p "$run"/{site,cold,rides,license,anchors}
unzip -q artifacts/redline-fare-1.32.0.zip -d "$run/site"
export REDLINE_BUILD_DIR="$run/site"
export REDLINE_VIEWS_DIR="$run"
npm run verify
npm run art:paint
npm run art:streets
npm run art:contacts
npm run art:waterfront
npm run art:water-contacts
npm run art:water-contacts -- --stress
npm run art:fixtures
npm run art:architecture > "$run/facade.log"
npm run test:contacts -- --all-poles
cp artifacts/{all-poles,poles}.json "$run/"
REDLINE_COMPARE_DIR="$rail" npm run art:rail-surface
REDLINE_COMPARE_DIR="$rail" npm run art:skims -- --stress
npm run test:circuit:diagnostics
for course in gp north south; do
  npm run test:circuit -- --track="$course" --all --diagnose --record --repeat --out="$run/laps/$course"
done
npm run art:city -- --shops --lights --boarding
npm run art:circuit -- --lights
npm run art:compare -- "$base" "$run"
npm run art:gate -- "$base" "$run" --preflight
capture "$run"
for pass in 1 2; do
  REDLINE_VIEWS_DIR="$run/boarding-$pass" npm run art:city -- --shops --lights --boarding old-city
done
node scripts/art-light.mjs "$old/fixed" "$run/fixed" "$run/surface-light.json.gz"
REDLINE_VIEWS_DIR="$run/live/transitions" REDLINE_COMPARE_DIR="$base/live/transitions" npm run art:transitions
node scripts/art-shops.mjs "$mask" "$run/fixed" "$run/shops.json.gz" --waterfront
node scripts/art-street-checks.mjs 1.32.0 "$run" "$old"
REDLINE_VIEWS_DIR="$run/poles" npm run test:browser:poles -- --stills
REDLINE_VIEWS_DIR="$run/quay" npm run art:quay
REDLINE_VIEWS_DIR="$run/halls" npm run art:quay -- --halls
REDLINE_VIEWS_DIR="$run/mirrors" npm run art:quay -- --mirrors
```

도심 운송·저장·교통은 [1.29.0 재현 명령](art-city.md#replay) 중 `npm run test:journeys`부터 `test:browser:allocations`까지 같은 순서로 실행한다. 각 검사 직후에 파일을 복사한다. 이전 도심 검증용 결과를 읽을 때는 `base`의 `city-allocations`를 쓴다.

```bash
set -e
REDLINE_VIEWS_DIR="$run/trace-car" node --import tsx dev/art/occlusion-repeat.ts "$run/traffic/blocked-examples.json" 4
npm run test:matrix
npm run test:handling
npm run test:anchors -- --all
cp -R artifacts/{pairs,pairs-summary.json} "$run/"
npm run test:anchors -- --mixed
cp -R artifacts/{mixed-pairs,mixed-pairs-summary.json} "$run/"
npm run test:long-journeys
cp -R artifacts/{long-journeys,long-journeys-summary.json} "$run/"
node scripts/art-city-checks.mjs 1.32.0 "$run" "$base/city-allocations"
node scripts/art-laps.mjs 1.32.0 "$run"
node scripts/art-waterfront-checks.mjs 1.32.0 "$run"
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$base" "$run" --collect
npm run art:package -- "$base" "$run"
```

보관 자료는 판정표, 축소 비교 화면, 압축한 원측정값과 해시다. 입력과 HUD를 포함한 PNG 원본은 로컬에 보관한다. 배포 ZIP에서 실행한 항목과 관찰기를 붙여 임시 빌드로 재생한 항목은 [도심 검사](art-city.md#replay)의 구분을 따른다. 위 결과는 이 장비의 자동 회귀와 고정 시점 검토다. 사람의 주행 감각과 최종 후보의 영상은 여기서 판정하지 않았다.
