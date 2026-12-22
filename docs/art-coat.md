# 차에 비치는 거리 · 1.36.0

시청 앞을 달리면 옅은 구름이 지붕에 걸린다. 건물 사이로 들어가면 유리에 지붕선과 창의 불빛이 비치고, 골목을 빠져나오면 같은 쪽으로 다시 하늘이 열린다. 도심의 플레이어 차량에 적용했다. 교통 차량과 서킷은 기존 재질을 유지했다.

| 빌드 | 코드 | ZIP SHA-256 |
| --- | --- | --- |
| 1.35.0 | `678cef580931690c26527a77436eea55134bf32b` | `ef3ffcae086b89449549888aea875129e08bab87e3355c733df48aa7c9808aa5` |
| 1.36.0 기각 | `72f3986f06e803bcfb39b8704507d141a21a9855` | `0b0ad71c5b6e0e32d5709511ecbe11ce37f0ab3a68975529a7628c0448dcf2bb` |
| 1.36.0 채택 | `c122b67c519c6b2f7e45a81f1763e6079c67c9da` | `a62ca72b0fa716b8215c7c28bb563972d0a3d845bf9bbfa44ba351af0c7e6d9f` |

## 하늘과 창의 경계

![낮, 퇴근길, 역광과 심야의 차체. 왼쪽이 1.35.0, 오른쪽이 1.36.0](images/art/1.36.0/body-webgpu.jpg)

[같은 네 지점의 WebGL2](images/art/1.36.0/body-webgl2.jpg) · [8차종의 낮과 심야 WebGPU](images/art/1.36.0/fleet-webgpu.jpg) · [WebGL2](images/art/1.36.0/fleet-webgl2.jpg)

- 배경에 쓰는 하늘과 같은 방향으로 구름·수평선·해를 찾는다. 유리와 도장에 비치는 빛의 세기를 나누고, 시선이 표면과 나란해질수록 반사를 늘렸다. 바닥 방향으로 꺾이는 빛에는 하늘색이 번지지 않게 했다.
- 차에서 보이는 첫 외벽까지의 거리를 구한다. 1층 점포 높이 4.32m, 위층의 창 개수·방향·층수·집마다 다른 벽색과 야간 점등 위치를 [도심 건물](art-city.md)과 맞췄다. 유리 한 칸이 화면에서 한 픽셀에 가까워지면 면적 평균으로 바꾼다.
- 58~102m에서 건물의 기여도가 줄고 하늘이 드러난다. 110m까지 건물을 보관해 차가 이동할 때 목록이 교체돼도 경계에 여유가 있다. 반사 계산용 단순 형상에는 돌출 간판, 움직이는 차와 사람, 개별 창 안의 가구가 들어가지 않는다.
- 가로등은 등주에서 차도 쪽으로 3.27m 나온 조명의 위치를 쓴다. 거리에 따라 12~19m에서 사라진다. 부러진 등주는 다음 위치 갱신까지 기다리지 않고 목록에서 제외한다. 복구되면 다시 빛난다.

## 공간과 화면을 따로 확인한 방법

필라델피아 구역에 있는 건물 197동의 네 면에서 모서리마다 창 좌표를 대조했다. 건물과 가까운 도로만 따라가면 동시에 들어오는 벽을 놓칠 수 있다. 2m 간격의 격자점에서 반경을 격자 대각선의 절반인 √2m만큼 넓혀 사이 공간까지 포함했다. 동시에 담아야 하는 최대치를 확인해 건물은 9동, 가로등은 8개를 담는다. 매 프레임 텍스처를 다시 찍지 않고, 차량이 2m 이상 이동하거나 파손 상태가 달라질 때 고정 크기 배열을 갱신한다.

이동 중 후보를 바꿀 때의 거리도 확인했다. 벽의 반사는 표면에서 102m, 등화는 19m에서 완전히 사라진다. 차의 중심에서 검색하는 반경은 각각 110m, 25m이고 중심이 2m 움직이면 다시 찾는다. [차체와 유리의 꼭짓점](../tests/body-reflection.test.ts)이 차의 중심에서 가장 멀리 떨어진 거리를 8차종에서 구했다. 회전하거나 기울어도 이 거리는 같다. 검색 반경에서 갱신 직전의 이동량, 차체 반경과 반사 거리를 차례로 빼면 벽은 최소 3.439m, 등화는 최소 1.439m 남았다.

