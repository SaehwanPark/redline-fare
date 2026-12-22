# 출발선과 코너의 타이어 자국 · 1.35.0

GP 출발선에 접근하면 바퀴가 지나간 두 줄의 색이 짙어진다. 포장 위의 차번, 페인트가 벗겨진 자리와 제동 자국은 가까이 가도 노면과 붙어 있다. 북쪽의 뱅크에서는 타이어 자국 사이로 콘크리트 이음매가 보인다. 이 무늬는 세 코스에서 직접 달린 차의 접지 기록으로 그렸다. 그립, 기록과 고스트는 [물리 버전 3](art-rails.md)을 유지했다.

| 검증 대상 | 게임 코드 | ZIP SHA-256 |
| --- | --- | --- |
| 1.34.0 | `40881b2dc2e1c524d3ba1310fc8b0d1911489ff0` | `9b2b720794d429e91f163df3e21b724cfaad11f24cd8304a5f4652007e6413ca` |
| 1.35.0 기각 | `812195c2cc972df510a783176ec9192b38faf712` | `7004a879ab04e6ab9af62e8a32b29ab5f5bc6b45dbfb4d5aa4da45c579b5552a` |
| 1.35.0 뱅크 보정 전 | `ada2969b6272d235b52c6fc7051792eb9b20cbbf` | `0c40c33e36ca402fb5528a43dad7910c4b680487ac42d2b3695451277e0ee8cb` |
| 1.35.0 정상부 명암 미달 | `1f59963e1366d4b52409daa86b7f79cbff7a5167` | `560db0c0c735f454ebd37db4132f1e465927ec3394fca3227e73e13b2de4668e` |
| 1.35.0 경사면 재현 | `a5c017fdd717b816c0437bd0b2f3e67997d2c4e5` | `211b34311b37ff691cfcf06abf54bc09484bbdd8c6f423da0dc8da2104acdb22` |
| 1.35.0 카루셀 잔떨림 | `430b7d8d5eabe814e9619d6fff87fa48c66fbd1b` | `c1f0a552060e5df346134e252dd77418c969140da291cad1cacd7d85377091d8` |
| 1.35.0 검증 | `678cef580931690c26527a77436eea55134bf32b` | `ef3ffcae086b89449549888aea875129e08bab87e3355c733df48aa7c9808aa5` |

## 바퀴가 남긴 두 줄

![왼쪽이 1.34.0, 오른쪽이 1.35.0인 GP 출발 칸과 계측선, 제동, 북쪽과 남쪽의 근접 화면](images/art/1.35.0/pavement-webgpu.jpg)

[WebGL2의 같은 다섯 장면](images/art/1.35.0/pavement-webgl2.jpg)에서 차의 위치와 시선을 맞췄다. 주행 중 마모를 계속 누적하지 않는다. 아무도 달리지 않은 첫 플레이에서도 같은 자국이 보이고, 어느 순서로 차량을 고르든 기록의 조건이 같다.

세 코스에서 순정 8차종과 Sport 모드로 아날로그 축·키·마우스를 각각 적용했다. 시드 71의 72회 유효 랩을 [기존 입력과 기록](circuit-release.md)에 대조했다. 120Hz 3,767,645틱에서 실제 접지 하중이 있는 바퀴 14,818,439개 표본을 노면에 투영했다. 저속에서 오래 머문 차가 더 큰 몫을 차지하지 않도록 이동 거리로 가중했다.

| 코스 | 지점 | 두 줄의 중심이 이동한 범위 | 한쪽 자국의 위치 표준편차 중앙값 / 최대 | 하중을 반영한 제동 입력 최대 |
| --- | ---: | ---: | ---: | ---: |
| GP | 1,601 | −0.599~0.718m | 7.5 / 25.5cm | 0.368 |
| 북쪽 | 6,495 | −0.993~0.865m | 8.5 / 38.3cm | 0.363 |
| 남쪽 | 2,413 | −0.663~0.728m | 8.2 / 27.9cm | 0.363 |

