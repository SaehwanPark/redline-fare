# 사라진 철교와 밤에 불이 켜지는 방 · 1.37.0

I-676에서 강변으로 합류할 때 WebGL2 화면이 비어 있었다. 물에는 철교가 비쳤지만 그 위에 있어야 할 철골과 건물은 사라졌다. [#114](https://github.com/SaehwanPark/redline-fare/issues/114) 검토 중 1.36.2 후보를 철회했다. 1.36.1에서도 같은 결함이 재현됐다. 1.37.0에서 철교와 건물을 복원했다. 이 수정본은 다음 통합 후보의 출발점이다.

![주행 288틱의 WebGL2 심야 화면. 위의 빈 강 건너편에 아래는 철골과 불 켜진 건물이 보인다](images/art/1.37.0/mirror-span.jpg)

위는 이전 배포본, 아래는 수정본이다. 화면 위쪽 1280×396을 잘라 폭 960으로 줄였다. [한낮](images/art/1.37.0/mirror-sky.jpg)과 [석양](images/art/1.37.0/mirror-dusk.jpg)도 같은 순서다.

[주행 계획](artwork.md#phase-17) · [강변](art-waterfront.md) · [차체 반사](art-coat.md) · [접지](art-stance.md)

| 용도 | 버전과 코드 | ZIP SHA-256 |
| --- | --- | --- |
| 이전 배포 | 1.36.1 · `376ba8817646e41061a08b7ce1d5df28a90e2ab6` | `b246fc4c9ed735f8e98866b97b451a24558771315228ab4729aaf5464f3d3243` |
| 철회한 통합 후보 | 1.36.2 · `e83ca010475c59004e97d32306035152abae94f5` | `712fb02b50f97eedb94f5322eb883f6b543ae6ac7166a1237e40c88c7a471a19` |
| 원경만 고친 대조군 | 1.37.0 · `943fef18b12775be38e829de1407d57aefb4c11f` | `ad4ee068a17a40f47e1b89a2fee1ca22b3faee83cfb7956cc8b976a681e9aa75` |
| 원경과 창을 반영한 배포본 | 1.37.0 · `b980a58b610a1429eb49aba443aa1d26c606216d` | `87acf1e1b41edf6ad2725a31ffdf956be3b6f655c3eb7abb2e692fe205588df3` |

## 물에는 보였는데 하늘에서는 빠진 이유

[강변 원경](../src/renderer/city-skyline.ts)은 건물 정점 32,508개와 철골 정점 15,732개를 한 번에 그린다. 색을 섞을 때 쓰는 `building`은 건물이 1, 철골이 0이다. Chrome에서 읽어 보니 WebGL2의 정점 셰이더 입력은 정수(5124)인데 배열은 부호 없는 1바이트(5121)를 `vertexAttribPointer`로 넘기고 있었다. 브라우저는 매번 `GL_INVALID_OPERATION`(1282)을 남기고 이 그리기 전체를 생략했다. 자바스크립트 예외가 없고 호출 횟수와 삼각형 수는 여전히 기록돼 일반 비용 검사로는 발견하기 어려웠다.

[수정](../tests/districts.test.ts)에서는 0과 1을 `Float32Array`에 담고 읽는 쪽도 실수(5126)로 맞췄다. 정점 위치와 개수, 그리는 순서를 유지했다. 장면을 만들 때 배열에 144,720바이트가 더 든다. 프레임마다 배열을 만들거나 그리기를 추가하지 않는다. 이제 [공통 경고 검사](../dev/browser/graphics-errors.ts)에서 그리기 실패를 나타내는 Chrome 경고도 오류로 처리한다.

### 무슨 화면이 정상인지 독립적으로 확인하기

[검증용 관찰 코드](../dev/art/skyline-probe.ts)는 ZIP을 푼 뒤 파일 해시와 실제 응답을 확인한 페이지에서만 실행한다. 1.36.1의 같은 정점 버퍼에 있는 0과 1을 부호 있는 한 바이트 정수로 읽도록 해당 호출에서만 `vertexAttribIPointer`를 지정했다. 원래 바인딩은 즉시 복원한다. 이 방법으로 예전 셰이더와 배열을 그대로 사용해서 철교가 있어야 할 자리를 구했다. WebGPU에서는 이전 버전의 원래 화면을 쓴다.

| WebGL2에서 관찰한 조건 | 그리기 시도 | 실패 | 보이는 원경 |
| --- | ---: | ---: | --- |
| 1.36.1 그대로 | 318 | 318 | 없음 |
| 철회한 1.36.2 | 318 | 318 | 없음 |
| 1.36.1의 정수 연결만 변경 | 318 | 0 | 있음 |
| 최종 1.37.0 그대로 | 318 | 0 | 있음 |

- 순정 FF, 시드 20261219, 그래픽 `quality`, 1280×720, DPR 1, DRS 100%. [두 위치의 세 시간대](../dev/browser/quay-observer.ts)에서 W를 누른 채 50ms씩 진행해 72·288·426·540틱을 확인했다. 뒤쪽 두 시점은 방호벽 접촉을 포함한다. 초기 배치 후 위치를 바꾸지 않았다. 차량 상태·카메라·속도 표시와 그리기 횟수를 대조했다. 최대 80회였다.
- [캔버스와 HUD, 그리기 상태, 픽셀별 마스크](metrics/1.37.0-skyline.json.gz)에서 주행 24시점의 원본 캔버스와 HUD가 포함된 화면의 SHA-256이 각각 같은 렌더러 대조군과 일치했다. 최초 가속 재생에서는 WebGL2 12장 중 HUD 1장이 달랐다. DOM 갱신 주기 안에 여러 틱이 지나 마지막 속도 표시가 늦었다. 마지막 입력 **전에** 실제 시간 50ms를 두고 모든 조건을 다시 촬영해 표시 속도를 검증했다.
- 틱을 고정하고 전체, 철골 제외, 건물 제외, 둘 다 제외, 복원 순으로 그렸다. RGB 중 하나라도 8단계 이상 변한 픽셀을 [마스크](../scripts/art-skyline-mask.mjs)에 담았다. 같은 렌더러에서는 각 마스크의 교집합을 합집합으로 나눈 값이 99.9% 이상이어야 한다. 같은 틱 복원 시 차이는 0픽셀이었다.
- 별도로 WebGL2와 WebGPU를 대조했다. 원경 전체의 겹침은 최저 99.56%, 건물은 99.45%, 철골은 94.69%였다. 처음에 전 부분에 적용해 본 95% 기준에는 석양의 가는 철골 두 시점(72·540틱)이 미달했다. 가장 작은 철골 마스크는 2,623픽셀이었다. 이 차이를 기록하고, 두 API 사이에서는 전체 95%와 구성별 1픽셀 이웃까지 대조했다. 양방향으로 대응점이 없는 비율은 각각 1% 미만이었다. 같은 API에서 원본과 대조하는 검사는 그대로 적용했다.

## 건너편 창과 차체의 창을 맞추기

![올드 시티의 410틱. 위쪽은 대조군, 아래쪽은 수정본. 왼쪽은 WebGPU, 오른쪽은 WebGL2](images/art/1.37.0/windows.jpg)

좌우는 각각 WebGPU와 WebGL2다. 위쪽은 원경만 수정한 상태다. 가로등 뒤 벽돌 건물에서 불을 켠 방의 위치가 다르다. 아래쪽의 수정본에서는 불빛과 블라인드 위치가 맞는다.

[외벽](../src/renderer/facades.ts)에서 방마다 다른 불빛과 블라인드를 고를 때 외벽 번호와 모서리 위치로 정한 수를 쓴다. 197개 건물 788면 중 320면에서 정확히 정수와 정수 사이의 중간값이 나왔다. 두 셰이더에서 이 값을 반올림한 결과가 달랐다. 이제 정점을 생성할 때 미리 정수로 결정한다. [차체에 비치는 창](../src/renderer/body-reflection.ts)도 같은 기준으로 양수의 정확한 절반을 올린다. [테스트](../tests/body-reflection.test.ts)는 반사 그리드의 방 번호와 실제 각 면 네 모서리의 번호를 비교한다.

### 한 방의 불을 켜는 위치가 달라지면

[올드 시티 촬영](../dev/art/rooms.ts)은 같은 120Hz 입력으로 39m 앞 승차점에 접근하는 일곱 시점에서 차량과 물리 시계를 멈췄다. [외벽과 반사](../dev/art/room-probe.ts)를 따로 관찰했다.

1. 중간값을 내린 장면과 올린 장면을 비교한다. 원래 셰이더로 두 경우를 관찰하기 위해 외벽 번호를 정수로 직접 넘긴다. 반사용 배열에서는 번호에 1/32을 빼거나 더한다. 정확한 중간값을 제외하면 반올림 경계와의 최소 거리가 0.05078125라 다른 방의 번호는 바뀌지 않는다. 모든 면에서 양방향으로 검사했다.
2. 외벽에만 올림을 적용하고 반사는 그대로 둔다. WebGPU에서 최대 72픽셀이 달랐다. 410틱에서 8단계 이상 변한 45픽셀은 차체 위 x 578~587, y 453~473 범위에 모였다. 차체에 비친 방에도 같은 규칙이 필요했다.
3. 모든 값을 복원하고 같은 틱에서 다시 그린다. 최종 14장은 이전 프로그램에서 두 곳 모두 올린 대조 화면과 해당 렌더러별로 일치했다. 같은 시험을 새로 연 ZIP에서 반복했다. [두 실행의 차이와 위치](metrics/1.37.0-rooms.json.gz)에는 364틱 WebGPU의 첫 그리기에서 다시 그렸을 때의 10픽셀, 채널 1단계 차이도 남겼다. 두 번째 실행은 14장 모두 처음과 복원 후가 같았다.

아래는 1280×720 화면 전체에서 두 API 사이의 RGB 중 하나가 64단계 이상 다른 픽셀 수다. 오른쪽 열은 WebGPU에서 외벽만 고친 화면과 반사까지 고친 화면의 RGB가 조금이라도 다른 픽셀 수다. API 사이의 차이에는 가장자리 표본도 포함된다.

| 틱 | 원경만 복원 | 원경과 창 수정 | 반사 추가 보정 |
| ---: | ---: | ---: | ---: |
| 64 | 1,391 | 187 | 0 |
| 124 | 1,353 | 149 | 0 |
| 184 | 1,293 | 174 | 3 |
| 244 | 1,294 | 213 | 44 |
| 304 | 1,316 | 200 | 35 |
| 364 | 1,404 | 136 | 35 |
| 410 | 1,649 | 224 | 72 |

카메라의 x 위치를 0.01mm, 0.1mm씩 좌우로 이동해 같은 틱을 확인했다. RGB에서 64단계 이상 달라진 곳은 최대 49픽셀이었다. 한 경로 안에서 창 전체의 점등이 뒤집히는 현상은 이 검사에서 재현되지 않았다. 시간에 따른 변화는 #115의 주행 영상에서 별도로 확인한다.

## 열 장면과 회귀

[전후 원자료](metrics/1.37.0-art.json.gz)에서 동일 120Hz 입력과 궤적, 카메라, 화면에 들어오는 거리와 가림을 대조했다. 각 링크는 왼쪽이 1.36.1, 오른쪽이 1.37.0이다. 바뀐 픽셀은 1280×720의 RGB 중 한 채널이라도 달라진 위치다. 수치는 WebGPU, WebGL2 순이다. 보이는 안내 표본은 두 경로의 수가 같아 한 번만 표기했다.

| 장면 | WebGPU | WebGL2 | 바뀐 픽셀 | 경로별 표본 | 판정 |
| --- | --- | --- | ---: | ---: | --- |
| C1 | [기본](images/art/1.37.0/broad-webgpu.jpg) | [폴백](images/art/1.37.0/broad-webgl2.jpg) | 0 / 0 | 3,015 | 브로드의 시청 시계와 횡단보도를 그대로 볼 수 있다. |
| C2 | [기본](images/art/1.37.0/merge-webgpu.jpg) | [폴백](images/art/1.37.0/merge-webgl2.jpg) | 0 / 33,432 | 6,905 | 강 너머 철골과 건물의 윤곽이 폴백에 나타난다. 합류 차선은 두 경로에서 같다. |
| C3 | [기본](images/art/1.37.0/parkway-webgpu.jpg) | [폴백](images/art/1.37.0/parkway-webgl2.jpg) | 0 / 0 | 2,063 | 역광 속 수관과 파크웨이의 진행 차선을 유지했다. |
| C4 | [기본](images/art/1.37.0/old-city-webgpu.jpg) | [폴백](images/art/1.37.0/old-city-webgl2.jpg) | 11,035 / 0 | 1,875 | 가로등 뒤의 방과 뒷유리·도장에 비친 방이 맞는다. 승객과 승차 구역을 유지했다. |
| S1 | [기본](images/art/1.37.0/S1-webgpu.jpg) | [폴백](images/art/1.37.0/S1-webgl2.jpg) | 2 / 1 | 2,265 | 피트와 출발선, 관중석을 유지했다. 최대 한 단계 차이다. |
| S2 | [기본](images/art/1.37.0/S2-webgpu.jpg) | [폴백](images/art/1.37.0/S2-webgl2.jpg) | 0 / 0 | 2,280 | 제동판과 정점 안내를 유지했다. |
| S3 | [기본](images/art/1.37.0/S3-webgpu.jpg) | [폴백](images/art/1.37.0/S3-webgl2.jpg) | 0 / 0 | 2,265 | 숲길의 가장자리와 진행 방향이 같다. |
| S4 | [기본](images/art/1.37.0/S4-webgpu.jpg) | [폴백](images/art/1.37.0/S4-webgl2.jpg) | 1 / 0 | 1,231 | 카루셀 통과 중 좌우 바퀴와 안내를 유지했다. 최대 한 단계 차이다. |
| S5 | [기본](images/art/1.37.0/S5-webgpu.jpg) | [폴백](images/art/1.37.0/S5-webgl2.jpg) | 0 / 0 | 2,267 | 심야 고스트와 전조등, 안내를 유지했다. |
| S6 | [기본](images/art/1.37.0/S6-webgpu.jpg) | [폴백](images/art/1.37.0/S6-webgl2.jpg) | 0 / 0 | 2,250 | 급경사 위의 목책과 탈출 방향이 같다. |

- 1,056개 접촉 조건의 압축 자료가 1.36.1과 같았다. 도심 여덟 화면에서 점포가 새로 가린 안내가 없었다. [노면 겹침과 깊이](metrics/1.37.0-street-depth.json.gz) 104개 시점에서 오류는 0건이었다. 물리 버전 3과 기존 기록을 유지한다.
- 1.36.2에서 해상도 검사용 노면 마스크가 C4의 화면에서 아스팔트와 돌길을 놓쳤다. 겹쳐 그리는 면의 높이로 도로를 선별하고 일반 깊이 검사를 쓰던 [검사 코드](../dev/art/drs-probe.ts)를 고쳤다. 도로 이름, 정렬 순서, 깊이 규칙을 주행 화면과 맞췄다. 같은 1.36.2의 C4 WebGPU에서 노면 면적은 약 6픽셀에서 188,665픽셀로 돌아왔다. 픽셀을 세는 도구만 바꾸고 같은 입력·궤적·시야를 확인했다.
- [DRS의 시야와 압력 시험](metrics/1.37.0-drs.json.gz)에서 100%와 80%를 대조했다. 노면 26,294개, 안내 335개 표본을 확인했고 비율 보정 후 노면 면적비는 0.99955~1.00028, 안내는 0.98454~1.00360이었다. 도심은 DPR 1과 2에서 HUD 픽셀도 비교했다.
- [반복 촬영과 첫 운행 자료](metrics/1.37.0-first-checks.json.gz)에서 기본과 계측 화면, 계측과 DRS 100% 화면을 같은 틱으로 비교했다. C4·S3·S4의 WebGPU 화면에서 각각 최대 1·38·1픽셀이 한 단계 달랐다. 다른 17개 화면은 두 번 모두 일치했다. 렌더러별 26초 이상 기다린 뒤 첫 호출 $133, 일시정지 120프레임과 메뉴 60프레임 동안 추가 그리기 0회, 복귀한 60프레임 전부 갱신, 고지 111개와 내려받기도 확인했다.
- 한 경로에 2,422프레임을 표집했다. 렌더러에서 추정한 힙 할당량은 프레임당 2,146→2,082바이트와 2,069→2,082바이트다. 기존 동작과 표집 오차를 포함한다. 정점 버퍼와 외벽 번호는 장면을 만들 때 정하고 차체 반사는 셰이더에서 계산한다. 새 코드로 주행 루프에 추가한 할당은 없다.
- 캐시 없는 첫 전송은 양쪽 모두 응답 9개, 2,273,980바이트다. 정적 파일 32개는 10,843,960바이트, ZIP은 5,140,451바이트다. 테스트 72개 파일의 287건, 포맷·린트·타입·빌드·모듈 경계, 차량 미리보기 재생성을 확인했다.

## 실시간 비용

Apple M3 Max, 64GiB, Chrome 159.0.8154.113. [도심](metrics/1.37.0-art.json.gz)과 [북쪽 서킷](metrics/1.37.0-circuit-performance.json.gz)을 같은 소스에서 계측 코드를 붙인 임시 빌드로 각각 측정했다. 녹화와 가상 시계, 의도적으로 DRS를 낮춘 압력 시험은 표에서 제외했다. 다른 장비와 사람의 주행 평가는 미판정이다.

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 12,601 | 16.8 / 16.8 / 16.8 | 94 / 1,024,398 | 122.83 | 100 |
| 도심 1280×720 | WebGL2 | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 123.42 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,800 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 157.61 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,800 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 160.54 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 158.54 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 160.00 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 157.55 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.8 / 16.8 / 16.8 | 69 / 1,375,243 | 160.31 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 157.16 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,800 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 160.38 | 100 |

총 10조건 111,597프레임에서 가장 높은 p95는 16.8ms, p99는 16.8ms였다. 최대 간격은 16.8ms, 드로우 콜은 최대 94회, 렌더 해상도는 100%였다.

[의도적으로 부하를 준 시험](metrics/1.37.0-drs.json.gz)은 두 경로 각각 210초 동안 12,601프레임을 측정했다. 렌더링 해상도가 100%부터 5%p씩 내려갔다가 두 경로 모두 9,494번째 프레임에 100%로 복귀했다. 80%에서 보낸 8,660 / 8,661프레임의 간격 p95는 WebGPU / WebGL2 순으로 16.8 / 16.7ms, p99는 양쪽 16.8ms다. 전체 구간에서 최대 드로우 콜은 양쪽 94회, 브라우저 오류는 0건이었다. HUD는 1280×720을 유지했다.

<a id="replay"></a>

## 재현

기존 수치만 대조하려면 검증 자료를 포함한 체크아웃에서 아래 명령을 실행한다. 기록된 PNG와 Chrome 버전, 패키지 해시는 이 장비의 결과다. 환경이 바뀌면 파일이 다를 수 있다. 새로 빌드할 때는 측정할 커밋마다 별도 폴더를 쓴다.

```bash
set -e
for name in review skyline rooms street-depth resolution
do
  node "scripts/art-$name.mjs" 1.37.0
done
node scripts/art-first-checks.mjs
```

### 원인과 대조군

Chrome과 FFmpeg가 필요하다. 아래는 Bash의 같은 세션에서 실행한다. `proof`에는 촬영과 검증 도구를 둔다. `old`는 1.36.1, `rejected`는 1.36.2, `draw`는 1.37.0의 중간 대조군, `run`은 창 조명까지 수정한 1.37.0이다. 먼저 ZIP을 만들고 검증 도구에서 확인한다. `--reproduce`는 두 이전 버전의 해당 그리기 실패만 허용한다. `--binding-control`은 1.36.1에만 적용한다.

```bash
set -e
start=$PWD
w=$(mktemp -d)
proof="$w/proof"
git worktree add --detach "$proof" 821203fea405dac9140d6744fe7b233e54980bc8
(cd "$proof" && npm ci)
old="$w/old"
rejected="$w/rejected"
draw="$w/draw"
run="$w/run"
unset REDLINE_BUILD_DIR REDLINE_VIEWS_DIR REDLINE_CANDIDATE
make_site() {
  local dest=$1 rev=$2
  git worktree add --detach "$dest-src" "$rev"
  (
    cd "$dest-src"
    npm ci
    npm run package:release
    python3 "$proof/scripts/art-candidate.py" "$dest" --source "$dest-src"
  )
}
make_site "$old" 376ba8817646e41061a08b7ce1d5df28a90e2ab6
make_site "$rejected" e83ca010475c59004e97d32306035152abae94f5
make_site "$draw" 943fef18b12775be38e829de1407d57aefb4c11f
make_site "$run" b980a58b610a1429eb49aba443aa1d26c606216d

for dest in "$old" "$draw" "$run"
do
  (
    cd "$dest-src"
    export REDLINE_VIEWS_DIR="$dest"
    export REDLINE_BUILD_DIR="$dest/site"
    npm run art:city -- --shops --lights --boarding --depth
    if [ "$dest" != "$draw" ]
    then
      npm run art:contacts
      npm run art:circuit -- --lights
    fi
  )
done

cd "$proof"
for dest in "$old" "$rejected"
do
  node --import tsx dev/art/skyline.ts "$dest" --reproduce
done
node --import tsx dev/art/skyline.ts "$old" --binding-control
node --import tsx dev/art/skyline.ts "$run"
node scripts/art-skyline.mjs 1.37.0 "$old" "$rejected" "$run" --preflight
node --import tsx dev/art/rooms.ts "$draw"
node --import tsx dev/art/rooms.ts "$run"
mkdir "$run/recheck"
cp -R "$run"/{candidate.json,site,sample.zip,old-city-*.f64.gz,old-city-*.trace.json} "$run/recheck/"
node --import tsx dev/art/rooms.ts "$run/recheck"
node scripts/art-rooms.mjs 1.37.0 "$draw" "$run" --preflight
```

### 열 장면과 해상도

개발용 관찰 코드가 붙는 검사는 깨끗한 측정 커밋에서 실행한다. `REDLINE_BUILD_DIR`은 ZIP을 직접 여는 명령에 사용한다. 첫 화면 검증은 실행 로그와 원자료를 함께 남긴다.

```bash
cd "$run-src"
export REDLINE_BUILD_DIR="$run/site"
export REDLINE_VIEWS_DIR="$run"
npm run art:paint
npm run art:streets
REDLINE_VIEWS_DIR="$run/mirrors" npm run art:quay -- --mirrors
cmp "$old/impacts.json.gz" "$run/impacts.json.gz"
node scripts/art-shops.mjs "$old" "$run" "$run/shops.json.gz"
node scripts/art-street-depth.mjs 1.37.0 "$run" --preflight
npm run art:compare -- "$old" "$run"
npm run art:gate -- "$old" "$run" --preflight
npm run art:parked -- "$run"
REDLINE_VISIBILITY_DIR="$run/visibility" npm run test:browser:visibility
REDLINE_IDLE_DIR="$run/idle" npm run test:browser:idle
REDLINE_ALLOCATIONS_DIR="$run/alloc" npm run test:browser:allocations
for name in first credits cold
do
  npm run "test:browser:$name" > "$run/$name.log" 2>&1
done
npm run art:city -- --drs --lights --mesh
npm run art:circuit -- --drs --lights --mesh
mesh="$run/mesh"
REDLINE_VIEWS_DIR="$mesh/check" npm run test:browser:streets -- --drs --hidpi
REDLINE_VIEWS_DIR="$mesh" npm run art:city -- --mesh
REDLINE_VIEWS_DIR="$mesh" npm run art:circuit -- --mesh
ln -s ../../drs-1 "$mesh/check/drs-1"
node scripts/art-resolution.mjs 1.37.0 "$mesh" --views
node "$proof/scripts/art-first-checks.mjs" "$run" --preflight
unset REDLINE_VIEWS_DIR REDLINE_BUILD_DIR
```

### 비용과 원자료 재구성

성능은 기기별로 차이가 크다. 다른 주행과 빌드를 마친 후 순서대로 실행한다. `art:package`는 현재 폴더의 배포 ZIP을 읽으므로 해시를 대조한 뒤 검증용 작업 트리에 둔다.

```bash
cd "$run-src"
REDLINE_VIEWS_DIR="$mesh/pressure" npm run test:browser:budget -- --drs
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:candidate -- "$run"
cmp "$run/sample.zip" artifacts/redline-fare-1.37.0.zip
cd "$proof"
mkdir -p artifacts
cp "$run/sample.zip" artifacts/redline-fare-1.37.0.zip
npm run art:gate -- "$old" "$run" --collect
npm run art:package -- "$old" "$run"
node scripts/art-street-depth.mjs 1.37.0 "$run"
node scripts/art-resolution.mjs 1.37.0 "$mesh"
node scripts/art-skyline.mjs 1.37.0 "$old" "$rejected" "$run"
node scripts/art-rooms.mjs 1.37.0 "$draw" "$run"
node scripts/art-first-checks.mjs "$run"
for name in review skyline rooms street-depth resolution
do
  node "scripts/art-$name.mjs" 1.37.0
done
node scripts/art-first-checks.mjs
npm run verify
npm run circuit:cars -- --check
cd "$start"
```