순정 8차종, Comfort, 시드 20261219, 1280×720과 두 렌더러에서 같은 차끼리 네 장면을 비교한다. [64쌍의 원자료](metrics/1.36.0-coat.json.gz)에서 차종·입력·궤적·카메라·교통·가림·충돌과 화면상 차이를 다시 계산할 수 있다.

1. 먼저 일반 장면의 PNG를 기록한다. 그 뒤에 개발용 검사에서 차체와 유리의 자체 발광색을 번갈아 빨강·초록으로 바꾼다. 차를 숨길 때 달라지는 그림자와 뒤쪽 풍경을 표면으로 오인하지 않는다.
2. 원래 재질로 돌아온 뒤 등화, 건물, 하늘의 기여를 한 번에 하나씩 뺀다. 채널 하나 이상이 8 이상 변한 픽셀을 센다. 각 광원의 결과는 겹칠 수 있다. 낮의 가로등과 과다 노출도 검사한다.
3. 반사 목록을 직전 8방향에서 갱신한 조건을 만들기 위해 중심을 1.999m씩 옮긴다. 실제 카메라와 차체는 같은 자세를 유지한다. 전후 PNG 차이는 별도 검사에서 휘도 차이 8 이상을 세고, 표면 밖의 차이를 확인한다. 휘도는 8비트 RGB에 각각 54, 183, 19를 곱해 더하고 256으로 나눈 값이다.

도장 1,017,623픽셀과 유리 359,666픽셀을 확인했다. 이전 배포에서 휘도가 8 이상 달라진 898,627픽셀은 모두 두 표면 안에 있었다. 바깥의 최대 차이는 3이었다. 64장 모두 도장과 유리에서 따로 하늘의 기여를 확인했다. 한 화면에서 세 채널이 모두 250 이상인 면적은 도장 0.068%, 유리 0.092% 이하였다. 여덟 방향으로 바꾼 512회에서 화면 휘도의 최대 차이는 0이었다. 기준과 같은 위치의 비교까지 포함해 최대 87콜이었다.

| 위치 | 가로등 | 외벽·창 | 하늘 |
| --- | ---: | ---: | ---: |
| 브로드 12:30 | 0 | 27,027 | 178,033 |
| 강변 합류 18:00 | 0 | 0 | 288,348 |
| 파크웨이 18:00 | 238 | 16,550 | 170,536 |
| 올드 시티 01:00 | 4,857 | 6,807 | 173,236 |

같은 18시에도 강변에서는 건물이 비치지 않는다. 이전 차의 뒷유리 아래쪽에 남던 검은 지붕선이 사라지고 구름이 이어진다. 파크웨이에서는 해 쪽 도장에 길게 남는 빛과 맞은편 건물이 나란히 보인다. 브로드에서는 유리에 좌우 창의 방향이 갈리고, 올드 시티는 가로등의 밝은 점 아래에 점등한 창이 구분된다.

### 석양에서 처음 기각한 이유

시드 20261219, 첫 호출을 받은 순정 FF의 정지 화면에서 양쪽 후미등의 윗선을 찾았다. 그 선에서 21픽셀 위로 올라가 가로 100, 세로 10픽셀의 푸른 도장을 읽었다. [기존 검사](../dev/browser/visibility.ts)는 어스름과 심야에 도장의 휘도 중앙값이 노면보다 5를 초과해 밝을 것을 요구한다. 0~255 RGB의 가중치는 0.2126, 0.7152, 0.0722다.

처음에는 하늘의 간접광을 너무 적게 남겼다. 18시 WebGPU에서 도장 54.8, 노면 54.2로 차이가 0.6에 그쳐 배포에서 제외했다. 하늘에서 받는 간접광을 늘리고 어두울 때 차체를 따로 밝히는 효과를 줄였다. 선명한 구름의 세기와 가로등의 범위, 측정 위치와 판정 조건은 유지했다.

