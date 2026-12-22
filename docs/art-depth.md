# 브로드 스트리트의 시계와 독립기념관 앞 광장 · 1.34.0

시청과 독립기념관에서 보이는 여덟 개의 문자판이 이제 운행 시간대를 가리킨다. 길 건너편의 건물에 따라 상층 창의 하늘과 그늘이 달라진다. 두 건물의 외벽과 광장은 운전자가 가까이 갔을 때 보이는 높이까지 다듬었다. 도심 주행, [승하차 제동](art-braking.md), 서킷 물리 3의 입력과 기록 형식은 그대로다.

| 검증 대상 | 게임 코드 | ZIP SHA-256 |
| --- | --- | --- |
| 1.33.0 | `fdf9d8e81a42de52cfb287c72160d1b90b875992` | `3ea0218f0bee4ca732bc06d42315c80804f7715a3431d5a4fc92bc028ea9e0ac` |
| 1.34.0 | `40881b2dc2e1c524d3ba1310fc8b0d1911489ff0` | `9b2b720794d429e91f163df3e21b724cfaad11f24cd8304a5f4652007e6413ca` |

## 시간대와 건물

![왼쪽부터 아침, 낮, 저녁과 심야의 시청 전후 두 줄, 독립기념관 전후 두 줄](images/art/1.34.0/clock-webgpu.jpg)

[WebGL2의 같은 시계](images/art/1.34.0/clock-webgl2.jpg)도 화면 가운데 위쪽의 144×144픽셀을 두 배로 확대했다. 각 탑의 첫 줄이 이전 화면이고 둘째 줄이 변경 후다. 시계는 HUD가 쓰는 네 시각(07:30, 12:30, 18:00, 01:00)을 표시한다. 시간대 사이에서 임의로 분침을 움직이지 않는다. 각 건물을 구성할 때 네 시각의 정점 배열을 미리 만들며 시간대가 바뀔 때만 등화 묶음의 48개 정점을 교체한다.