- 왼쪽과 오른쪽 바퀴를 따로 집계했다. 두 평균의 중점과 반간격, 양쪽 분산 평균의 제곱근, 하중 대비 미끄러짐 지표와 제동 입력을 지점당 6바이트로 남겼다. 중심의 양자화 오차는 5mm 미만, 반간격은 2.5mm 미만이었다.
- 바퀴의 종방향 힘과 슬립률의 곱, 횡력과 슬립각 탄젠트의 곱을 절댓값으로 합했다. 슬립각 크기는 0.6라디안으로 제한했다. 이는 고무의 색 농도를 정하는 근사치다. 노면 온도와 마찰 계수는 바꾸지 않는다.
- 이전에는 결승선과 GP 출발 칸에 32~36mm 높이의 별도 면을 썼다. 도로와 같은 삼각형에 색을 입히고, 원근에 따라 한 픽셀 안의 검은 칸과 흰 칸 면적을 평균했다. 세 코스의 40×2칸과 GP 28개 출발 위치의 선 네 개를 각각 중심과 네 모서리에서 검사했다. 1,760점의 도로와의 최대 간격이 36.0002mm에서 0.0107mm 이내로 줄었다. 평면 위치 차이는 최대 1.744mm다.

## 북쪽 카루셀

![위부터 1.34.0, 미끄러짐을 주로 반영한 시안, 뱅크의 반복 통과를 더한 채택판](images/art/1.35.0/bank-webgpu.jpg)

[WebGL2에서의 카루셀](images/art/1.35.0/bank-webgl2.jpg)도 같은 순서다. 1.34.0의 짙은 자국은 실제 경로에서 벗어난 부분이 있었다. 1차 보정에서는 경로는 맞았지만 경사면의 안정된 회전에서 미끄러짐과 제동 하중이 작아 두 줄의 대비가 약했다. 채택판은 밝은 콘크리트에서 반복 통과로 표면이 닳은 두 줄을 추가했다. 앞쪽 이음매는 한 픽셀에서 차지하는 길이에 따라 그렸다.

S4의 12,024.24m 지점에서 카메라를 고정하고 앞쪽 약 6~32m를 확인했다. 코스 표본 3,750~3,758 사이 여덟 구간을 각각 32등분하고 왼쪽과 오른쪽의 평균 자국을 화면에 투영했다. 각 줄의 중앙과 양옆 8cm의 세 점을 같은 지점에서 바깥쪽 85cm의 세 점과 비교했다. 각 768쌍의 ‘바깥 밝기 − 바퀴 위치 밝기’가 클수록 접지 위치가 어둡다. 화면의 같은 픽셀에 도달할 수 있는 투영 표본이다.

| 경로 | 1.34.0 중앙값 좌 / 우 | 보정 전 | 채택 | 채택판에서 8 이상인 쌍 좌 / 우 |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | −6.00 / 1.71 | 6.29 / 6.25 | 30.35 / 29.21 | 761 / 703 |
| WebGL2 | −6.00 / 1.29 | 6.29 / 6.29 | 30.25 / 29.17 | 761 / 699 |

카루셀 채택판은 좌우 모두 중앙값 16 이상, 8 이상인 쌍 576개 이상으로 정하고 두 대조군도 넘도록 검사한다. [계측 자료](metrics/1.35.0-bank.json.gz)에 비교한 픽셀의 위치와 RGB를 남겼다.

## 갓길의 풀과 정지 화면

| 코스 | 풀 포기 | 뿌리와 지면 최대 간격 | 차도 / 방호벽까지 최소 여유 | 가장 큰 전환의 코스 위치 | 한 번에 바뀐 포기 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GP | 10,872 | 0.0054mm | 0.948 / 0.063m | 1,631.96m | 2,500 |
| 북쪽 | 41,180 | 0.0535mm | 0.915 / 0.063m | 11,622.07m | 1,468 |
| 남쪽 | 36,656 | 0.0151mm | 0.912 / 0.063m | 639.79m | 4,296 |

88,708포기의 뿌리를 갓길 삼각형에 심고 잎이 땅의 기울기를 따르게 했다. 차도와 방호벽의 여유는 포기 반경을 빼고 소수점 아래 셋째 자리까지 내렸다. 연석과 폭이 좁은 부분은 비웠다. 14~53m에서 크기를 줄여 64m 구역을 교체하기 전에 잎이 사라진다. 세 코스의 경계 561개 중 포기 수가 바뀐 곳은 216개다. 각 코스의 최대 전환을 두 방향, 두 렌더러로 통과한 12회 84틱에서 교체 순간에 이전 구역을 다시 끼워 비교했다. 그 순간 두 화면 사이에 달라진 픽셀은 0개였다.

남쪽 639.79m, 22m/s 진입 후 4번째 틱에서 월드와 카메라를 정지했다. 전체 표시, 풀 숨김, 구역 번갈아 교체, 전체 복구를 각각 240프레임씩 1280×720으로 그렸다. 조건마다 직전 기준 화면과 모든 픽셀을 비교했다. 밝기 차이는 `|54ΔR + 183ΔG + 19ΔB| / 256`이다. 표본 수는 빌드마다 1,920프레임이다.

