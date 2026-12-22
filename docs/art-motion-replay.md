# 1.39.0 주행 영상 재현

[최종 비교와 영상 구간](art-release.md#clips)에서 먼저 장면을 고른다. [주행 영상 보고서](art-motion.md)에는 시간 코드와 채택 근거가 있다. 아래 절차는 **저장한 결과 재검사**와 **게임을 다시 실행해 촬영**하는 경우를 구분한다. Linux 컨테이너의 소프트웨어 렌더링이나 다른 GPU에서 만든 파일을 동일한 Chrome과 GPU의 반복 표본으로 취급하지 않는다.

## 저장한 결과 재검사

저장소 루트에서 `npm ci`로 도구를 준비한다. FFmpeg와 ffprobe가 필요하다. 이 블록은 게임이나 녹화기를 실행하지 않는다.

```bash
set -e
node scripts/art-motion-stills.mjs
node scripts/art-motion-heap.mjs
node scripts/art-motion.mjs
node scripts/art-reel-pair-checks.mjs
node --import tsx --test scripts/art-motion-integrity.mjs
node --import tsx --test scripts/art-replay-integrity.mjs
```

- [재생 자료](metrics/1.39.0-motion)는 원본 입력, 장면별 프레임과 사운드 이벤트, 비교용 카메라와 교체 직전·직후의 해시, 인코딩 검사, 두 화면을 붙인 영상의 채널과 시계를 포함한다. `summary.json.gz`는 아래 표의 세 빌드를 묶는다. `inputs`의 `.f64.gz`는 틱당 9개의 64비트 수를 기록한다. 가속·제동·조향·핸드브레이크 등 각 열은 [입력 생성기](../dev/art/takes.ts)에서 확인한다.
- [정지 화면 검사](../scripts/art-motion-stills.mjs)는 각 장면에서 개발 화면 세 장과 ZIP 화면 여섯 장의 서로 다른 모든 쌍을 대조한다. `withdrawn-S4.json.gz`와 [최초 실패 PNG](images/art/1.39.0/probes/withdrawn-first-S4-webgpu.png)는 기각한 2939745에서 한 번 관찰한 차이다. 최초 검사 실패와 두 후속 검사의 성공을 각각 재현한다.
- [영상 검사](../scripts/art-motion.mjs)는 장면과 렌더러별 `scan`, `report`, `controls`를 읽고 스냅숏·120Hz 궤적·접지·그림자·카메라·음향의 대응을 계산한다. [두 화면 비교 검사](../scripts/art-reel-pair-checks.mjs)는 저장소의 MP4에서 프레임 수, 시간 코드와 자막이 바뀌는 시점, 양쪽 음향 패킷을 다시 읽는다. 무손실 마스터와 인코딩 결과의 프레임별 SSIM은 촬영 당시의 측정치를 읽는다. 원본과 직접 다시 비교하려면 아래 촬영 절차가 필요하다.

## 비교에 쓰는 빌드

| 역할 | 소스 | ZIP SHA-256 |
| --- | --- | --- |
| 최초 기준 1.26.0 | `536b03bfc8ee1cc9513db2beb9505a49d5ce6854` | `71b94a7add6f051791c278053b7b6353788f67d99ec078ad1116687c859802d4` |
| 직전 기준 1.38.0 | `bffd063f33499f99e7bef6d44fd77ca4f38b5baf` | `504f56cb89b0e963b4e163a3b899eddf6709db04085a69abc776fbb7014a19ce` |
| 촬영 대상 1.39.0 | `298b6f05abce9515a2ca8025327fde7881c6d733` | `784954ef387bd531e82b9e02f59ba2ce86d2b0a565575234f6eba64dbd515ec1` |

## 새 측정 폴더 준비

먼저 `export REDLINE_REPLAY=1.39.0`을 설정하고 [후보 검증 절차](art-candidate-replay.md)의 새 측정 단계를 실행한다. 위 세 빌드와 촬영 자료가 필요하다. 이 절차도 같은 Bash 셸과 검증용 체크아웃에서 이어서 실행한다. `proof`는 검증 도구가 있는 체크아웃, `src`는 고정한 게임 소스, `run`은 1.39.0의 화면과 ZIP이 있는 폴더다. `base`와 `before`는 각각 1.26.0과 1.38.0이다. `art:zip-views`까지 통과한 뒤에 촬영한다. 검증 도구는 보관한 결과를 갱신하므로 새 체크아웃에서 실행하고, 이전의 MP4는 재인코딩할 때까지 보관한다.

게임을 실행하는 Chrome에서는 `site` 아래의 ZIP 원본을 연다. 계측은 Playwright의 페이지 초기화와 별도 관찰기로 행한다. 게임 패키지에 녹화기나 자동 입력 경로를 추가하지 않는다. 실제 60Hz 프레임 예산과 장시간 운행은 후보 검증 절차에서 별도로 측정한다. 영상의 60fps는 노출 간격을 뜻하며 렌더링 처리 속도를 나타내지 않는다.

```bash
cd "$proof"
motion="$root/motion"
mkdir "$motion"
for site in "$base" "$before" "$run"; do
  npm run art:candidate -- "$site" --check-site
done
(cd "$src" && REDLINE_VIEWS_DIR="$run/shadow-proof" node --import tsx dev/art/shadow-road.ts)
```

### 철회한 31f17fa와 메모리 할당 비교

V8 할당 표집을 고정한 입력과 브라우저에서 반복한다. 1.39.0이라는 표시가 같아도 소스와 ZIP이 다르다. 아래 절차는 후보 검사에서 생성한 최초 두 경로의 기록에 실행 순서를 뒤집은 두 쌍을 더한다. 버전마다 첫 1,000프레임을 제외한다. 한 번에 한 표본씩 실행한다. 카메라와 접지 그림자 투영은 같은 방식으로 다시 대조한다.

```bash
retired="$root/heap-previous"
prepare_release "$retired-src" 31f17fa300db2cb86ab7d351d50038f8f52573f5
freeze_site "$retired" "$retired-src" 1.39.0
(
  cd "$retired-src"
  export REDLINE_BUILD_DIR="$retired/site" REDLINE_CANDIDATE="$retired"
  export REDLINE_VIEWS_DIR="$retired"
  npm run art:city -- --shops --lights --boarding --depth
  npm run art:circuit -- --lights
  REDLINE_VIEWS_DIR="$retired/shadow-proof" node --import tsx dev/art/shadow-road.ts
  REDLINE_ALLOCATIONS_DIR="$retired/allocations" npm run test:browser:allocations -- --circuit
  REDLINE_ALLOCATIONS_DIR="$retired/city-allocations" npm run test:browser:allocations
)
for pass in 1 2; do
  order=(before after)
  if [ "$pass" = 2 ]; then order=(after before); fi
  for role in "${order[@]}"; do
    work="$src"
    sample="$run"
    if [ "$role" = before ]; then work="$retired-src"; sample="$retired"; fi
    (
      cd "$work"
      npm run art:candidate -- "$sample"
      diff -qr -x .vite dist "$sample/site"
      export REDLINE_BUILD_DIR="$sample/site" REDLINE_CANDIDATE="$sample"
      folder="$run/heap/$role/$pass"
      REDLINE_ALLOCATIONS_DIR="$folder/circuit" npm run test:browser:allocations -- --circuit
      REDLINE_ALLOCATIONS_DIR="$folder/city" npm run test:browser:allocations
    )
  done
done
# 각 빌드에서 프로덕션 JS를 다시 대조하고, 동일한 경로를 400프레임씩 나눠 읽는다.
for pass in 1 2 3; do
  order=(before after)
  if [ "$pass" = 2 ]; then order=(after before); fi
  for role in "${order[@]}"; do
    work="$src"
    sample="$run"
    if [ "$role" = before ]; then work="$retired-src"; sample="$retired"; fi
    (
      cd "$work"
      diff -qr -x .vite dist "$sample/site"
      test ! -e dev/browser/recheck-allocations.ts
      cp "$proof/dev/browser/allocations.ts" dev/browser/recheck-allocations.ts
      trap 'rm dev/browser/recheck-allocations.ts' EXIT
      REDLINE_ALLOCATIONS_DIR="$run/heap/$role/$pass/city" \
        node --import tsx dev/browser/recheck-allocations.ts --segments
    )
  done
done
node --import tsx dev/art/wheel-lifts.ts "$run/vehicle/wheel-stress.json.gz"
```

`art-motion-heap.mjs`는 아래에서 영상·그림자 원본을 묶은 다음 실행한다. [순간 이륙 검사](../dev/art/wheel-lifts.ts)는 전체 144랩의 보관 결과에서 바퀴가 뜬 두 랩을 처음부터 재생해 직전과 다음 틱의 접지를 확인한다.

### 독립 촬영과 카루셀

최초 20장과 배포본 두 번은 후보 검증 절차가 작성한다. 다음 두 묶음을 추가로 모두 촬영한다. 한 장면만 골라 성공한 화면과 교체하지 않는다. S4에서 같은 화면을 120번 그리는 8회에는 별도의 확인 두 번이 들어 있다. 이때 좌표 (1275, 631)의 지면, 태양 그림자와 차체 밑 그림자를 하나씩 제외하고 다시 복원한다.

밝기가 같은 색 변화까지 검사하기 위해 여덟 번 더 실행한다. 새 계측 도구만 고정 소스에 복사한다. `--rgba`에서는 세션마다 첫 캔버스를 PNG로 보관하고 첫 장과 120장의 RGBA 바이트를 매번 해시한다. [재검사](../scripts/art-motion-karussell.mjs)는 첫 캔버스와 독립된 ZIP 화면 사이에서 관측한 색 한 쌍만으로 전체 프레임 해시를 다시 만든다. 다른 좌표, 두 번째 픽셀, 다른 알파나 밝기 합계가 나오면 실패한다.

```bash
(
  cd "$src"
  export REDLINE_CANDIDATE="$run" REDLINE_BUILD_DIR="$run/site"
  for n in 1 2; do
    export REDLINE_VIEWS_DIR="$run/verification-$n"
    mkdir "$REDLINE_VIEWS_DIR"
    cp -R "$run"/{site,candidate.json,sample.zip} "$REDLINE_VIEWS_DIR/"
    npm run art:city -- --shops --lights --boarding --depth
    npm run art:circuit -- --lights
    npm run art:zip-views -- "$REDLINE_VIEWS_DIR"
    npm run art:zip-views -- "$REDLINE_VIEWS_DIR" --repeat
  done
  for n in 1 2 3 4 5 6; do
    REDLINE_VIEWS_DIR="$run/source-held/$n" npm run art:circuit -- --primary --lights --hold S4
  done
  for n in 1 2; do
    REDLINE_VIEWS_DIR="$run/receiver/$n" npm run art:circuit -- --primary --lights --hold --receiver S4
  done
  cp "$proof"/dev/art/{circuit,hold}.ts dev/art/
  git diff --exit-code -- src public
  for n in {1..8}; do
    REDLINE_VIEWS_DIR="$run/source-rgba/$n" npm run art:circuit -- --primary --lights --hold --rgba S4
  done
  (cd "$proof" && node scripts/art-motion-stills.mjs "$run")
)
```

### 가로등에 의한 변화 분리

거리의 보도·점포에 남은 빛은 초기 두 시험본과 최종 구현에서 각각 대조한다. 첫 쌍은 도로에도 셰이더를 적용한 경우다. 두 번째 쌍은 등기구별 밝기를 적용한 도로를 양쪽에 쓰고 보도·점포의 감쇠만 바꾼다. 두 쌍 모두 같은 번호의 프레임에서 빛을 켜고 끈다.

| 관찰 대상 | 소스 | ZIP SHA-256 |
| --- | --- | --- |
| 첫 쌍의 보도 감쇠 전 | `dbdb57a8aff94ba023d43c6407e60e60489192af` | `a46d8cee26e8bdc39451d763c8bf703867a3daae23d8858bfb6620204d5adad0` |
| 첫 쌍의 보도 감쇠 후 | `2939745d78ef65a4539d8242046b878920e7f8f7` | `42cac47fc388fa3edc8c1ad946ad0c340d34267a40aef7ba1cdf57bd853b184e` |
| 최종 구현에서 보도 감쇠만 해제 | `4096a3a82c8c66c04654e7b172deff19e22cf6e2` | `1a5ccb16850ed09181b860f119245a826551fc105cba97a4b0c353d9cf609bf8` |

세 번째 소스는 공개 브랜치가 없는 검사 전용 로컬 커밋이다. 아래 명령은 독립 작업 폴더에서 부모, 작성 시각과 변경한 한 줄까지 고정해 다시 만든다. `src`의 게임은 그대로 유지한다.

```bash
prepare_release "$root/first-light" dbdb57a8aff94ba023d43c6407e60e60489192af
prepare_release "$root/second-light" 2939745d78ef65a4539d8242046b878920e7f8f7
freeze_site "$motion/spill-before" "$root/first-light" 1.39.0
freeze_site "$motion/spill-after" "$root/second-light" 1.39.0
git worktree add --detach "$root/road-control" "$build"
(
  cd "$root/road-control"
  npm ci
  python3 - <<'PY'
from pathlib import Path
path = Path('src/renderer/light-pools.ts')
source = path.read_text()
old = 'range.light(streetRanges.pool, lightSettings(soft, lightColor))'
assert source.count(old) == 1
path.write_text(source.replace(old, 'lightMaterial(soft, lightColor)'))
PY
  git add src/renderer/light-pools.ts
  export GIT_AUTHOR_NAME="Redline Fare lighting control" GIT_AUTHOR_EMAIL="control@example.invalid"
  export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
  export GIT_AUTHOR_DATE="$(git show -s --format=%cI HEAD)" GIT_COMMITTER_DATE="$(git show -s --format=%cI HEAD)"
  git -c commit.gpgsign=false commit -m "Control only: hold sidewalk light at full distance"
  test "$(git rev-parse HEAD)" = 4096a3a82c8c66c04654e7b172deff19e22cf6e2
  npm run package:release
)
freeze_site "$motion/spill-reference" "$root/road-control" 1.39.0
```

### 교체 경계와 정지 반복

[관찰기](../dev/art/take.ts)의 첫 경로는 열어 볼 ZIP, 두 번째 경로는 입력 파일의 기준, 세 번째는 결과를 남길 빈 폴더다. `--cuts`는 배포 전인 후보에서도 쓸 수 있도록 1.38.0을 입력 기준으로 삼는다. 물리 입력과 시계는 공통이다. 이때 더 그린 화면은 영상에 들어가지 않는다. 배포본과 같은 휠·조향·카메라를 고정하고 소품과 신호등 목록 또는 지형·수목 묶음만 이전 위치의 것으로 바꾼다. 마지막에는 원래 상태로 되돌려 다시 그린다.

```bash
probe_cut() {
  local site="$1" output="$2" id="$3"
  shift 3
  node --import tsx dev/art/take.ts "$site" "$before" "$motion/$output" "$id" --cuts "$@" "${api_args[@]}"
}
for api in webgpu webgl2; do
  api_args=()
  if [ "$api" = webgl2 ]; then api_args+=(--webgl2); fi
  for id in S2 S3 S4 S6 rail; do
    probe_cut "$before" cuts "$id"
    probe_cut "$run" release-cuts "$id"
  done
  for id in merge old-city; do
    probe_cut "$before" signals-before "$id"
  done
  for output in release-cuts merge-1 merge-2 merge-3; do
    probe_cut "$run" "$output" merge --cells --settle
  done
  probe_cut "$run" street merge --street
  probe_cut "$run" signal merge --signal
  probe_cut "$run" wall merge --wall
  probe_cut "$run" release-cuts old-city --settle
  probe_cut "$motion/spill-before" held old-city --settle
  for case_name in spill-before spill-after spill-reference; do
    probe_cut "$motion/$case_name" "$case_name" old-city --spill
  done
  probe_cut "$run" spill-final old-city --spill
done
```

`--cells`는 주행이 끝난 뒤 13개 층의 배치마다 식별자를 심고 27×27칸에서 누락·중복과 가장 가까운 제외 위치를 확인한다. 차도 조명은 가중치 적용 전 색 배열에서 식별자를 읽는다. 마지막 행렬과 색은 원본과 대조한다. `--settle`은 합류 6곳과 승차 12곳에서 한 장면을 24번씩 그린다. 거리 요소를 숨긴 경우도 같다.

`--street`은 합류 254프레임의 근거리 소품 13개 층을, `--signal`은 308프레임의 신호등 기둥·렌즈·거리명을 숨긴다. 두 경우에 전체, 숨김, 복원의 세 상태를 각각 120번 그린다. `--wall`은 같은 지점의 숨김을 600회로 늘리고 수변 벽체 4,962개도 함께 숨긴 화면을 120번 추가한다. 앞의 두 검사에서는 [바뀐 픽셀의 좌표·색과 화면 전체의 해시](../scripts/art-motion-quay.mjs)를 보존한다. 308프레임은 [철회한 빌드의 정지 반복 기록](metrics/1.39.0-motion/withdrawn-signal.json.gz)에서 같은 픽셀을 관찰한 결과로도 대조한다. [판정기](../scripts/art-motion-signal.mjs)는 최초 실패와 재검사를 구분하고 두 번의 후속 검사에서 모든 교체와 복원에 0픽셀 차이를 요구한다.

`--spill`은 야간 승차 21·129·350·406프레임에서 보도·점포의 빛을 켜거나 끄고 120번씩 그린다. 두 시험본과 두 비교본에서 차도 조명과 교통은 유지한다. 이웃한 가로등이 함께 나타나는 문제와 한 점이 밝게 깜박이는 문제를 구분한다.

### 영상과 음향

입력의 시작점은 0틱이다. 배포본을 처음부터 실제로 진행해 필요한 최초 프레임까지 보내고, 매 프레임을 물리 2틱 간격으로 기록한다. `rail`은 720틱까지 GP 접근을 따라간 뒤 조향과 제동 입력을 고정해 벽과 충돌시킨다. 도심은 입구에 처음 한 번 배치한 뒤 영상을 위해 위치를 바꾸지 않는다. `--film`은 도심에서 수동 게임 시계와 별개인 브라우저의 미니맵 그리기를 기다린다. 캡처 전후의 미니맵 해시도 같아야 한다.

```bash
ids=(merge old-city S2 S3 S4 S6 rail)
for site in "$base" "$before" "$run"; do
  version=$(node -p 'require(process.argv[1]).version' "$site/candidate.json")
  for api in webgpu webgl2; do
    api_args=()
    if [ "$api" = webgl2 ]; then api_args+=(--webgl2); fi
    for id in "${ids[@]}"; do
      node --import tsx dev/art/take.ts "$site" "$run" "$motion/final" "$id" --film "${api_args[@]}"
      take="$motion/final/$version/$api/$id"
      node scripts/art-reel-media.mjs "$take"
    done
  done
done
node scripts/art-motion.mjs "$motion" "$run"
node scripts/art-motion-heap.mjs "$run" "$retired"
```

각 장면의 `master.mov`는 1280×720, 60fps RGB 무손실 영상이다. `audio.f32`는 48kHz 스테레오, `drive.mp4`는 H.264와 AAC다. 촬영 직후 마스터의 모든 프레임을 디코딩해 RGB 해시와 패킷 시각을 구한다. 촬영 당시의 PNG 해시도 전 프레임에 남긴다. 120프레임 간격과 기준 시점, 마지막 프레임은 원본 PNG를 따로 보관해 디코딩한 RGB와 직접 대조한다. 검사 중 개별 영상의 모든 프레임과 비교 영상의 각 절반에 SSIM 0.95 이상을 요구한다. 음향은 원래 혼합 신호와 디코딩한 AAC의 초당 지연, 매 프레임의 상관관계와 최대 크기를 대조한다.

[비교 영상 인코더](../scripts/art-reel-pair.mjs)는 도심에서 x264 medium, CRF 17, 최대 4.8Mbps, 키 프레임 간격 60을 쓴다. 서킷은 빠르게 지나가는 풀과 나무를 보존하기 위해 slow, SSIM 튜닝, CRF 16, 최대 12Mbps, 간격 180을 쓴다. 버퍼는 각각 4.8Mbit와 12Mbit다. 인코딩한 비교 영상의 파일당 점검 상한은 25,000,000바이트다. `docs/`의 검토 자료로만 제공하며 20MiB 초기 로딩과 50MiB 배포 ZIP 예산은 그대로다.

새로 만든 비교 영상은 비어 있는 별도 폴더에서 먼저 검사한다. 공개 영상에 쓰는 WebGPU 원본 두 개의 AAC 패킷은 재인코딩하지 않는다. 우측 개선판이 기본 음향이고 좌측 최초 기준은 두 번째 트랙이다. 저장소에 있는 영상은 검사가 끝날 때까지 그대로 둔다.

```bash
stage="$motion/paired"
mkdir "$stage"
ln -s "$proof/public" "$stage/public"
(
  cd "$stage"
  node "$proof/scripts/art-reel-pair.mjs" "$motion" "${ids[@]}"
  for id in "${ids[@]}"; do
    node "$proof/scripts/art-reel-pair-checks.mjs" "$motion" "$id"
  done
)
clips=docs/images/art/1.39.0
for id in "${ids[@]}"; do
  mv "$stage/$clips/$id-60.mp4" "$clips/"
done
node scripts/art-reel-pair-checks.mjs "$motion"
node scripts/art-motion.mjs
node scripts/art-reel-pair-checks.mjs
```

최종 확인은 이 문서의 [저장한 결과 재검사](#저장한-결과-재검사)와 [후보 전체 재검사](art-candidate-replay.md)를 함께 실행한다. 원본 게임의 파일 해시와 궤적은 고정한다. 다른 브라우저 버전이나 인코더로 생성한 영상을 기존 영상 해시 위에 합치지 않는다.