- [정점 검사](../tests/tower-clock.test.ts)는 양쪽 건물의 네 면에서 두 바늘 끝의 중점을 읽어 시각을 확인하고, 같은 시간대를 다시 전달했을 때 버퍼 갱신이 없는지 본다.
- [화면 검사](../scripts/art-dial.mjs)는 HUD에서 읽은 시각, 저장한 카메라와 탑의 치수만 사용한다. 바늘마다 중심선의 여섯 점과 양옆 문자판을 원본 PNG에 투영한다. 좌우 중 더 밝은 쪽에서 바늘의 밝기를 뺀 값의 평균을 구한다. 밝기는 (3R + 6G + B) / 10이고 범위는 0~255다. 이 차이는 바늘 확인용이다. 도로의 표식 대비는 [공통 기준](artwork.md#criteria)으로 별도 판정한다.
- 바늘이 없던 이전 화면의 차이는 0이었다. 첫 구현에서 심야 독립기념관의 분침은 최저 37까지 떨어졌다. 반너비를 탑 반경의 4.1%에서 5.5%로 넓히고, 시침도 5.8%에서 7%로 키웠다. 수정 후 32장 모두 바늘별 기준 64를 넘겼다. 최솟값은 시침 121.0, 분침 120.83이었다.

![위에서부터 광장의 아침과 밤, 독립기념관 현관과 시청 근접 사진. 왼쪽이 이전 모습](images/art/1.34.0/hall-webgpu.jpg)

[WebGL2의 같은 네 위치와 시각](images/art/1.34.0/hall-webgl2.jpg)에서 닫힌 문, 창살, 석재 줄눈과 현관등을 확인할 수 있다. 독립기념관 앞의 나침반과 점토 포장은 게임용 창작 문양이다. 실제 건물의 복원도나 광장 실측도에 해당하지 않는다.

차량 높이의 벽과 위층에 같은 미터 단위 도안을 투영한다. 시험 중 아래층에서 끝이 끊기던 기둥은 띠돌에 맞췄고, 중앙 양옆의 상층 창살 뒤로 벽돌이 그대로 보이던 오류도 고쳤다. [여덟 외벽의 좌표와 등화 16곳](../tests/hall-atlas.test.ts)을 검사했다. 현관등은 보도에 비치는 가로등 빛과 함께 그린다. 기둥 파손으로 끄는 인덱스 범위에서 현관등을 분리했다. 문과 기둥 밑단은 원래의 충돌 상자에 맞췄고, 광장 문양은 바닥 재질만 바꿨다.

## 길 건너편 창

![브로드 스트리트, 파크웨이와 올드 시티의 상층 창. 왼쪽이 이전 모습](images/art/1.34.0/window-webgpu.jpg)

[WebGL2 비교](images/art/1.34.0/window-webgl2.jpg)에서 건물 높이에 따른 경계와 실내 불빛을 가리는 블라인드를 볼 수 있다. [맞은편 건물](../src/renderer/opposite-wall.ts) 중 입면에서 차지하는 각도가 큰 세 곳의 양끝, 거리와 높이를 준비한다. 카메라가 움직일 때 반사 방향이 어느 지붕 아래에 드는지를 유리창마다 계산한다. 먼 건물의 모든 창문이나 움직이는 차까지 비추지는 않는다.

처음에는 정점 버퍼 9개를 요청해 WebGPU의 8개 제한을 넘겼다. 세 입면 정보를 [한 버퍼에 교차 배치](../src/renderer/facades.ts)한 뒤 7개로 줄였다. 별도 반사 카메라를 쓰지 않는다. 블라인드의 가는 살은 원거리에서 픽셀 크기에 맞춰 흐리게 처리한다.

## 열 장면 비교

왼쪽은 이전 화면, 오른쪽은 변경 후다. 변화량은 1280×720에서 색상 채널 하나 이상이 달라진 픽셀 수다. 표의 수치 순서는 WebGPU, WebGL2다. 각 링크에서 폭 480픽셀의 전후 모습을 대조할 수 있다. 화면 안에 보이는 표본 수는 주행 안내와 표식의 기존 가림을 제외하고 집계했다.

| 장면 | WebGPU | WebGL2 | 바뀐 픽셀 | 보이는 표본 | 관찰과 판정 |
| --- | --- | --- | ---: | ---: | --- |
| C1 | [기본](images/art/1.34.0/broad-webgpu.jpg) | [폴백](images/art/1.34.0/broad-webgl2.jpg) | 233,403 / 233,413 | 3,015 / 3,015 | 시청 시각과 길 건너 지붕의 반사를 구분한다. 신호와 횡단보도를 유지해 채택했다. |
| C2 | [기본](images/art/1.34.0/merge-webgpu.jpg) | [폴백](images/art/1.34.0/merge-webgl2.jpg) | 3,062 / 3,060 | 6,905 / 6,905 | 합류 지점의 차량·난간을 유지했다. 상층 창의 변화는 작다. |
| C3 | [기본](images/art/1.34.0/parkway-webgpu.jpg) | [폴백](images/art/1.34.0/parkway-webgl2.jpg) | 148,569 / 148,601 | 2,063 / 2,063 | 원경의 반복되던 창 명암을 입면별로 나눴다. 차선과 앞차를 유지해 채택했다. |
| C4 | [기본](images/art/1.34.0/old-city-webgpu.jpg) | [폴백](images/art/1.34.0/old-city-webgl2.jpg) | 49,572 / 49,575 | 1,875 / 1,875 | 독립기념관의 시계와 현관, 점포 주변을 다듬었다. 사람과 승차 표식이 보여 채택했다. |
| S1 | [기본](images/art/1.34.0/S1-webgpu.jpg) | [폴백](images/art/1.34.0/S1-webgl2.jpg) | 0 / 0 | 2,265 / 2,265 | 피트 경계·계측선을 유지했다. |
| S2 | [기본](images/art/1.34.0/S2-webgpu.jpg) | [폴백](images/art/1.34.0/S2-webgl2.jpg) | 0 / 0 | 2,280 / 2,280 | 제동판·정점 안내를 유지했다. |
| S3 | [기본](images/art/1.34.0/S3-webgpu.jpg) | [폴백](images/art/1.34.0/S3-webgl2.jpg) | 0 / 0 | 2,265 / 2,265 | 숲 사이 진행 방향을 유지했다. |
| S4 | [기본](images/art/1.34.0/S4-webgpu.jpg) | [폴백](images/art/1.34.0/S4-webgl2.jpg) | 0 / 0 | 1,231 / 1,231 | 뱅크와 콘크리트 경계를 유지했다. |
| S5 | [기본](images/art/1.34.0/S5-webgpu.jpg) | [폴백](images/art/1.34.0/S5-webgl2.jpg) | 0 / 0 | 2,267 / 2,267 | 전조등과 고스트를 유지했다. |
| S6 | [기본](images/art/1.34.0/S6-webgpu.jpg) | [폴백](images/art/1.34.0/S6-webgl2.jpg) | 10 / 0 | 2,250 / 2,250 | 수풀과 길 가장자리의 작은 차이를 별도로 재검사했다. 경사와 진출 방향을 유지했다. |

## 주행과 자원

Apple M3 Max, 64GiB, Chrome 159.0.8154.113에서 WebGPU 기본 경로와 WebGL2 폴백을 확인했다. 장비 한 대의 결과다. 사람의 주행감이나 다른 GPU의 성능을 이 수치로 평가하지 않는다.

- 공통 10장면 × 두 경로의 120Hz 입력, 궤적, 카메라가 같았다. 표식과 진출 방향은 686개 프레임에서 대조했다. 서킷 11장은 픽셀이 같았다. WebGPU의 S6에서만 이전 빌드와 10픽셀이 달랐다. 이 중 9개는 우측 원경에 있었고, 가장 큰 차이는 왼쪽 나무 울타리 부근 (317, 400)의 녹색 채널 104→102였다. 1.34.0을 별도 Chrome에서 두 번 다시 연 결과 두 경로 모두 최초 1.34.0 화면과 픽셀 차이가 없었다. 두 번씩 120프레임을 추가로 그린 [고정 카메라 검사](../scripts/art-slope-repeat.mjs)의 최대 휘도 차는 0.926/255, 차이가 8 이상인 픽셀은 0개였다. 빌드 사이의 작은 차이를 특정 원인으로 단정하지 않았다. 도심 네 장면과 두 경로의 표지·랜드마크·신호·거리명·진행 안내·정차 지점에서 잃은 픽셀은 0개였다.
- 시드 20261219, 순정 전륜 소형차, 1280×720, 화질 우선, 같은 입력으로 건물 5개 시점 × 시간대 4개 × Chrome 경로 2개에서 288·384틱을 비교했다. 80쌍 모두 궤적과 카메라가 일치했다. 최고 88콜이었다.
- 접촉 1,056건은 1.33.0과 압축 파일까지 같았다. 197개 블록의 6,504개 점포와 소품 3,897개의 형상 검사, 기둥 파손과 복구, 운행 네 시간대 검사도 통과했다.
- ZIP 5,098,470바이트, 정적 파일 32개 10,744,634바이트다. 두 경로에서 캐시를 비우고 받은 첫 9개 응답은 각각 2,232,218바이트였다. 공개 출처 107건과 지도·고지문 다운로드를 ZIP에서 확인했다. 그림은 모두 코드로 만든 자체 작업이다.
- 첫 운행 중 2,422프레임씩 4,096바이트 간격으로 할당을 표집했다. 라이브러리를 포함해 프레임당 118,901 / 132,306바이트, 렌더러 소스는 2,045 / 2,072바이트로 추정됐다. 두 경로 모두 랜드마크 갱신 함수의 표집량은 프레임당 5바이트였다.

카메라와 시간대를 고정하고 GPU에 새 작업을 보내지 않은 채 같은 갱신 함수를 32,768번씩 두 번 더 불렀다. 호출당 추정치는 도구 자체를 포함한다. 비교용 루프만 실행해도 0~77.64바이트가 나왔다. 시각을 고정하면 이전 0.07~24.05, 현재 10.82~24.99바이트였다. 매 호출마다 시각을 바꾼 경우는 이전 5.63~19.33, 현재 6.17~6.48바이트였다. 표집된 큰 항목은 관측용 루프에 속했다. 갱신 경로에서 그림이나 배열을 다시 만드는 곳은 없었다. 표집으로 전체 게임의 무할당을 입증할 수는 없다.

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 122.38 | 100 |
| 도심 1280×720 | WebGL2 | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 123.20 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,553 | 138.23 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,553 | 138.23 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,553 | 135.06 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.8 / 16.8 / 16.8 | 64 / 1,165,553 | 137.12 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,800 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 140.15 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,800 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 137.57 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 136.15 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,737 | 138.35 | 100 |

<a id="replay"></a>

## 재현

[두 시계와 광장, 창, 화면 가림](metrics/1.34.0-depth.json.gz), [10장면의 입력 해시와 도심 계측](metrics/1.34.0-art.json.gz), [서킷 계측](metrics/1.34.0-circuit-performance.json.gz)을 대조한다. 화면 관측용 임시 빌드와 실제 ZIP을 연 검사는 구분한다. 고정 입력 화면과 할당·프레임 간격 검사는 개발용 관측기를 넣은 빌드다. 캐시 없는 첫 화면, 고지문과 시간대 검사는 압축을 푼 ZIP을 연다.

```bash
node scripts/art-review.mjs 1.34.0
node scripts/art-depth.mjs
```

아래는 전체 재수집 절차다. 해당 게임 코드 두 개를 새 폴더에 체크아웃하고 관측 도구만 같은 버전으로 맞춘다. 셸 변수 `tools`는 이 문서와 검사 스크립트가 있는 저장소의 절대 경로다.

```bash
set -e
tools="$PWD"
work=$(mktemp -d)
old="$work/old"
new="$work/new"
first="$work/1.33.0"
last="$work/1.34.0"
git worktree add --detach "$old" fdf9d8e81a42de52cfb287c72160d1b90b875992
git worktree add --detach "$new" 40881b2dc2e1c524d3ba1310fc8b0d1911489ff0
mkdir -p "$first" "$last"
for src in "$old" "$new"
do
  (
    cd "$src"
    npm ci
    npm run package:release
  )
done
cp "$new"/dev/browser/quay{,-observer}.ts "$old/dev/browser/"
cp "$new/dev/art/boarding.ts" "$old/dev/art/"
for src in "$old" "$new"
do
  (
    cd "$src"
    out="$first"
    if [ "$src" = "$new" ]; then out="$last"; fi
    export REDLINE_VIEWS_DIR="$out"
    npm run art:contacts
    npm run art:city -- --shops --lights --boarding
    npm run art:circuit -- --lights
    REDLINE_VIEWS_DIR="$out/dial" npm run art:quay -- --clocks
    cp "$tools"/dev/art/steady{,-probe}.ts dev/art/
    cp "$tools"/dev/browser/streets.ts dev/browser/
    REDLINE_VIEWS_DIR="$out/steps" npm run art:city -- old-city --clock-steps
  )
done
cd "$new"
export REDLINE_VIEWS_DIR="$last"
for round in A B
do
  REDLINE_VIEWS_DIR="$last/check-$round" npm run art:circuit -- S6 --hold
done
npm run art:compare -- "$first" "$last"
npm run art:gate -- "$first" "$last" --preflight
node scripts/art-shops.mjs "$first" "$last" "$last/shops.json.gz"
npm run art:architecture
npm run art:fixtures
unzip -q artifacts/redline-fare-1.34.0.zip -d "$last/site"
export REDLINE_BUILD_DIR="$last/site"
REDLINE_VISIBILITY_DIR="$last/visibility" npm run test:browser:visibility
npm run test:browser:credits
npm run test:browser:cold
REDLINE_VIEWS_DIR="$last/poles" npm run test:browser:poles -- --stills
REDLINE_ALLOCATIONS_DIR="$last/alloc" npm run test:browser:allocations
REDLINE_VIEWS_DIR="$last/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$last/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$last/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$first" "$last" --collect
npm run art:package -- "$first" "$last"
node scripts/art-review.mjs 1.34.0
node "$tools/scripts/art-depth.mjs" "$first" "$last"
```

브라우저, GPU, 폰트와 압축 도구 버전이 다르면 이미지·성능과 ZIP 바이트가 달라질 수 있다. 이전 빌드의 계측 결과를 현재 결과와 섞지 않는다. 1.34.0은 도심 시각 변경의 중간 비교점이다. #114의 장거리 통합 시험과 #115의 영상 검증은 최종 후보 한 개에서 진행한다.