| 시각 | 이전 도장 | 수정 도장 WebGPU / WebGL2 | 수정 노면 WebGPU / WebGL2 | 도장과 노면의 차이 |
| --- | ---: | ---: | ---: | ---: |
| 12:30 | 104.5 | 99.5 / 99.3 | 122.7 / 122.6 | −23.2 / −23.3 |
| 18:00 | 65.9 | 65.6 / 65.6 | 54.2 / 54.2 | 11.4 / 11.4 |
| 01:00 | 42.9 | 43.4 / 43.4 | 33.8 / 33.8 | 9.6 / 9.6 |
| 07:30 | 79.2 | 80.2 / 80.2 | 66.1 / 66.1 | 14.1 / 14.1 |

표는 각각 압축을 푼 배포본을 썼다. 두 경로 모두 DRS 100%였다. 전후 16장 모두 표본 1,000개가 도장에 들어갔다. [재검사](../scripts/art-hatch.mjs)는 원본 PNG의 해시와 도장·도로·외벽 RGB를 [재질 자료](metrics/1.36.0-coat.json.gz)에 보관해 중앙값과 파란색 픽셀 수를 다시 계산한다.

## 열 장면과 주행

왼쪽은 이전 화면, 오른쪽은 변경 후다. 변화량은 1280×720에서 색상 채널 하나 이상이 달라진 픽셀 수다. 표의 수치 순서는 WebGPU, WebGL2다. 각 링크에서 폭 480픽셀의 전후 모습을 대조할 수 있다. 화면 안에 보이는 표본 수는 주행 안내와 표식의 기존 가림을 제외하고 집계했다.

| 장면 | WebGPU | WebGL2 | 바뀐 픽셀 | 보이는 표본 | 관찰과 판정 |
| --- | --- | --- | ---: | ---: | --- |
| C1 | [기본](images/art/1.36.0/broad-webgpu.jpg) | [폴백](images/art/1.36.0/broad-webgl2.jpg) | 17,504 / 17,492 | 3,015 / 3,015 | 지붕에 구름이, 유리에는 양쪽 창이 비친다. 시청 시계와 신호를 가리지 않아 채택했다. |
| C2 | [기본](images/art/1.36.0/merge-webgpu.jpg) | [폴백](images/art/1.36.0/merge-webgl2.jpg) | 25,132 / 25,138 | 6,905 / 6,905 | 강변인데도 유리에 남던 검은 지붕선을 걷어냈다. 합류선과 난간이 잘 보여 채택했다. |
| C3 | [기본](images/art/1.36.0/parkway-webgpu.jpg) | [폴백](images/art/1.36.0/parkway-webgl2.jpg) | 17,544 / 17,552 | 2,063 / 2,063 | 역광 속에서 건물과 하늘의 경계가 지붕에 비친다. 차선과 후미등을 구분할 수 있어 채택했다. |
| C4 | [기본](images/art/1.36.0/old-city-webgpu.jpg) | [폴백](images/art/1.36.0/old-city-webgl2.jpg) | 19,879 / 19,861 | 1,875 / 1,875 | 가로등과 창 불빛이 비친다. 승객·표식과 연석을 유지해 채택했다. |
| S1 | [기본](images/art/1.36.0/S1-webgpu.jpg) | [폴백](images/art/1.36.0/S1-webgl2.jpg) | 0 / 0 | 2,265 / 2,265 | 피트와 출발 칸, 계측선을 유지했다. |
| S2 | [기본](images/art/1.36.0/S2-webgpu.jpg) | [폴백](images/art/1.36.0/S2-webgl2.jpg) | 0 / 0 | 2,280 / 2,280 | 제동판과 다음 진행 방향을 유지했다. |
| S3 | [기본](images/art/1.36.0/S3-webgpu.jpg) | [폴백](images/art/1.36.0/S3-webgl2.jpg) | 0 / 0 | 2,265 / 2,265 | 고속 숲길에서 진행 방향과 경계를 유지했다. |
| S4 | [기본](images/art/1.36.0/S4-webgpu.jpg) | [폴백](images/art/1.36.0/S4-webgl2.jpg) | 0 / 0 | 1,231 / 1,231 | 카루셀 콘크리트와 두 줄의 타이어 자국을 유지했다. |
| S5 | [기본](images/art/1.36.0/S5-webgpu.jpg) | [폴백](images/art/1.36.0/S5-webgl2.jpg) | 0 / 0 | 2,267 / 2,267 | 전조등, 고스트와 안내를 유지했다. |
| S6 | [기본](images/art/1.36.0/S6-webgpu.jpg) | [폴백](images/art/1.36.0/S6-webgl2.jpg) | 0 / 0 | 2,250 / 2,250 | 남쪽 경사와 목책 옆 풀, 출구를 유지했다. |

