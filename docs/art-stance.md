# 첫 화면과 도심 노면의 접지 · 1.36.1

첫 화면의 차를 옆에서 보면 타이어 아래쪽이 도로에 잠겨 있었다. 운행을 시작하면 차고가 거의 그대로인데도 바퀴가 순간적으로 위로 올라왔다. 첫 물리 틱 전에는 하중을 받은 차체에 서스펜션이 완전히 늘어진 바퀴를 달고 있었다. 이미 달리고 있는 차에서는 그림자를 만드는 네 면이 도로 아래 놓여 있었다.

[주행 계획](artwork.md#phase-17) · [차체와 바퀴](art-vehicles.md) · [차선과 선로](art-streets.md) · [도심의 반사](art-coat.md)

| 빌드 | 코드 | ZIP SHA-256 |
| --- | --- | --- |
| 1.36.0 | `c122b67c519c6b2f7e45a81f1763e6079c67c9da` | `a62ca72b0fa716b8215c7c28bb563972d0a3d845bf9bbfa44ba351af0c7e6d9f` |
| 1.36.1 | `376ba8817646e41061a08b7ce1d5df28a90e2ab6` | `b246fc4c9ed735f8e98866b97b451a24558771315228ab4729aaf5464f3d3243` |

## 메뉴에서 운행을 시작할 때

![출발 전 뒷바퀴와 도로. 왼쪽이 이전, 오른쪽이 수정한 장면](images/art/1.36.1/first-webgpu.jpg)

[WebGL2 첫 화면](images/art/1.36.1/first-webgl2.jpg) · [8차종의 측면 WebGPU](images/art/1.36.1/stance-webgpu.jpg) · [WebGL2](images/art/1.36.1/stance-webgl2.jpg)

메뉴에서는 물리 시간이 흐르지 않는다. 첫 바퀴 스냅샷은 접지가 거짓이고 도로 법선도 비어 있다. 반면 차체는 무게와 스프링 강성에서 계산한 평형 높이로 시작한다. 차의 중심과 타이어의 회전축 사이에 차이가 생겼다.

- [첫 배치](../src/renderer/renderer-controller.ts)는 도심의 틱 0에서만 쓴다. [서스펜션 축](../src/renderer/wheel-contact.ts)을 따라 타이어 반경만큼 바퀴 중심과 시작 평면의 거리를 맞춘다. 서스펜션이 닿지 않는 거리에서는 원래 자세를 유지한다.
- 주행이 시작되면 실제 접촉점과 법선을 쓴다. 바퀴가 뜬 경우 해당 바퀴의 그림자를 끈다. 서킷의 경사면 보간, 타이어 계산과 120Hz 물리 입력을 유지했다.
- 양쪽 ZIP을 각각 열고 시드 20261219, 순정 8차종, Comfort, 1280×720에서 첫 화면과 출발 직후를 비교했다. 같은 차끼리 설정, 카메라 행렬, 차체와 물리 상태를 확인했다. 시작 화면에는 동작 줄이기를 켰고 첫 운행은 별도 가감속 입력 없이 64회 화면을 갱신했다.
- [배포본의 응답](../dev/art/served.ts)을 해시로 확인하고 HUD를 포함한 원래 화면을 먼저 남겼다. 그 뒤 [측면 확인](../dev/art/tyre-view.ts)에서는 차량과 물리 시간을 고정한 채 카메라를 좌우로 옮겼다. 같은 화면에서 접지 그림자만 끈 원본과 다시 켠 원본을 대조했다. 모든 꼭짓점에 실제 바퀴의 변환 행렬을 적용해 가장 낮은 지점을 찾았다.

| 시점 | 접지면에서 가장 먼 타이어 끝 | 그림자가 보인 픽셀 합계 | 타이어별 최소 | 최대 드로우 콜 |
| --- | ---: | ---: | ---: | ---: |
| 첫 화면 | 아래 100.825mm → 0.000002mm 미만 | 0 → 52,140 | 711 | 82 |
| 운행 후 132틱 | 양쪽 모두 위 1.013mm 미만 | 0 → 56,614 | 830 | 84 |

8차종과 두 렌더러를 합해 시점별 64개 바퀴를 확인했다. 첫 화면에서는 원래 모든 타이어가 도로 아래로 71.86~100.83mm 들어갔다. 수정 후 수학적 접점의 높이는 첫 화면에서 정확히 0이고 132틱에서 오차가 0.00011mm 이내다. 타이어 끝과 접점 사이에는 원형 타이어를 다각형으로 그릴 때 생기는 차이가 있다. 132틱에서는 이전 버전과 바퀴 좌표·회전·그림자 위치가 일치하고 노면을 고쳐 가려지던 그림자가 보인다.

[첫 화면의 원자료](metrics/1.36.1-parked.json.gz)에는 원본 PNG의 해시, 화면의 접지점, 그림자 사각형의 네 모서리, 켜고 끈 화면에서 달라진 픽셀의 좌표와 RGB가 있다. 그림자의 효과는 타이어 가까이에서 휘도 차이가 8 이상인 픽셀로 센다. RGB에 각각 54, 183, 19를 곱해 더하고 256으로 나눴다.

## 아스팔트가 접지 그림자를 가리던 이유

도심의 충돌 평면 높이는 0이다. 1.36.0에서 아스팔트는 10mm, 선로와 돌길은 12mm, 차선·노면 표시는 16~19mm, 포트홀 무늬는 22mm 위에 그렸다. 바퀴의 접지 그림자는 9mm에서 도로에 가렸다. 실제로 그림자를 그리고 있다는 검사만으로 발견하기 어려웠다.

처음에는 일곱 면의 높이를 0으로 맞추고 카메라에 대한 각도에 따라 깊이를 보정했다. [첫 시안](https://github.com/SaehwanPark/redline-fare/commit/a3375aac07536dd0e7db548f8319ce2ded24c3f4)의 ZIP은 `3f9c1851bcd23357532e9a6678f15bcbdcf59fa3da641f320470e602d21cab0b`다. 보정 후 표면을 정방향과 역방향으로 그리자 [47곳에서 기대한 표면과 달랐다](metrics/1.36.1-rejected-depth.json.gz). 특히 낮은 시점에서는 넓은 바닥이 아스팔트 위로 보였다. 이 빌드는 기각했다.

수정본에서는 [바닥에서 포트홀까지](../src/renderer/street-depth.ts) 같은 평면의 일곱 층을 먼저 그린다. 흙바닥, 아스팔트, 돌길, 선로, 차선, 노면 표시, 포트홀 차례다. 층마다 깊이를 기록하되 같은 높이의 앞선 층을 덮어쓸 수 있게 했다. 완성된 노면의 깊이는 그 뒤에 그리는 차체·건물·보도와 그림자의 가림에 사용한다.

[정지 화면의 깊이 검사](../dev/art/street-depth.ts)는 원래 게임 장면의 지오메트리와 인스턴스 행렬을 사용한다. 가림을 판별할 때는 다른 물체를 제외하고 각 표면을 한 색으로 표시한다. 먼저 깊이 검사를 끄고 아래에서 위로 그려 각 픽셀에 남아야 하는 표면을 기록했다. 수정본에서는 그리기 우선순위를 유지한 채 장면에 등록한 순서를 뒤집었다. 일반 물체가 받을 깊이 검사를 확인하려고 한 변 36m의 시험판을 노면 아래 10cm, 위 10cm에 차례로 두었다. 아래의 판은 모두 가려져야 하고 위의 판은 판만 그렸을 때와 모든 픽셀의 위치가 같아야 한다.

[검사 지점과 픽셀 수](metrics/1.36.1-street-depth.json.gz)에는 도심의 주행 카메라 네 곳과 선로·돌길·포트홀·출발 위치가 있다. 뒤의 네 곳에서는 높이 0.35·1.3·3.2·12m와 방향 세 가지를 조합했다. 렌더러별 52개 시점, 합계 104개다. 보호된 단서의 검사는 HUD와 원래 조명을 포함한 정지 화면에서 따로 했다.

| 렌더러 | 비교한 픽셀 | 첫 시안 오차 | 수정본 오차 | 위쪽 시험판의 기준과 일치한 픽셀 |
| --- | ---: | ---: | ---: | ---: |
| WebGPU | 47,923,200 | 501,064 (23곳) | 0 | 25,775,841 |
| WebGL2 | 47,923,200 | 651,692 (24곳) | 0 | 25,775,841 |

두 시안의 카메라·투영 행렬이 모두 같았다. 표면별 픽셀 수의 기준은 각 실행에서 다시 구했다. WebGL2에서 9개 시점의 기준 면적이 조금 달랐다. 한 시점에서 일곱 층과 배경의 픽셀 수 차이를 절댓값으로 합치면 최대 16이었다. 위 오차는 각 실행의 기준에서 표면이 달라진 위치를 한 번씩 센 값이다.

## 열 장면과 회귀

왼쪽은 이전 화면, 오른쪽은 변경 후다. 변화량은 1280×720에서 색상 채널 하나 이상이 달라진 픽셀 수다. 표의 수치 순서는 WebGPU, WebGL2다. 각 링크에서 폭 480픽셀의 전후 모습을 대조할 수 있다. 화면 안에 보이는 표본 수는 주행 안내와 표식의 기존 가림을 제외하고 집계했다.

| 장면 | WebGPU | WebGL2 | 바뀐 픽셀 | 보이는 표본 | 관찰과 판정 |
| --- | --- | --- | ---: | ---: | --- |
| C1 | [기본](images/art/1.36.1/broad-webgpu.jpg) | [폴백](images/art/1.36.1/broad-webgl2.jpg) | 297,683 / 297,699 | 3,015 / 3,015 | 바퀴 아래의 그림자와 도로가 만난다. 횡단보도·차선과 시청 시계를 유지했다. |
| C2 | [기본](images/art/1.36.1/merge-webgpu.jpg) | [폴백](images/art/1.36.1/merge-webgl2.jpg) | 326,462 / 326,489 | 6,905 / 6,905 | 난간 앞 합류선과 가장자리 도색의 순서를 확인했다. 이 틱에서는 인접 차량의 차간 거리를 판정하지 않았다. |
| C3 | [기본](images/art/1.36.1/parkway-webgpu.jpg) | [폴백](images/art/1.36.1/parkway-webgl2.jpg) | 226,132 / 226,076 | 2,063 / 2,063 | 역광 아래 정지선과 횡단보도가 아스팔트에 가려지지 않았다. |
| C4 | [기본](images/art/1.36.1/old-city-webgpu.jpg) | [폴백](images/art/1.36.1/old-city-webgl2.jpg) | 199,261 / 199,230 | 1,875 / 1,875 | 돌길 위의 승차 구역과 연석, 승객의 위치를 유지했다. |
| S1 | [기본](images/art/1.36.1/S1-webgpu.jpg) | [폴백](images/art/1.36.1/S1-webgl2.jpg) | 2 / 1 | 2,265 / 2,265 | 피트와 출발 칸, 계측선을 유지했다. |
| S2 | [기본](images/art/1.36.1/S2-webgpu.jpg) | [폴백](images/art/1.36.1/S2-webgl2.jpg) | 0 / 0 | 2,280 / 2,280 | 제동판과 정점 안내를 유지했다. |
| S3 | [기본](images/art/1.36.1/S3-webgpu.jpg) | [폴백](images/art/1.36.1/S3-webgl2.jpg) | 0 / 0 | 2,265 / 2,265 | 고속 숲길의 경계와 진행 방향을 유지했다. |
| S4 | [기본](images/art/1.36.1/S4-webgpu.jpg) | [폴백](images/art/1.36.1/S4-webgl2.jpg) | 0 / 0 | 1,231 / 1,231 | 경사에서 좌우 바퀴 사이의 표면과 안내를 유지했다. |
| S5 | [기본](images/art/1.36.1/S5-webgpu.jpg) | [폴백](images/art/1.36.1/S5-webgl2.jpg) | 0 / 0 | 2,267 / 2,267 | 전조등, 고스트와 안내를 유지했다. |
| S6 | [기본](images/art/1.36.1/S6-webgpu.jpg) | [폴백](images/art/1.36.1/S6-webgl2.jpg) | 0 / 0 | 2,250 / 2,250 | 급경사와 목책 옆 풀, 출구를 유지했다. |

- 여덟 화면의 건물·신호·노면 안내를 [점포 가림 검사](../scripts/art-shops.mjs)로 비교했다. 점포가 새로 가린 단서는 없었다. 충돌 1,056조건의 압축 파일도 일치했다.
- 서킷 S2~S6은 전후 RGB가 같았다. S1은 WebGPU에서 2픽셀, WebGL2에서 1픽셀의 채널 하나가 1단계씩 달랐다. [같은 틱의 재촬영](metrics/1.36.1-pit-repeat.json.gz)에서 이전 빌드는 두 번 같았다. 수정본에서만 같은 세 픽셀이 다시 1단계 바뀌어 두 번째 촬영끼리는 차이가 없었다. 같은 빌드 내에서 반복되는 미세한 변동으로 기록했다. 원자료의 각 행에는 가로·세로 좌표, 이전·수정본의 첫 RGB, 같은 순서의 두 번째 RGB가 들어 있다.
- [첫 운행·대기·전송·할당 기록](metrics/1.36.1-first-checks.json.gz)에서 두 경로 모두 첫 화면을 26초 이상 둔 뒤 같은 첫 호출을 받았다. 동작 줄이기와 일시정지 120프레임씩, 메뉴 60프레임, 조작 안내 30프레임 동안 추가 그리기가 0회였다. 복귀 후 60프레임 모두 갱신했다. 고지 111개와 지도·고지 파일도 확인했다.
- 캐시가 없는 첫 화면은 각각 9응답, 전송 2,273,950바이트였다. 배포 ZIP은 5,140,435바이트, 정적 파일 32개는 10,843,991바이트다. 모듈 경계 위반은 없었다.
- 2,422프레임씩 추출한 렌더러 코드의 힙 할당 추정치는 WebGPU에서 프레임당 2,165→2,146바이트, WebGL2에서 2,163→2,069바이트였다. 이는 기존 코드를 포함한 표집치다. 바퀴 위치를 맞출 때는 준비한 벡터와 수치 계산만 쓰고 노면 순서는 장면 생성 시 고정한다. 두 함수에서 새 할당을 만드는 코드는 없으며 표집만으로 힙 할당이 전혀 없다고 단정할 수는 없다.
- [테스트](../tests/vehicle-rig.test.ts)와 [노면 검사](../tests/street-paint.test.ts)를 포함해 71개 파일의 286개가 통과했다.

## 실시간 비용

Apple M3 Max, 64GiB, Chrome 159.0.8154.113. 녹화 없이 도심 퇴근길과 북쪽 코스의 낮·심야를 분리해 측정했다. 다른 장비와 사람의 체감은 미판정이다.

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 123.00 | 100 |
| 도심 1280×720 | WebGL2 | 12,601 | 16.7 / 16.8 / 16.8 | 94 / 1,024,398 | 123.56 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,800 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 161.58 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 160.08 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 157.85 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 66 / 1,366,199 | 159.90 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 160.36 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 160.84 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,800 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 161.35 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 69 / 1,375,243 | 160.42 | 100 |

총 10조건 111,596프레임에서 가장 높은 p95는 16.7ms, p99는 16.8ms였다. 최대 간격은 16.8ms, 드로우 콜은 최대 94회, 렌더 해상도는 100%였다.

<a id="replay"></a>

## 재현

Chrome과 FFmpeg가 필요하다. 촬영·검증 도구는 개발 전용이다. 공개한 숫자는 두 배포본을 사용했고 브라우저, 그래픽 장치와 압축 도구에 따라 세부 픽셀과 파일의 해시는 달라질 수 있다.

```bash
set -e
work=$(mktemp -d)
before="$work/before"
after="$work/after"
old="$work/old"
run="$work/run"
git worktree add --detach "$old" c122b67c519c6b2f7e45a81f1763e6079c67c9da
git worktree add --detach "$run" 376ba8817646e41061a08b7ce1d5df28a90e2ab6
for src in "$old" "$run"
do
  (
    cd "$src"
    out="$before"
    extra=()
    if [ "$src" = "$run" ]
    then
      out="$after"
      extra=(--depth)
    fi
    npm ci
    npm run package:release
    python3 "$run/scripts/art-candidate.py" "$out" --source "$src"
    export REDLINE_VIEWS_DIR="$out"
    export REDLINE_BUILD_DIR="$out/site"
    REDLINE_VISIBILITY_DIR="$out/visibility" npm run test:browser:visibility
    if [ "$src" = "$old" ]
    then
      REDLINE_ALLOCATIONS_DIR="$out/alloc" npm run test:browser:allocations
    fi
    npm run art:contacts
    npm run art:city -- --shops --lights --boarding "${extra[@]}"
    npm run art:circuit -- --lights
    REDLINE_VIEWS_DIR="$out/second" npm run art:circuit -- --lights S1
  )
done

cd "$run"
export REDLINE_BUILD_DIR="$after/site"
export REDLINE_VIEWS_DIR="$after"
npm run test -- tests/vehicle-rig.test.ts tests/street-paint.test.ts
npm run art:parked -- "$before"
npm run art:parked -- "$after"
node scripts/art-parked.mjs "$before" "$after" --preflight
node scripts/art-street-depth.mjs 1.36.1 "$after" --preflight
npm run art:paint
npm run art:streets
cmp "$before/impacts.json.gz" "$after/impacts.json.gz"
node scripts/art-shops.mjs "$before" "$after" "$after/shops.json.gz"
npm run art:compare -- "$before" "$after"
npm run art:gate -- "$before" "$after" --preflight
REDLINE_IDLE_DIR="$after/idle" npm run test:browser:idle
npm run test:browser:credits
npm run test:browser:cold
REDLINE_ALLOCATIONS_DIR="$after/alloc" npm run test:browser:allocations
npm run test:browser:first
unset REDLINE_BUILD_DIR
REDLINE_VIEWS_DIR="$after/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$after/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$after/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$before" "$after" --collect
npm run art:package -- "$before" "$after"
node scripts/art-review.mjs 1.36.1
node scripts/art-street-depth.mjs 1.36.1 "$after"
node scripts/art-parked.mjs "$before" "$after"
node scripts/art-street-depth.mjs 1.36.1
node scripts/art-parked.mjs
npm run art:candidate -- "$after"
```

### 기각한 깊이 보정 재현

별도 폴더에서 첫 시안을 실행하면 마지막 명령이 잘못 표시된 지점과 합계를 출력하고 실패한다. 수정본의 통과 기록과 분리해 둔다.

```bash
bad=$(mktemp -d)
git worktree add --detach "$bad/biased" a3375aac07536dd0e7db548f8319ce2ded24c3f4
(
  cd "$bad/biased"
  npm ci
  npm run package:release
  export REDLINE_VIEWS_DIR="$bad/failed"
  npm run art:candidate -- "$REDLINE_VIEWS_DIR"
  npm run art:city -- --shops --lights --boarding --depth
  node scripts/art-street-depth.mjs 1.36.1 "$REDLINE_VIEWS_DIR" --preflight
)
```

공개한 두 기록의 카메라와 시점별 오차는 다음과 같이 비교할 수 있다.

```bash
python3 - <<'PY'
import gzip, json
def shots(tag):
  with gzip.open("docs/metrics/1.36.1-" + tag + "-depth.json.gz") as stream:
    return {(scene["key"], t["key"]): t for scene in json.load(stream) for t in scene["rows"]}
a, b = shots("rejected"), shots("street")
assert a.keys() == b.keys() and len(a) == 104
assert all(a[k][f] == b[k][f] for k in a for f in ["eye", "projection"])
for g in ["webgpu", "webgl2"]:
  keys = [k for k in a if k[0].endswith(g)]
  for run in [a, b]:
    print(g, sum(run[k]["wrong"] > 0 for k in keys), sum(run[k]["wrong"] for k in keys))
PY
```