| 경로 | 최초 기각 960장 | 정상부 보정 후 960장 | 검증판 960장 | 검증판 추가 3,120장 |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | 13.27 / 3 | 13.62 / 1 | 0 / 0 | 0 / 0 |
| WebGL2 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |

표의 두 값은 밝기 차이의 최대와 8 이상인 프레임 수다. 검증판은 각 조건을 780프레임으로 늘려 한 번 더 실행했다.

처음에는 잎 끝과 멀리 보이는 화살표 가장자리에서 큰 차이가 났다. 잎 한 장의 색과 법선을 맞추고 안내의 색 띠와 외곽선을 분리했다. 그래도 경사면에서 밝기 차이 8.78이 남았다. 지형의 필터 강도를 낮췄을 때 최대 8.98, 경사로 텍스처 해상도를 계산했을 때 25.17이 관측돼 두 방식을 제외했다. 지형 무늬와 나무 밑 그늘을 삼각형이 덮은 각 MSAA 표본에서 읽어도 정상부 보정 후 WebGPU의 구역 교체 148번째 프레임에서 (683, 337)의 픽셀이 RGB (77, 94, 30)에서 (62, 80, 24)로 변했다. 같은 위치의 지형은 카메라에서 약 48m 떨어져 있다.

[지면 재질](../src/renderer/circuit-verge.ts)에서 카메라와 픽셀 중심을 잇는 선이 [각 삼각형의 평면](../src/renderer/circuit-planes.ts)과 만나는 지점을 구한다. 세부 무늬와 수관 아래 그늘은 같은 위치를 쓴다. 픽셀의 두 축을 따로 투영해 가까운 사면의 풀 결을 살린다. 경계 주변만 강하게 흐리면 고정 검사 수치는 좋아져도 사선으로 번진 자국이 보여 제외했다.

- WebGPU는 각 삼각형의 첫 꼭짓점, WebGL2 폴백은 마지막 꼭짓점에서 평면 값을 읽는다. 나머지는 같은 위치의 정점을 공유한다. 두 경로에서 537,972개 삼각형의 순서와 모든 꼭짓점의 위치·색·법선을 대조했다. 원래 꼭짓점과 저장한 평면 사이 최대 거리는 0.411mm 미만이었다.
- 북쪽의 지형·사면 342,060개 삼각형에 꼭짓점 세 개씩을 풀어 쓰면 속성 배열이 53,361,360바이트다. 공유 후 WebGPU 18,560,412바이트, WebGL2 18,193,968바이트였다. 인덱스와 드라이버 내부 복사본은 제외한 값이다.
- 같은 위치에서 지형과 사면만 숨긴 [대조 화면](../dev/art/verge-detail.ts)을 한 장 더 그렸다. 이전판에서 가로와 세로 다섯 픽셀이 모두 대조 화면과 밝기 차이 8 이상인 중심점을 고정했다. 중심 밝기의 네 배에서 상하좌우 두 픽셀 떨어진 네 밝기를 뺀 절댓값을 평균해 주변의 세부 명암을 비교했다. 80~120% 범위에서 변화와 번짐을 함께 살폈다. WebGPU 81,517점에서 23.68→23.80, WebGL2 81,197점에서 27.37→23.80이었다. 같은 위치의 평균 절대 밝기 변화는 각각 2.14와 2.94였다.

![남쪽 639.79m의 경사면. 위 WebGPU, 아래 WebGL2, 왼쪽 정상부 보정 후, 오른쪽 검증판](images/art/1.35.0/grades.jpg)

### 카루셀의 풀잎과 콘크리트

남쪽 사면을 고친 뒤에도 북쪽 11,938.24m에서 WebGPU 전환 검사가 멈췄다. 14m/s로 접근해 네 번째 틱에서 같은 상태를 다시 그렸다. 교체된 묶음은 0개였지만 두 픽셀의 색이 달라졌다. (926, 402)의 RGB는 (59, 83, 39)에서 (52, 74, 37)로, (932, 400)은 (43, 68, 14)에서 (44, 69, 14)로 바뀌었다. 첫 점의 밝기 차이는 8.06이었다. 같은 지점에서 3,120장을 더 그리자 먼 콘크리트에서도 한 프레임에 세 픽셀의 밝기가 8 이상 달라졌다. 최대 차이는 13.36이었다.