[필수 영역 대조](metrics/1.36.0-art.json.gz)에서 20쌍의 입력과 카메라·차량 상태가 같았다. 서킷 12쌍은 픽셀 차이가 없었다. 도심의 시청과 신호·거리명·회전·정차 안내에서 새 가림이 없었다. 차종과 충돌 조건을 포함한 1,056건의 압축 기록은 1.35.0과 바이트가 같았다. 두 경로의 주간·심야에서 가로등과 신호기를 파손한 여덟 사례마다 충격·소리·화면 반응이 한 번씩 발생하고 등화가 복구됐다. 반사 목록의 제거와 복구는 [파손 상태 테스트](../tests/body-reflection.test.ts)에서도 별도로 확인했다.

시청과 올드 시티의 시계, 광장과 상점 5곳을 네 시간대에 두 번씩 보았다. [80개 측정](metrics/1.36.0-urban-sampling.json.gz) 모두 1.34.0의 입력, 궤적, 차체와 카메라가 같았다. 시곗바늘 64개의 양쪽과 중심을 재측정했다. 가장 낮은 대비는 시침과 분침에서 각각 121.0과 120.8이었다.

첫 화면까지 개발용 코드의 유입은 없었다. 캐시 없이 로컬에서 각각 9개 응답, 전송 2,273,672바이트를 받았다. 양쪽에서 크레디트 111개와 지도·고지문·매니페스트를 대조했다. ZIP은 5,140,147바이트, 정적 파일은 32개 10,843,542바이트였다.

## 실시간 비용

Apple M3 Max, 64GiB, Chrome 159.0.8154.113. 기본 WebGPU와 WebGL2 폴백에서 녹화 없이 측정했다. 수치의 적용 범위는 이 장비와 설정이다. 사람의 선호와 다른 그래픽 장치에서의 결과는 별도 평가 대상이다.

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 122.70 | 100 |
| 도심 1280×720 | WebGL2 | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 123.20 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 160.51 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.8 / 16.8 / 16.8 | 66 / 1,366,199 | 161.01 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 157.98 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,800 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 159.82 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 161.26 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 160.10 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 158.55 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 160.58 | 100 |

총 10조건 111,595프레임에서 가장 높은 p95는 16.8ms, p99는 16.8ms였다. 최대 간격은 16.8ms, 드로우 콜은 최대 94회, 렌더 해상도는 100%였다.

### 반사 갱신의 메모리

Chrome에서 첫 운송 2,422프레임씩 두 차례 표집했다. 아래 값은 힙 표집에서 호출한 코드를 추정한 프레임당 바이트다. WebGPU와 WebGL2 모두 이전 버전과 현재 버전의 렌더러 추정 범위가 겹쳤다. 시뮬레이션·라이브러리·브라우저가 차지하는 몫은 전체에만 포함한다.

| 경로 | 전체 1.35.0 | 전체 1.36.0 | 렌더러 1.35.0 | 렌더러 1.36.0 |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | 120,488 / 119,323 | 119,082 / 119,810 | 2,106 / 2,208 | 2,165 / 2,147 |
| WebGL2 | 133,356 / 132,444 | 133,077 / 133,514 | 2,118 / 2,176 | 2,163 / 2,141 |

[두 버전의 표집과 별도 호출](metrics/1.36.0-urban-sampling.json.gz)에 소스 위치를 남겼다. WebGPU에서 반사 갱신 함수에 귀속된 추정치는 두 번에 각각 4와 2바이트, WebGL2에서는 두 번 모두 표본이 없었다. GPU 제출을 멈추고 위치를 바꿔 가며 같은 함수를 32,768번씩 두 번 따로 호출했다. 측정용 루프를 포함해 호출당 23.70~24.24바이트가 기록됐다. 좌표만 계산하는 대조 루프는 0~75.58바이트였다. 갱신 코드는 생성할 때 만든 벡터를 다시 쓴다. 표집 결과만으로 전체 게임의 힙 할당이 0이라고 단정할 수는 없다.