- [풀잎](../src/renderer/track-grass.ts)이 한 픽셀보다 가늘게 보이는 거리에서는 잎 끝의 위치가 삼각형을 벗어나 계산되기도 한다. 그림자는 각 포기의 뿌리에서 31mm 위를 읽는다. 노면만 고친 상태에서 원래 잎의 그림자를 사용하면 (926, 402)의 차이가 재현됐다.
- [노면](../src/renderer/circuit-asphalt.ts)은 지형과 같은 방법으로 픽셀에 비치는 면적을 구한다. 이 폭을 삼각형마다 차로를 가로지르는 거리와 코스를 따라간 거리로 변환해 포장 무늬를 읽는다. 재질 경계와 페인트의 위치는 원래 좌표를 쓴다.
- 같은 방향으로 삼각형의 꼭짓점 순서를 순환시켜 양쪽 렌더러가 면마다 서로 다른 한 꼭짓점에서 평면과 무늬의 기울기를 읽게 했다. 구역 배정은 순환 전 순서를 쓴다. [세 코스 168,144면](../dev/art/terrain-planes.ts)의 방향과 꼭짓점 수, 원래 인덱스를 대조했다. 평면과 꼭짓점 간격은 최대 0.111mm 미만, 양쪽 변에서 복원한 무늬 좌표 오차는 최대 0.003mm 미만이었다.
- 같은 네 조건에서 각 780장씩 두 렌더러 합계 6,240장을 다시 그렸다. 바뀐 풀 묶음은 없었다. WebGPU는 3,120장 중 781장에서 채널당 최대 1단계, 밝기로는 최대 0.211 차이가 났다. WebGL2에서는 3,120장 모두 차이가 없었다. 원래 4번째 틱의 전환 검사는 별도로 RGB 채널당 최대 1단계, 128픽셀 이하의 기준을 적용했다. 원래 실패한 장면의 해시와 달라진 두 픽셀, 반복 측정값은 [정지 화면 기록](metrics/1.35.0-track-stability.json.gz)에 남겼다. 새로 측정할 때 같은 결함이 늘 나타나지는 않는다.

검사한 경계와 고정 시점의 수치이며, 연속 영상 검토는 [최종 후보 검증](artwork.md#phase-17)에서 다룬다.

## 밝은 노면의 방향 표시

![위부터 GP 두 곳, 북쪽 세 곳과 남쪽 경사의 전후. 왼쪽이 이전 모습](images/art/1.35.0/approach-webgpu.jpg)

[같은 순서의 WebGL2](images/art/1.35.0/approach-webgl2.jpg)와 WebGPU에서 100%·80% 해상도를 각각 두 번 불러왔다. 1.31.0부터의 화면 차이와 표시 자체의 효과를 분리하려고 1.35.0의 같은 노면에 [1.31.0의 표시](https://github.com/SaehwanPark/redline-fare/blob/19cf5c97c39882395eb5fbd56b4df94b34d13a9a/src/renderer/circuit-guide.ts)를 올린 대조군도 따로 그렸다.

| 비교 항목 | 1.31.0 | 기존 표시와 새 노면 | 새 표시와 새 노면 |
| --- | ---: | ---: | ---: |
| 배경과 밝기 차이 8 이상인 픽셀 합, 24장 | 17,426 | 17,634 | 21,392 |
| 표시 전후의 절대 밝기 차이 합, 24장 | 914,348 | 970,776 | 1,165,785 |
| 남쪽 정상에서 밝기 차이 8 이상, 4장 | 1,229 | 1,229 | 1,498 |
| 남쪽 정상에서 절대 밝기 차이 합, 4장 | 62,851 | 63,565 | 79,937 |

- 화면마다 18개 화살표의 안쪽 여섯 꼭짓점을 대조했다. 위치와 RGB는 같았다. 테두리를 제거한 채 같은 노면 위에 그린 표시 14,106픽셀의 위치가 모두 같고 색 차이는 채널당 1 이하였다. S5에서 1.31.0의 반투명 고스트 뒤에 보이던 미약한 픽셀은 노면이 바뀐 두 화면에서 모두 빠졌다. 이 차이가 8 미만인지도 별도로 검사한다.
- 첫 외곽선은 S4에서 대비를 잃어 제외했다. 채택한 외곽선은 안쪽의 청록·황색·적색을 바깥쪽으로 조금 넓히고 그 뒤에 어두운 띠를 남긴다. 안내의 변색 속도와 위치는 같다. S4 100% WebGPU에서 같은 노면의 구분 가능한 픽셀은 1,260→1,550, 절대 밝기 차이 합은 43,107→58,995였다.
- 절대 밝기 차이는 픽셀별로 합한 뒤 장면별로 반올림해 더했다. 정상은 100% 화면의 (610, 258)에서 폭 84, 높이 68인 부분을 축소율에 맞게 잘랐다. 각 화면에 대해 기존 두 대조군 대비 구분 가능한 픽셀 수 유지와 절대 밝기 차이 98.5% 이상, 정상은 105% 이상을 확인했다.

### 최초 기준까지 거슬러 본 남쪽 정상

진행 방향이 밝은 하늘과 겹치는 남쪽 정상에서는 외곽선으로 구분되는 픽셀이 늘었어도 전체 명암 폭이 줄었다. 1f59963은 [1.34.0](art-depth.md)에는 통과했지만 [최초 기준](art-baseline.md)에서 상하 2%를 제외한 밝기 폭의 하한을 지키지 못했다. 화살표 중심과 가장자리가 같은 꼭짓점 색을 공유하던 구조를 바꿨다. 중심의 속도별 색은 고정하고 조금 더 밝은 같은 계열의 띠와 그 바깥의 어두운 띠를 나눴다. 그리기 횟수와 삼각형 수는 유지했다.

| 경로 | 최초 폭 / 하한 | 직전 폭 | 미달 폭 | 같은 노면과 이전 안내 | 채택 폭 |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 196.52 / 175.87 | 176.85 | 173.27 | 176.38 | 177.85 |
| WebGL2 | 196.52 / 175.87 | 176.25 | 173.07 | 176.07 | 177.13 |

시드 71, 순정 전륜 소형차, 26,248틱에서 84×68픽셀의 RGB를 [원자료](metrics/1.35.0-crest.json.gz)에 보관했다. 두 렌더러에서 하위 2% 밝기 27.55, 27.75는 그대로였다. 상위 2%가 각각 200.82에서 205.40, 200.82에서 204.88로 바뀌었다. 서킷 12장 모두 최초판과 직전판의 명암 폭과 과다 노출 기준을 동시에 적용했다.

## 열 장면과 주행

왼쪽은 이전 화면, 오른쪽은 변경 후다. 변화량은 1280×720에서 색상 채널 하나 이상이 달라진 픽셀 수다. 표의 수치 순서는 WebGPU, WebGL2다. 각 링크에서 폭 480픽셀의 전후 모습을 대조할 수 있다. 화면 안에 보이는 표본 수는 주행 안내와 표식의 기존 가림을 제외하고 집계했다.

| 장면 | WebGPU | WebGL2 | 바뀐 픽셀 | 보이는 표본 | 관찰과 판정 |
| --- | --- | --- | ---: | ---: | --- |
| C1 | [기본](images/art/1.35.0/broad-webgpu.jpg) | [폴백](images/art/1.35.0/broad-webgl2.jpg) | 0 / 0 | 3,015 / 3,015 | 시계·신호와 진행 방향을 유지했다. |
| C2 | [기본](images/art/1.35.0/merge-webgpu.jpg) | [폴백](images/art/1.35.0/merge-webgl2.jpg) | 0 / 0 | 6,905 / 6,905 | 합류 차선과 난간, 교통 상태가 같다. |
| C3 | [기본](images/art/1.35.0/parkway-webgpu.jpg) | [폴백](images/art/1.35.0/parkway-webgl2.jpg) | 0 / 0 | 2,063 / 2,063 | 역광 속 차선·후미등을 유지했다. |
| C4 | [기본](images/art/1.35.0/old-city-webgpu.jpg) | [폴백](images/art/1.35.0/old-city-webgl2.jpg) | 0 / 0 | 1,875 / 1,875 | 사람과 연석, 승차 영역을 유지했다. |
| S1 | [기본](images/art/1.35.0/S1-webgpu.jpg) | [폴백](images/art/1.35.0/S1-webgl2.jpg) | 340,890 / 341,047 | 2,265 / 2,265 | 격자마다 위치와 번호를 구분했다. 피트 경계와 계측선을 유지해 채택했다. |
| S2 | [기본](images/art/1.35.0/S2-webgpu.jpg) | [폴백](images/art/1.35.0/S2-webgl2.jpg) | 373,925 / 374,696 | 2,280 / 2,280 | 감속선과 타이어 자국이 함께 보인다. 제동판과 다음 방향을 유지해 채택했다. |
| S3 | [기본](images/art/1.35.0/S3-webgpu.jpg) | [폴백](images/art/1.35.0/S3-webgl2.jpg) | 341,266 / 343,232 | 2,265 / 2,265 | 잔디와 숲 사이에 높이 차가 생겼다. 소실점을 가리지 않아 채택했다. |
| S4 | [기본](images/art/1.35.0/S4-webgpu.jpg) | [폴백](images/art/1.35.0/S4-webgl2.jpg) | 373,059 / 374,341 | 1,231 / 1,231 | 뱅크를 따르는 바퀴 자국을 더했다. 콘크리트 이음매와 경계를 유지해 채택했다. |
| S5 | [기본](images/art/1.35.0/S5-webgpu.jpg) | [폴백](images/art/1.35.0/S5-webgl2.jpg) | 315,463 / 317,507 | 2,267 / 2,267 | 빛이 비친 부분에서 주행선 표면의 명암이 달라진다. 고스트·다음 방향이 구분돼 채택했다. |
| S6 | [기본](images/art/1.35.0/S6-webgpu.jpg) | [폴백](images/art/1.35.0/S6-webgl2.jpg) | 316,806 / 317,102 | 2,250 / 2,250 | 목책 아래 그늘과 풀을 추가했다. 정상 너머 진행 방향을 유지해 채택했다. |

공통 10장면과 근접 5장면에서 120Hz 입력, 궤적과 카메라를 맞췄다. 도심 네 곳은 두 렌더러 모두 바뀐 픽셀이 없었다. 주행 안내와 표식 686프레임에서 가림을 대조했다. 추가 근접 장면의 고정 검사 1,200프레임에서는 새 빌드의 최대 밝기 차이가 0이었다.

- 도심 672건과 세 코스 384건의 접촉 결과는 1.34.0과 압축 파일이 일치했다. 방호벽 이음매의 3,456건, 실제 제동판 16곳과 피트·계곡 6곳, 수관과 연석·노면·접촉음, 기존 지형과 수목 경계도 다시 확인했다.
- 같은 ZIP으로 가상 패드의 메뉴·소리·누르고 있던 가속 트리거의 해제와 키보드·마우스의 복귀를 확인했다. 렌더러별 48회 코스에 재진입하고 이벤트 수와 힙을 대조했다.
- 긴 북쪽 코스의 구간을 경로당 3,920프레임 실행하고 Chrome 힙을 표집했다. 프레임당 추정치는 전체 69,893 / 83,394바이트, 렌더러 소스 568 / 542바이트였다. 라이브러리와 브라우저의 할당도 집계한다. 새 셰이더는 게임이 진행되는 동안 기하나 텍스처를 다시 만들지 않는다.
- ZIP 5,139,669바이트, 정적 파일 32개 10,842,394바이트였다. 캐시 없는 첫 9개 응답은 양쪽 각각 2,273,191바이트였다. 111개 에셋의 출처와 지도 다운로드를 대조했다. 자국과 풀은 자동 주행의 입력과 자체 코드로 만들었다. 기존 [코스와 차종 관련 공개 범위](circuit-sources.md)는 유지한다.

## 실시간 비용

Apple M3 Max, 64GiB, Chrome 159.0.8154.113의 기본 WebGPU와 WebGL2 폴백에서 확인했다. 주관적 주행감, 실제 패드, 다른 장비의 성능은 별도 평가 대상이다.

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 122.70 | 100 |
| 도심 1280×720 | WebGL2 | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 122.93 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 157.62 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 160.00 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 160.29 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 160.06 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 162.76 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 160.16 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 158.61 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.8 / 16.8 / 16.8 | 69 / 1,375,243 | 160.12 | 100 |

총 10조건 111,594프레임에서 가장 높은 p95는 16.8ms, p99는 16.8ms였다. 최대 간격은 16.8ms, 드로우 콜은 최대 94회, 렌더 해상도는 100%였다.

직전 [1.34.0](art-depth.md)과 같은 북쪽 1440×900 낮 WebGPU에서 최대 드로우 콜은 64회에서 66회, 삼각형은 1,165,553개에서 1,366,199개로 늘었다. 힙 최고치는 138.23MiB에서 157.62MiB로 늘었다. p95와 p99는 두 버전 모두 각각 16.7ms와 16.8ms였다. Chrome의 힙 표본으로 GPU 전체 메모리 사용량을 알 수는 없다.

<a id="replay"></a>

## 재현

[입력·노면 표본](metrics/1.35.0-track-wear.json.gz), [근접 화면·구역 경계](metrics/1.35.0-track-views.json.gz), [남쪽 사면·북쪽 카루셀·안내](metrics/1.35.0-track-stability.json.gz), [뱅크 투영](metrics/1.35.0-bank.json.gz), [도심과 10장면](metrics/1.35.0-art.json.gz), [서킷 성능](metrics/1.35.0-circuit-performance.json.gz)을 함께 보관했다. 저장소의 보고서를 다시 검사할 때는 아래 명령을 쓴다.

```bash
node scripts/art-review.mjs 1.35.0
node scripts/art-track-wear.mjs
node scripts/art-track-views.mjs
node scripts/art-slab.mjs
node scripts/art-track-stability.mjs
node scripts/art-crest.mjs
```

전체를 새로 수집하려면 Chrome과 FFmpeg가 설치된 환경에서 [실행 조건](art-vehicles.md#replay)을 맞춘다. 별도 폴더의 게임 소스마다 새로 빌드한다. `old`는 1.34.0, `verge`는 남쪽 픽셀 변화로 기각한 빌드, `low`는 뱅크의 마모가 희미한 빌드, `rim`은 정상부 명암이 낮은 빌드, `slope`는 경사면 변동을 다시 발견한 빌드, `grass`는 북쪽 카루셀의 잔떨림을 재현한 빌드, `run`은 채택판이다. 개발 도구가 들어간 화면·할당·성능 계측과 ZIP을 연 조작·첫 요청·출처 검사를 구분한다.

```bash
set -e
work=$(mktemp -d)
old="$work/old"
verge="$work/verge"
low="$work/low"
run="$work/run"
first="$work/previous"
rejected="$work/rejected"
middle="$work/light"
last="$work/live"
contrast="$work/crest"
guide=19cf5c97c39882395eb5fbd56b4df94b34d13a9a
git worktree add --detach "$old" 40881b2dc2e1c524d3ba1310fc8b0d1911489ff0
git worktree add --detach "$verge" 812195c2cc972df510a783176ec9192b38faf712
git worktree add --detach "$low" ada2969b6272d235b52c6fc7051792eb9b20cbbf
git worktree add --detach "$work/rim" 1f59963e1366d4b52409daa86b7f79cbff7a5167
git worktree add --detach "$work/slope" a5c017fdd717b816c0437bd0b2f3e67997d2c4e5
git worktree add --detach "$work/grass" 430b7d8d5eabe814e9619d6fff87fa48c66fbd1b
git worktree add --detach "$run" 678cef580931690c26527a77436eea55134bf32b
git worktree add --detach "$work/banks" "$guide"
git worktree add --detach "$work/laps" 87b5f9e8ccb09211a7dfebcc37179dc0fc3189db
mkdir -p "$first" "$last" "$rejected" "$middle" "$work/maps"
for src in "$old" "$verge" "$low" "$work/rim" "$work/slope" "$work/grass" "$run" "$work/banks"
do
  (
    cd "$src"
    npm ci
    npm run package:release
  )
done

# 1.25.0의 원입력. 기존 검증에서 보관한 v3-after-*가 있으면 그 상위 폴더를 쓴다.
tapes="$work/laps/artifacts/circuits"
(
  cd "$work/laps"
  npm ci
  for track in gp north south
  do
    for device in analog keyboard mouse
    do
      npm run test:circuit -- --track="$track" --device="$device" --all --diagnose \
        --record --repeat --out="$tapes/v3-after-$device/$track"
    done
  done
)
(
  cd "$work/banks"
  REDLINE_VIEWS_DIR="$work/transitions" npm run art:transitions
)
(
  cd "$verge"
  export REDLINE_VIEWS_DIR="$rejected"
  npm run art:grid
  cp "$run/dev/art/verge-hold.ts" dev/art/
  node --import tsx dev/art/verge-hold.ts
)
(
  cd "$work/slope"
  export REDLINE_VIEWS_DIR="$work/flicker"
  npm run art:grid
  npm run art:verges
  cp "$run/dev/art/verge-detail.ts" dev/art/
  node --import tsx dev/art/verge-detail.ts
)
(
  cd "$work/grass"
  export REDLINE_VIEWS_DIR="$work/bankflicker"
  npm run art:grid
  cp "$run/dev/art/verge-hold.ts" dev/art/
  npm run art:verges -- --bank --stress
  # 이 기각판의 원래 중단 지점까지 기록한 세 PNG가 필요하다.
  out="$REDLINE_VIEWS_DIR/transitions"
  REDLINE_VIEWS_DIR="$out" REDLINE_COMPARE_DIR="$work/transitions" npm run art:transitions ||
    test -s "$out/bank-ground-in-webgpu-repeat.png"
)
(
  cd "$low"
  REDLINE_VIEWS_DIR="$middle" npm run art:circuit -- --lights S4
)
(
  cd "$work/rim"
  REDLINE_VIEWS_DIR="$contrast" npm run art:circuit -- --lights S6
)
cp "$run/dev/art/circuit.ts" "$old/dev/art/"
for src in "$old" "$run"
do
  (
    cd "$src"
    out="$first"
    if [ "$src" = "$run" ]; then out="$last"; fi
    export REDLINE_VIEWS_DIR="$out"
    npm run art:contacts
    npm run art:city -- --shops --lights --boarding
    npm run art:circuit -- --lights
    REDLINE_VIEWS_DIR="$out/hood" npm run art:circuit -- --pavement --hood --hold --lights
  )
done

cd "$run"
export REDLINE_VIEWS_DIR="$last"
REDLINE_VIEWS_DIR="$work/maps" npm run art:tyre-lines
git diff --exit-code src/renderer/tyre-lines.json
REDLINE_VIEWS_DIR="$work/maps" npm run art:tyre-lines -- --check
node scripts/art-track-wear.mjs "$work/maps" "$tapes"
cmp "$first/impacts.json.gz" "$last/impacts.json.gz"
npm run art:compare -- "$first" "$last"
npm run art:gate -- "$first" "$last" --preflight
node scripts/art-shops.mjs "$first" "$last" "$last/shops.json.gz"
npm run art:pavement
npm run art:forest
npm run art:rail-surface
cmp docs/metrics/1.28.0-rail-surface.json.gz "$last/rail-surface.json.gz"
npm run art:grid
npm run art:transitions -- --verges
npm run art:verges
npm run art:verges -- --stress
npm run art:verges -- --bank --stress
node --import tsx dev/art/verge-detail.ts
npm run art:skims -- --stress
REDLINE_VIEWS_DIR="$last/boards" npm run art:circuit -- --boards
REDLINE_VIEWS_DIR="$last/sites" npm run art:circuit -- --sites
REDLINE_VIEWS_DIR="$last/transitions" REDLINE_COMPARE_DIR="$work/transitions" npm run art:transitions
for variant in now old
do
  (
    if [ "$variant" = old ]; then export REDLINE_GUIDE_REV="$guide"; fi
    for round in . regions
    do
      REDLINE_VIEWS_DIR="$last/arrows/$variant/$round" npm run art:circuit -- --drs --lights --mesh
    done
  )
done

node scripts/art-crest.mjs "$contrast" "$last" --preflight
unzip -q artifacts/redline-fare-1.35.0.zip -d "$last/site"
export REDLINE_BUILD_DIR="$last/site"
npm run test:browser:cold
npm run test:browser:credits
npm run test:browser:circuit-controls -- --repeat
REDLINE_ALLOCATIONS_DIR="$last/alloc" npm run test:browser:allocations -- --circuit
unset REDLINE_BUILD_DIR
REDLINE_VIEWS_DIR="$last/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$last/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$last/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$first" "$last" --collect
npm run art:package -- "$first" "$last"
node scripts/art-review.mjs 1.35.0
node scripts/art-track-views.mjs "$first" "$last"
node scripts/art-crest.mjs "$contrast" "$last"
node scripts/art-slab.mjs "$first" "$middle" "$last"
node scripts/art-track-stability.mjs "$rejected" "$last" "$work/flicker" "$work/bankflicker"
node --input-type=module - "$work/flicker" "$last" <<'NODE'
import { contactSheet } from './scripts/art-sheets.mjs'
import { join } from 'node:path'
const images = process.argv.slice(2).flatMap(dir =>
  ['webgpu', 'webgl2'].map(gpu => join(dir, 'slope-' + gpu + '.png')))
contactSheet('docs/images/art/1.35.0', 'grades.jpg', [images[0], images[2], images[1], images[3]], 2, 1120, 320, 'crop=1120:320:80:128')
NODE
```

기각판에서 변화가 발생하는 프레임과 위치는 다시 실행해도 달라질 수 있다. 측정한 원본과 새 결과를 섞지 않는다. GPU와 글꼴, 브라우저와 압축 도구에 따라서 화면·간격·파일 바이트가 달라질 수 있다. 1.35.0은 [최종 회귀](artwork.md#phase-17)에서 비교할 서킷의 중간 단계다.