<a id="replay"></a>

## 재현

정지 화면과 재질 검사는 개발용 계측을 포함한다. 첫 요청과 출처 확인에는 압축을 푼 배포본을 쓴다. 차량과 도시 표면은 게임 자체 형상·셰이더와 [등록한 자료](../ASSETS_LICENSE.md)만 사용했다.

```bash
set -e
work=$(mktemp -d)
old="$work/old"
run="$work/run"
first="$work/before"
last="$work/after"
git worktree add --detach "$old" 678cef580931690c26527a77436eea55134bf32b
git worktree add --detach "$run" c122b67c519c6b2f7e45a81f1763e6079c67c9da
for src in "$old" "$run"
do
  (
    cd "$src"
    out="$first"
    if [ "$src" = "$run" ]; then out="$last"; fi
    mkdir -p "$out"
    npm ci
    npm run package:release
    unzip -q artifacts/redline-fare-*.zip -d "$out/site"
    REDLINE_BUILD_DIR="$out/site" REDLINE_VISIBILITY_DIR="$out/visibility" npm run test:browser:visibility
    export REDLINE_VIEWS_DIR="$out"
    npm run art:contacts
    npm run art:city -- --shops --lights --boarding
    npm run art:circuit -- --lights
    if [ "$src" = "$old" ]
    then
      REDLINE_ALLOCATIONS_DIR="$first/sample-a" npm run test:browser:allocations
      REDLINE_ALLOCATIONS_DIR="$first/sample-b" npm run test:browser:allocations
      cp "$run/dev/browser/streets.ts" dev/browser/streets.ts
      REDLINE_VIEWS_DIR="$out/lineup" npm run art:city -- --lineup --lights
    else
      REDLINE_VIEWS_DIR="$out/lineup" npm run art:city -- --lineup --lights --reflections
    fi
  )
done

cd "$run"
npm run test -- tests/body-reflection.test.ts
export REDLINE_VIEWS_DIR="$last"
cmp "$first/impacts.json.gz" "$last/impacts.json.gz"
npm run art:compare -- "$first" "$last"
npm run art:gate -- "$first" "$last" --preflight
node scripts/art-shops.mjs "$first" "$last" "$last/shops.json.gz"
node scripts/art-coat.mjs "$first" "$last" --preflight
REDLINE_VIEWS_DIR="$last/dial" npm run art:quay -- --clocks
REDLINE_VIEWS_DIR="$last/steady" npm run art:city -- --steady old-city
export REDLINE_BUILD_DIR="$last/site"
npm run test:browser:credits
npm run test:browser:cold
REDLINE_VIEWS_DIR="$last/poles" npm run test:browser:poles -- --stills
REDLINE_ALLOCATIONS_DIR="$last/sample-a" npm run test:browser:allocations
REDLINE_ALLOCATIONS_DIR="$last/sample-b" npm run test:browser:allocations
unset REDLINE_BUILD_DIR
REDLINE_VIEWS_DIR="$last/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$last/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$last/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$first" "$last" --collect
npm run art:package -- "$first" "$last"
node scripts/art-review.mjs 1.36.0
node scripts/art-coat.mjs "$first" "$last"
node scripts/art-coat.mjs
node scripts/art-urban-sampling.mjs 1.36.0 "$first" "$last"
node scripts/art-urban-sampling.mjs 1.36.0
```

기각한 석양의 대비도 다시 볼 수 있다. 아래 검사는 해당 장비에서 18:00의 밝기 비교에서 중단됐다. 바로 앞의 통과 절차와 분리해 실행한다.

```bash
failed="$work/rejected"
git worktree add --detach "$failed" 72f3986f06e803bcfb39b8704507d141a21a9855
cd "$failed"
npm ci
npm run package:release
unzip -q artifacts/redline-fare-1.36.0.zip -d "$work/dusk"
REDLINE_BUILD_DIR="$work/dusk" REDLINE_VISIBILITY_DIR="$work/observed" npm run test:browser:visibility
```

[최종 회귀](artwork.md#phase-17)에서 같은 표면을 다시 검사한다. 이 단계에서는 정지 화면만 사용했다. 파일 바이트와 세부 픽셀은 브라우저·GPU·글꼴·압축 도구에 따라 달라질 수 있다.
