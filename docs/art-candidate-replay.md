# 1.38.0과 1.39.0 후보를 다시 검증하는 방법

[1.39.0 최종 판정](art-release.md#baseline) · [1.38.0 주행과 화면](art-candidate.md) · [공통 기준](artwork.md#criteria) · [도심](art-city.md#replay) · [서킷](art-circuits.md#replay) · [카메라·조명](art-light-replay.md)

아래 명령의 기본값은 **1.39.0**이다. 이전 후보인 #114의 1.38.0을 재현하려면 같은 Bash에서 먼저 `export REDLINE_REPLAY=1.38.0`을 실행한다. 1.39.0으로 돌아오려면 `unset REDLINE_REPLAY`를 실행하고 처음부터 다시 진행한다. 버전마다 다른 폴더에서 측정한다. 1.39.0의 검사를 마치면 [주행 영상과 소리](art-motion-replay.md)를 대조한다.

## 저장소에서 기록 확인

아래 명령은 보관한 측정치, 압축된 원자료, 이미지와 SHA-256의 일관성을 확인한다. Chrome을 띄우거나 새로 운전하지 않는다. 명령마다 결과 폴더까지 전달하면 새로 수집한 자료로 문서의 원본을 교체하므로 재측정에는 별도 체크아웃을 쓴다.

```bash
set -e
v=${REDLINE_REPLAY:-1.39.0}
for k in review city-checks laps waterfront-checks street-checks circuit-checks \
  landscape release-views release-runs release-camera release-fleet release-handling release-surfaces street-depth resolution skyline rooms ramp traffic-lamps
do
  node "scripts/art-$k.mjs" "$v"
done
node scripts/art-curb-rides.mjs --version="$v"
node --import tsx --test scripts/art-replay-integrity.mjs
```

[고장 주입 검사](../scripts/art-replay-integrity.mjs)는 표시 속력을 되돌리는 과정에서 바퀴나 틱이 바뀌거나, 다섯 장 중 하나가 다른 재생에서 섞이거나, 미세한 색 변화가 측정 대상 안으로 들어오면 실패하는지 확인한다. 복원한 고스트 열 개는 모두 읽어 다시 쓴 뒤 한 바이트씩 바꿔 손상된 파일도 거르는지 확인한다. [주행 중간 표본](../scripts/art-drive-samples.mjs)은 도심에서는 1,000프레임마다 그 지점을 지난 첫 묶음과 정산마다, 서킷에서는 120프레임 묶음 열 개 중 첫 묶음마다 수집한다. 시계와 힙 표본, 처음 최다 콜에 도달한 프레임과 누적 최댓값을 대조한다. 도심의 프레임 번호는 첫 입력을 1로, 서킷의 최다 콜 인덱스는 첫 입력을 0으로 기록한다.

아래 링크는 1.39.0의 원본이다. 1.38.0의 기록은 [이전 후보](art-candidate.md)에서 확인한다.

- [장면과 예산](metrics/1.39.0-art.json.gz)에는 틱, 화면, 물리와 측정 환경이 있다. [배포 화면](metrics/1.39.0-release-views.json.gz)은 세 시점의 보호 영역 RGB와 원본 해시, [주행](metrics/1.39.0-release-runs.json.gz)은 장거리 조작과 HTTP 대조 기록을 포함한다.
- [실제 입력 이벤트를 만든 조작](metrics/1.25.0-inputs)은 압축을 풀어 바이트 단위로 재사용 여부를 판정했다. [연습과 운송](metrics/1.39.0-release-handling.json.gz)에는 마우스 면허 시험과 첫 운송의 조작, 코스별 입력·궤적 해시를 남겼다. 전체 프레임의 무손실 PNG, 개발 도구 로그와 임시 빌드는 로컬 결과 폴더에 둔다.
- [서킷과 차체](metrics/1.39.0-release-surfaces.json.gz)는 고정 화면, 갓길 묶음의 경계, 뱅크의 바퀴 경로, 시작과 출발 직후 8차종의 타이어 위치와 접지 그림자, 도장·유리의 반사와 시작점의 4개 시간대별 도장·도로·벽의 원본 픽셀을 검사한다. [세 배포본의 연석 승차](metrics/1.39.0-curb-rides.json.gz)에는 각 ZIP의 응답과 정차 중 차체·바퀴·화면 수치를 보관한다.
- [합류 대조군](metrics/1.39.0-ramp.json.gz)에서 512회의 교통 탐색과 같은 시점의 윤곽, 차간거리와 제동등을 대조한다. [등화 검사](metrics/1.39.0-traffic-lamps.json.gz)는 낮과 심야의 세 차체를 앞뒤에서 비교한다. [다리](metrics/1.39.0-skyline.json.gz)와 [올드 시티 창](metrics/1.39.0-rooms.json.gz)은 두 렌더러의 시간대별 화면과 이전 대조군을 연결한다.
- 이전 검사에서 이미 보관한 접촉, 기동, 바퀴 등의 원본은 다시 계산한 내용과 같을 때만 연결한다. 새로 실행한 것과 보관한 기록을 읽어 확인한 것을 구분한다.

## 새로 측정할 환경

macOS arm64, Apple M3 Max, 64GiB, Google Chrome 159.0.8154.113, Node.js 26.15.1, npm 12.2.3, Python 3.15.3, FFmpeg 9.1에서 실행했다. Git 이력, `ffprobe`와 `cwebp`도 필요하다. 브라우저와 GPU가 달라지면 이전 기준과 분리해 새 표본으로 보관한다. 기기와 브라우저를 바꾸고 픽셀 비교 허용치를 올려 과거 결과에 합치지 않는다.

Bash로 저장소 루트에서 시작한다. 아래 블록은 같은 셸에서 순서대로 실행한다. `proof`는 이 문서의 검사 도구가 있는 체크아웃이다. `root`에는 새 측정 폴더를 지정한다. 이전 단계에서 준비한 원자료는 같은 이름 아래 연결해도 된다. 임시 Git 작업 폴더를 지우기 전에 결과 폴더는 따로 남긴다.

```bash
set -e
proof=$PWD
v=${REDLINE_REPLAY:-1.39.0}
initial=bffd063f33499f99e7bef6d44fd77ca4f38b5baf
case "$v" in
  1.38.0) build="$initial" ;;
  1.39.0) build=298b6f05abce9515a2ca8025327fde7881c6d733 ;;
  *) exit 2 ;;
esac
root="$proof/artifacts/recheck-${v//./}"
camera=b086436e2ea29a263c858c8a7395071c5d54b72e
src="$root/candidate-src"
run="$root/candidate"
base="$root/1.26.0"
rail="$root/1.27.1"
shops="$root/1.28.0"
light="$root/1.30.0"
bank="$root/1.31.0"
street="$root/1.32.0"
revoked="$root/1.32.1"
brake="$root/1.33.0"
stance="$root/1.36.1"
sky="$root/1.37.0"
before="$sky"
original="$src"
if [ "$v" = 1.39.0 ]; then
  before="$root/1.38.0"
  original="$before-src"
fi
legacy="$root/old-observers"
guide=19cf5c97c39882395eb5fbd56b4df94b34d13a9a
end16=9b81ac432398b385ac1e7fee6ccc326633cc58c6
mkdir -p "$root"
npm ci
prepare_release() {
  git -C "$proof" worktree add --detach "$1" "$2"
  (cd "$1" && npm ci && npm run package:release)
}
prepare_release "$src" "$build"
if [ "$v" = 1.39.0 ]; then prepare_release "$original" "$initial"; fi
prepare_release "$base-src" 536b03bfc8ee1cc9513db2beb9505a49d5ce6854
prepare_release "$rail-src" 87fc3032ec9275aec32ddd3569f6a31c5da663fc
prepare_release "$shops-src" c70f5cd62df3ca0eb41cbb04f3022f0feba0553c
prepare_release "$light-src" 1f1753ffd83954bc9fae2315644af635f83b05e3
prepare_release "$revoked-src" 2cda62418005f523e7e3b418e90425e29f4d91dc
prepare_release "$brake-src" fdf9d8e81a42de52cfb287c72160d1b90b875992
prepare_release "$bank-src" "$guide"
prepare_release "$stance-src" 376ba8817646e41061a08b7ce1d5df28a90e2ab6
prepare_release "$sky-src" b980a58b610a1429eb49aba443aa1d26c606216d
git worktree add --detach "$legacy" c526070d65a155a261060f233d2fa652cabc230d
(cd "$legacy" && npm ci)
freeze_site() {
  npm run art:candidate -- "$1" --source "$2"
  cmp "$2/artifacts/redline-fare-$3.zip" "$1/sample.zip"
}
freeze_site "$base" "$base-src" 1.26.0
freeze_site "$light" "$light-src" 1.30.0
freeze_site "$run" "$src" "$v"
freeze_site "$revoked" "$revoked-src" 1.32.1
freeze_site "$brake" "$brake-src" 1.33.0
freeze_site "$stance" "$stance-src" 1.36.1
freeze_site "$sky" "$sky-src" 1.37.0
if [ "$v" = 1.39.0 ]; then freeze_site "$before" "$original" 1.38.0; fi
(
  cd "$src"
  npm run verify
  # 최신 관찰기의 평면 스튜디오와 배포용 사진을 비교한다.
  (cd "$proof" && npm run circuit:cars -- --check)
  cmp "$proof/public/circuits/cars.webp" public/circuits/cars.webp
  cmp public/circuits/cars.webp "$run/site/circuits/cars.webp"
  npm run package:release
  cmp "artifacts/redline-fare-$v.zip" "$run/sample.zip"
  git diff --exit-code -- src public
)
npm run art:candidate -- "$run" --source "$src"
cp "$src/artifacts/redline-fare-$v.zip"* "$proof/artifacts/"
```

| 실행 대상 | SHA-256 |
| --- | --- |
| 1.26.0 · 물리 2 | `71b94a7add6f051791c278053b7b6353788f67d99ec078ad1116687c859802d4` |
| 1.27.1 · 물리 3 | `e7973a746e332d0afd4c4387c3c50a1b68612507707c4bd89d9a908610542d8f` |
| 1.30.0 · 조명과 카메라 | `261a6551678809ce86232ba12bfb2278b323f0bba5fcab34e146d42841c851f4` |
| 1.32.1 · 정차 문제로 철회 | `7b7629c00a2777ba2d4725c2a0708be0fc0cef8a6fcf6c19037e86efecedb658` |
| 1.33.0 · 승차 보정 | `3ea0218f0bee4ca732bc06d42315c80804f7715a3431d5a4fc92bc028ea9e0ac` |
| 1.36.1 · 첫 화면과 도심 접지 | `b246fc4c9ed735f8e98866b97b451a24558771315228ab4729aaf5464f3d3243` |
| 1.36.2 · WebGL2 원경 누락으로 철회 | `712fb02b50f97eedb94f5322eb883f6b543ae6ac7166a1237e40c88c7a471a19` |
| 1.37.0 · 원경과 창 조명 | `87acf1e1b41edf6ad2725a31ffdf956be3b6f655c3eb7abb2e692fe205588df3` |
| 1.38.0 · 영상 검토 전 | `504f56cb89b0e963b4e163a3b899eddf6709db04085a69abc776fbb7014a19ce` |
| 1.39.0 · 영상 검토 후 | `784954ef387bd531e82b9e02f59ba2ce86d2b0a565575234f6eba64dbd515ec1` |

고스트 투명도, 오디오 신호와 마우스 시험을 개발 도구로 기록한다. 각 후보는 두 번째 빌드 뒤에도 처음 꺼낸 `site`를 유지한다.

<a id="parity"></a>

### 바로 앞 버전과의 배포 파일 차이

독립 빌드의 전체 ZIP은 각각 해당 버전의 SHA-256과 일치해야 한다. [교통 변경](art-candidate.md#traffic)과 [시간축 수정](art-motion.md) 각각의 전후를 비교하면 정적 파일 32개 중 26개가 같은 이름과 바이트를 갖는다. 다음 검사에서 소스 에셋 고지 두 개, HTML, 엔트리·서킷 세션·Three.js 청크를 따로 확인한다. 런타임을 담은 새 파일은 각각 원래 ZIP과 대조한다. 1.36.2의 철회 재현은 [1.37.0의 대조군](art-skyline.md#replay)에 있다.

```bash
python3 - "$before" "$run" <<'PY'
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
import json, re, sys
def check(path):
    root = Path(path)
    m = json.loads((root / 'candidate.json').read_text())
    archive = root / 'sample.zip'
    assert sha256(archive.read_bytes()).hexdigest() == m['zip']
    with ZipFile(archive) as z:
        assert len(m['files']) == len(z.namelist()) == 32
        for key, record in m['files'].items():
            buf = (root / 'site' / key).read_bytes()
            assert z.read(key) == buf and sha256(buf).hexdigest() == record['sha256']
    return m['files']
a,b = map(check,sys.argv[1:])
for first,second in [(a,b),(b,a)]:
    diff = sorted(name for name in first if first[name] != second.get(name))
    assert len(diff)==6
    assert {re.sub(r'-[a-zA-Z0-9_-]{8}[.]js$', '.js', x) for x in diff} == {
        'index.html','ASSETS_LICENSE.md','assets-manifest.json',
        'assets/index.js','assets/vendor-three.js','assets/circuit-session.js'}
    print(diff)
PY
```

### 기준선별 대조군

[1.31.0 도심 통합](art-waterfront.md#replay)과 [1.32.0 도로·안내](art-streets.md#replay)에서 보관한 원본 폴더를 각각 `bank`와 `street`에 둔다. 직접 생성한다면 19cf5c97과 1e29e514에서 링크의 절차를 사용한다. `bank/road-control/fixed`, `bank/live/transitions`, `street/city-allocations`도 필요하다. 여기서는 1.26.0·1.27.1·1.28.0을 현재 Chrome에서 다시 관찰한다.

```bash
prepare_release "$root/vehicle-src" b4770a53244a93d26e19c4099358ac0cafb3eb2c
(
  cd "$root/vehicle-src"
  REDLINE_VIEWS_DIR="$root/vehicle" npm run art:wheels
)
wheel="$root/vehicle/wheels.json.gz"
(
  cd "$base-src"
  export REDLINE_VIEWS_DIR="$base"
  npm run art:city
  npm run art:circuit
  npm run test:courses -- --out="$run/career/1.26.0"
)
(
  cd "$rail-src"
  rev=5316e6e66c41f7b66fa9015d7ea24c1cab311f3f
  for f in dev/art/{circuit,mounts,transitions,cell-probe,field-mask,rail-distance,rail-surface}.ts \
    dev/circuit/{film-probe,memory}.ts dev/browser/allocations.ts
  do
    git show "$rev:$f" > "$f"
  done
  export REDLINE_VIEWS_DIR="$rail"
  npm run art:circuit -- S1
  REDLINE_VIEWS_DIR="$rail/sites" npm run art:circuit -- --sites
  REDLINE_VIEWS_DIR="$rail/boards" npm run art:circuit -- --boards
  REDLINE_VIEWS_DIR="$rail/front" REDLINE_WHEEL_RUN="$wheel" npm run art:fleet -- --mounts --front
  REDLINE_VIEWS_DIR="$rail/transitions" node --import tsx dev/art/transitions.ts --baseline
  REDLINE_ALLOCATIONS_DIR="$rail/allocations" npm run test:browser:allocations -- --circuit
  node --import tsx dev/art/rail-surface.ts
  npm run art:skims -- --stress
  git diff --exit-code -- src public
)
(
  cd "$shops-src"
  git show 0e3ac3d8463405b653ae31c189172cadca184744:dev/art/shop-visibility.ts > dev/art/shop-visibility.ts
  REDLINE_VIEWS_DIR="$shops" npm run art:city -- --shops
)
(
  cd "$light-src"
  export REDLINE_VIEWS_DIR="$light"
  npm run art:city -- --shops --lights --boarding
  node --import tsx dev/art/portals.ts
  cp "$legacy"/dev/art/{fleet,ghost-opacity}.ts dev/art/
  REDLINE_VIEWS_DIR="$run/vehicle/previous" npm run art:fleet
)
(
  cd "$stance-src"
  export REDLINE_VIEWS_DIR="$stance"
  npm run art:contacts
  npm run art:city -- --shops --lights --boarding
  npm run art:circuit -- --lights
  npm run art:parked -- "$stance"
)
(
  cd "$sky-src"
  export REDLINE_VIEWS_DIR="$sky"
  npm run art:contacts
  npm run art:city -- --shops --lights --boarding --depth
  npm run art:circuit -- --lights
  npm run art:parked -- "$sky"
)
if [ "$v" = 1.39.0 ]; then
(
  cd "$original"
  export REDLINE_VIEWS_DIR="$before"
  npm run art:contacts
  npm run art:city -- --shops --lights --boarding --depth
  npm run art:circuit -- --lights
  npm run art:parked -- "$before"
)
fi
```

[승차 제동 수정](art-braking.md#replay)으로 합류·파크웨이의 최초 상태가 달라졌다. 과거 배포본의 두 장면은 같은 출발 상태에서 다시 측정한다. 시뮬레이션 구현과 배포 ZIP은 바꾸지 않는다. 고정 시점의 1.31.0과 카메라 선택별 1.30.0도 같은 방식으로 맞춘다.

```bash
observer=dev/browser/streets-observer.ts
for group in "$base" "$shops" "$light" "$bank"
do
  (
    cd "$group-src"
    if [ "$group" = "$base" ]
    then
      sed '/installShopProbe/d' "$proof/$observer" > "$observer"
      REDLINE_VIEWS_DIR="$base" npm run art:city -- merge parkway
    else
      cp "$proof/$observer" "$observer"
      if [ "$group" = "$bank" ]
      then
        REDLINE_CAMERA_REV="$camera" REDLINE_VIEWS_DIR="$bank/fixed" npm run art:city -- --shops merge parkway
      elif [ "$group" = "$light" ]
      then
        REDLINE_VIEWS_DIR="$light" npm run art:city -- --mesh merge parkway
        REDLINE_VIEWS_DIR="$light/reduced" npm run art:city -- --mesh --reduced merge parkway
        git archive "$end16" dev scripts | tar -x
        cp "$proof/$observer" "$observer"
        REDLINE_VIEWS_DIR="$light/axes" npm run test:browser:streets -- --camera --pins
        REDLINE_VIEWS_DIR="$light" node --import tsx dev/art/portals.ts
      else
        REDLINE_VIEWS_DIR="$shops" npm run art:city -- --shops merge parkway
      fi
    fi
    git diff --exit-code -- src public
  )
done
mkdir -p "$bank/joined"
cp -R "$bank/road-control/fixed/." "$bank/joined/"
cp "$bank/fixed"/{merge,parkway}-* "$bank/joined/"
# 예전 ZIP은 당시 관찰기에서만 복원한다. 새 후보는 렌더링 오류 감지를 켠다.
(
cd "$legacy"
for group in "" "--canvas-control"
do
  keys=()
  if [ -n "$group" ]; then keys=(S1 S2 S3 S4 S5 S6); fi
  npm run art:zip-views -- "$base" $group "${keys[@]}"
  npm run art:zip-views -- "$base" $group --repeat "${keys[@]}"
  npm run art:zip-views -- "$base" $group --layers
done
)
```

같은 장면에서 두 번 그린 차이를 측정한다. `--layers`는 기준을 넘은 과거 표본에 한해 원인을 조사한다. 이전에 발견한 편차를 아래 [과거 ZIP](#historical)에 기록했다.

### 서킷 조작 원본

[1.25.0의 세 장치와 다섯 랩](circuit-release.md)에 쓴 원본이 있으면 `controls`를 그때의 `artifacts/circuits`로 지정한다. 없다면 아래 블록으로 생성한다. 같은 시드에서 결과가 일치해야 하는 576개 주행은 방호벽을 건드리지 않는다. 실제 접촉 시 달라진 구간은 [별도 검사](art-rails.md)에서 다룬다.

```bash
controls="$root/controls"
git worktree add --detach "$root/controls-src" 55aaab9c731a4c44b9fc77d4d963834840544f19
(
  cd "$root/controls-src"
  npm ci
  for id in gp south north; do
    for device in analog keyboard mouse; do
      npm run test:circuit -- --track="$id" --device="$device" --all --diagnose --record --repeat \
        --out="$controls/v3-after-$device/$id"
    done
    npm run test:circuit -- --track="$id" --all --diagnose --record --repeat \
      --seed=14729 --laps=5 --out="$controls/v3-five-analog/$id"
  done
)
```

<a id="traffic"></a>

## 후보의 정지 화면·바퀴·접촉

이제 `src`에서 실행한다. `REDLINE_CAMERA_REV`는 차량과 노면을 같은 시점에서 다시 볼 때만 설정한다. `fixed`가 과거 시점, `live`가 지금의 추적 카메라다. `--stills`는 충돌 전후 정지 화면만 남긴다.

```bash
cd "$src"
export REDLINE_CANDIDATE="$run"
export REDLINE_BUILD_DIR="$run/site"
export REDLINE_VIEWS_DIR="$run"
npm run art:contacts
cmp "$run/impacts.json.gz" "$bank/impacts.json.gz"
npm run art:grid
npm run art:transitions -- --verges
npm run art:verges
npm run art:verges -- --stress
npm run art:verges -- --bank --stress
node --import tsx dev/art/verge-detail.ts
REDLINE_VIEWS_DIR="$run/lines" npm run art:tyre-lines
git diff --exit-code -- src/renderer/tyre-lines.json
REDLINE_VIEWS_DIR="$run/lines" npm run art:tyre-lines -- --check
npm run art:waterfront
npm run art:water-contacts
npm run art:water-contacts -- --stress
REDLINE_COMPARE_DIR="$rail" npm run art:rail-surface
REDLINE_COMPARE_DIR="$rail" npm run art:skims -- --stress
cmp "$run/skims.json.gz" "$rail/skims.json.gz"
npm run art:forest
npm run art:pavement
npm run art:fixtures
npm run art:architecture > "$run/facade.log"
npm run test:contacts -- --all-poles
cp artifacts/{all-poles,poles}.json "$run/"
npm run art:paint
npm run art:streets
npm run art:city -- --shops --lights --boarding --depth
node scripts/art-street-depth.mjs "$v" "$run" --preflight
npm run art:parked -- "$run"
mkdir -p "$run/parkedBase" "$run/parkedSky"
cp -R "$stance"/{parked,candidate.json} "$run/parkedBase/"
cp -R "$sky"/{parked,candidate.json} "$run/parkedSky/"
for id in parked0 parked1
do
  input="$stance"
  if [ "$id" = parked1 ]; then input="$run"; fi
  out="$run/$id"
  mkdir "$out"
  cp -R "$input"/{sample.zip,candidate.json,broad-webgpu.trace.json,site} "$out/"
  npm run art:candidate -- "$out" --check-site
  if [ "$id" = parked0 ]; then
    (cd "$legacy" && npm run art:parked -- "$out")
  else
    npm run art:parked -- "$out"
  fi
done
npm run art:circuit -- --lights
npm run art:compare -- "$before" "$run"
npm run art:gate -- "$before" "$run" --preflight
if [ "$v" = 1.39.0 ]; then
  for key in streets-before street-control; do
    target="$run"
    if [ "$key" = streets-before ]; then target="$before"; fi
    mkdir -p "$run/$key"
    cp -R "$target"/{site,candidate.json,sample.zip,broad-webgpu.trace.json,old-city-*.trace.json,old-city-*.f64.gz} "$run/$key/"
  done
  mkdir -p "$run/parkedPrior"
  cp -R "$before"/{parked,candidate.json} "$run/parkedPrior/"
  npm run art:parked -- "$run/streets-before"
  for target in "$run/streets-before" "$run"; do
    npm run art:parked -- "$target" --isolate
    node --import tsx dev/art/skyline.ts "$target" --isolate
    node --import tsx dev/art/rooms.ts "$target" --isolate
  done
  # 일반 화면 위에 17개 층을 제외한 두 쌍의 전 차종 촬영과 별도의 6쌍을 더한다.
  (
    cd "$proof"
    for test_name in tyre-check awning-check; do
      count=2
      if [ "$test_name" = awning-check ]; then count=6; fi
      for pass in $(seq 1 "$count"); do
        for version in 1.38.0 1.39.0; do
          subject="$run"
          if [ "$version" = 1.38.0 ]; then subject="$run/streets-before"; fi
          sample="$run/$test_name/$pass/$version"
          mkdir -p "$sample"
          cp -R "$subject"/{candidate.json,site,sample.zip,broad-webgpu.trace.json} "$sample/"
          if [ "$test_name" = tyre-check ]; then
            npm run art:parked -- "$sample" --isolate
          else
            REDLINE_PARKED_SIGNS=1 npm run art:parked -- "$sample" --isolate awd_hatch
          fi
        done
      done
    done
  )
  node --import tsx dev/art/rooms.ts "$run/street-control"
fi
node --import tsx dev/art/skyline.ts "$run"
node scripts/art-skyline.mjs "$v" "$run" --preflight
node --import tsx dev/art/rooms.ts "$run"
mkdir -p "$run/recheck"
cp -R "$run"/{site,candidate.json,sample.zip,broad-webgpu.trace.json,old-city-*.trace.json,old-city-*.f64.gz} "$run/recheck/"
npm run art:candidate -- "$run/recheck" --check-site
node --import tsx dev/art/rooms.ts "$run/recheck"
(cd "$proof" && node scripts/art-rooms.mjs "$v" "$run" --preflight)
node --import tsx dev/art/ramp.ts "$base"
node --import tsx dev/art/ramp.ts "$sky" "$base"
node --import tsx dev/art/ramp.ts "$run" "$base"
node --import tsx dev/art/ramp-search.ts "$run"
for target in "$sky" "$run"; do
  node --import tsx dev/art/ramp.ts "$target" --lamps
done
node scripts/art-ramp.mjs "$v" "$base" "$sky" "$run" --preflight
node scripts/art-traffic-lamps.mjs "$v" "$sky" "$run" --preflight
npm run art:circuit -- --drs --lights --mesh
npm run art:city -- --drs --lights --mesh
REDLINE_VIEWS_DIR="$run/regions" npm run art:circuit -- --drs --lights --mesh
for phase in old-arrows old-arrows/regions; do
  REDLINE_GUIDE_REV="$guide" REDLINE_VIEWS_DIR="$run/$phase" npm run art:circuit -- --drs --mesh --lights
done
REDLINE_VIEWS_DIR="$run/grid" npm run art:circuit -- --pavement --hood --hold --lights
submissions=()
if [ "$v" = 1.39.0 ]; then
  submissions=(--submissions)
  (
    cd "$original"
    cp "$proof/dev/art/"{street-submissions,trace}.ts dev/art/
    cp "$proof/dev/browser/streets.ts" dev/browser/
    git diff --exit-code -- src public
    export REDLINE_BUILD_DIR="$before/site" REDLINE_CANDIDATE="$before"
    REDLINE_VIEWS_DIR="$run/control-lineup" npm run art:city -- --lineup --lights --reflections --submissions
  )
fi
REDLINE_VIEWS_DIR="$run/lineup" npm run art:city -- --lineup --lights --reflections "${submissions[@]}"
(
  cd "$sky-src"
  export REDLINE_BUILD_DIR="$sky/site" REDLINE_CANDIDATE="$sky"
  REDLINE_VIEWS_DIR="$run/previous-lineup" npm run art:city -- --lineup --lights --reflections
)
REDLINE_VIEWS_DIR="$run/repeat-lineup" npm run art:city -- --lineup --lights --reflections "${submissions[@]}"
REDLINE_VIEWS_DIR="$run/dial" npm run art:quay -- --clocks
groups=("$run/first-boarding" "$run")
if [ "$v" = 1.39.0 ]; then groups+=("$run/boarding-3" "$run/boarding-4"); fi
for dir in "${groups[@]}"; do
  for pass in 1 2; do
    REDLINE_VIEWS_DIR="$dir/boarding-$pass" npm run art:city -- --shops --lights --boarding old-city
  done
done
if [ "$v" = 1.39.0 ]; then
  capture_pickups() {
    local source="$1" site="$2" target="$3" count="$4"
    (
      cd "$source"
      export REDLINE_BUILD_DIR="$site/site" REDLINE_CANDIDATE="$site"
      for pair in $(seq 1 "$count"); do
        for pass in 1 2; do
          export REDLINE_VIEWS_DIR="$target/$pair/boarding-$pass"
          test ! -d "$REDLINE_VIEWS_DIR"
          npm run art:city -- --shops --lights --boarding old-city
        done
      done
    )
  }
  capture_pickups "$src" "$run" "$run/boarding-series" 192
  capture_pickups "$original" "$before" "$run/boarding-prior" 12
  for role in live prior; do
    if [ "$role" = live ]; then site="$run"; rev="$build"; else site="$before"; rev="$initial"; fi
    work="$root/pickup-$role"
    prepare_release "$work" "$rev"
    (
      cd "$work"
      cmp artifacts/redline-fare-*.zip "$site/sample.zip"
      cp "$proof/dev/art/"{boarding,boarding-layers,light-probe,street-submissions}.ts dev/art/
      git diff --exit-code -- src public
      export REDLINE_BUILD_DIR="$site/site" REDLINE_CANDIDATE="$site"
      REDLINE_BOARDING_LAYERS=1 REDLINE_VIEWS_DIR="$run/district-wide/$role" \
        npm run art:city -- --shops --lights --boarding old-city
      for pass in $(seq 1 24); do
        test ! -d "$run/ink/$role/$pass"
        REDLINE_BOARDING_TEXTURE=1 REDLINE_VIEWS_DIR="$run/ink/$role/$pass" \
          npm run art:city -- --shops --lights --boarding old-city
      done
      for test in pickup-isolation pickup-align; do
        if [ "$test" = pickup-isolation ]; then tick=410; else tick=658; fi
        REDLINE_PICKUP_PIXELS="$tick" REDLINE_BOARDING_TEXTURE=1 REDLINE_VIEWS_DIR="$run/$test/$role" \
          npm run art:city -- --shops --lights --boarding old-city
      done
      export REDLINE_HALL_CONTROLS="$proof/docs/images/art/1.39.0/probes"
      export REDLINE_BOARDING_TEXTURE=1
      for test in map-swap map-canvas map-confirm; do
        if [ "$test" = map-swap ]; then cpu=1; else cpu=0; fi
        REDLINE_HALL_CPU="$cpu" REDLINE_VIEWS_DIR="$run/$test/$role" \
          npm run art:city -- --shops --lights --boarding old-city
      done
      if [ "$role" = live ]; then
        for series in run1 run2; do
          pass=0
          for pair in 21 11 11 21 21 21 11 22; do
            pass=$((pass + 1))
            test ! -d "$run/mapped/$series/$pass"
            REDLINE_HALL_PAIR="$pair" REDLINE_VIEWS_DIR="$run/mapped/$series/$pass" \
              npm run art:city -- --shops --lights --boarding old-city
          done
        done
      fi
    )
  done
fi
for variant in stripes halls mirrors; do
  REDLINE_VIEWS_DIR="$run/$variant" npm run art:quay -- "--$variant"
done
REDLINE_VIEWS_DIR="$run/quay" npm run art:quay
REDLINE_VIEWS_DIR="$run/poles" npm run test:browser:poles -- --stills

car="$run/vehicle"
REDLINE_VIEWS_DIR="$car" npm run art:wheels
REDLINE_VIEWS_DIR="$car" node --import tsx dev/art/wheel-laps.ts --stress
REDLINE_WHEEL_RUN="$car/wheels.json.gz" REDLINE_VIEWS_DIR="$car/mounts" npm run art:fleet -- --mounts
REDLINE_VIEWS_DIR="$car/live" npm run art:fleet
REDLINE_VIEWS_DIR="$run/live/transitions" REDLINE_COMPARE_DIR="$bank/live/transitions" npm run art:transitions
(
  export REDLINE_CAMERA_REV="$camera"
  export REDLINE_VIEWS_DIR="$run/fixed"
  npm run art:city -- --shops
  npm run art:circuit
  REDLINE_VIEWS_DIR="$car/fixed" npm run art:fleet
  REDLINE_VIEWS_DIR="$run/fixed/front" REDLINE_COMPARE_DIR="$rail/front" \
    REDLINE_WHEEL_RUN="$wheel" npm run art:fleet -- --mounts --front
  REDLINE_VIEWS_DIR="$run/fixed/sites" npm run art:circuit -- --sites
  REDLINE_VIEWS_DIR="$run/fixed/boards" npm run art:circuit -- --boards
  REDLINE_VIEWS_DIR="$run/fixed/transitions" REDLINE_COMPARE_DIR="$rail/transitions" npm run art:transitions
)
node "$proof/scripts/art-shops.mjs" "$shops" "$run/fixed" "$run/shops.json.gz" --waterfront
node "$proof/scripts/art-light.mjs" "$bank/joined" "$run/fixed" "$run/surface-light.json.gz"

npm run art:zip-views -- "$run"
npm run art:zip-views -- "$run" --repeat
(
  cd "$proof"
  node --import tsx dev/art/zip-curbs.ts "$run"
  # Record the original wall-clock setup and retain all its samples.
  for target in "$revoked" "$brake"; do
    (cd "$legacy" && node --import tsx dev/art/zip-curbs.ts "$target" --board)
  done
  (cd "$original" && node --import tsx dev/art/zip-curbs.ts "$run" --board)
  for target in "$revoked" "$brake" "$run"; do
    mv "$target/curb-rides" "$target/curb-initial"
  done
  # Repeat from the first HUD update. Keep the historical console observer.
  git diff -U2 bffd063f33499f99e7bef6d44fd77ca4f38b5baf 298b6f05abce9515a2ca8025327fde7881c6d733 -- \
    dev/art/curb-ride.ts dev/art/zip-curbs.ts | git -C "$legacy" apply -
  for target in "$revoked" "$brake"; do
    (cd "$legacy" && node --import tsx dev/art/zip-curbs.ts "$target" --board)
  done
  node --import tsx dev/art/zip-curbs.ts "$run" --board
  if [ "$v" = 1.39.0 ]; then
    for target in "$before" "$run"; do
      node --import tsx dev/art/zip-curbs.ts "$target" --board --trim="$run/curb-trim" anc_hw_30th_north
    done
    for target in "$run" "$before"; do
      node --import tsx dev/art/zip-curbs.ts "$target" --board --bounds --trim="$run/curb-bounds" anc_hw_30th_north
    done
  fi
)
REDLINE_VIEWS_DIR="$run/previous" node --import tsx dev/circuit/versions.ts --art "$base" "$light" "$run"
unset REDLINE_VIEWS_DIR
```

[창 대조 화면 28장의 원본 RGB](metrics/1.38.0-room-controls.rgb.gz)는 1.37.0에서 외벽과 반사의 방 번호를 모두 올리거나 내린 결과다. [검사기](../scripts/art-room-reference.mjs)가 각 PNG의 SHA-256을 당시 대조군과 확인하고 1280×720의 RGB 77,414,400바이트를 보관했다. 주행 ZIP에는 포함하지 않는다. 압축 해제와 차분 복원 후 SHA-256은 `914812a41fbd0fef53767fb938cfd5e1a2420b62fc30d6cef5e3a48670918bec`다. 일곱 시점마다 WebGPU 올림·내림, WebGL2 올림·내림 순이다. [1.37.0의 원래 촬영](art-skyline.md#replay)에서 바이트가 일치하는 PNG를 갖고 있다면 아래 명령으로 압축 자료를 다시 만들 수 있다. 재검사만 할 경우 저장소의 원본을 읽는다.

```bash
if [ -d "$sky/rooms" ]; then
(
  cd "$proof"
  node --input-type=module - "$sky" <<'JS'
import {roomReference} from './scripts/art-room-reference.mjs'
import {packed} from './scripts/art-water-strikes.mjs'
roomReference(packed('docs/metrics/1.37.0-rooms.json.gz').prev, process.argv[2])
JS
)
fi
```

1.37.0을 새 Chrome에서 다시 열어 보니 WebGPU 304틱의 첫 화면에서 같은 틱 재그리기까지 세 픽셀이 최대 4단계 달라졌다. 좌상단 원점의 (707, 280), (726, 305), (732, 313)이다. 이 실행은 반복 허용폭을 넘었다. 이전 ZIP을 다시 그린 결과로 기준색을 교체하지 않았다.

[두 실행의 전체 계측](metrics/1.38.0-rooms.json.gz)을 검증할 때 렌더러별로 7개 시점에서 두 실행 중 적어도 한 쌍의 올림·내림 PNG가 기존 해시와 완전히 일치해야 한다. 나머지 시도도 장당 최대 128픽셀·채널 1단계를 적용한다. 원본의 올림·내림 사이에 한 단계라도 색이 다른 위치는 허용 대상에서 제외한다. 64단계 이상 차이의 위치, 최대치, 모든 색 차이의 수와 원래 상태를 복원했을 때의 PNG를 검사한다. 검사기에 채널 2단계 변화, 129픽셀 변화, 압축을 풀었을 때 한 바이트가 바뀌는 대조군을 각각 넣어 모두 거부하는지 확인했다. 한 장을 두 번 복사하면 독립 실행을 확인할 수 없으므로 촬영 명령은 각각 새 Chrome을 띄운다.

후보를 처음 검사할 때 WebGPU 124틱의 내림에서만 3픽셀, WebGL2 124·304틱의 올림과 내림에서 각각 1픽셀이 원본과 한 단계 달랐다. WebGPU 124틱의 올림과 내림 전체 차이는 9,370픽셀에서 9,373픽셀로 바뀌어 첫 검사가 중단됐다. 좌표와 두 색을 모두 남겨 창에 반응하지 않는 배경 3픽셀임을 확인했다. 독립 실행의 올림·내림 28장은 기존 PNG와 모두 일치했다. 두 실행에서 각각 원래 상태를 복원한 14장은 해당 실행의 올림과 일치했다.

[타이어 비교](../scripts/art-release-tyres.mjs)는 1.36.1에 보관한 8차종과 같은 버전 재실행, 1.37.0, 후보의 독립 촬영 두 번을 대조한다. 좌우 카메라에 접지 그림자의 모서리를 투영해 각 사각형을 가두는 상자를 한 픽셀 더 넓힌다. 안쪽은 그림자를 켜고 끈 원본의 픽셀 위치와 두 RGB 값까지 같아야 한다. 같은 빌드의 반복 오차는 화면 전체에서 128픽셀, 채널당 1단계 이내다. 1.36.1에서 1.37.0으로 바뀐 원경은 두 시점의 차이를 좌표와 두 색으로 따로 남긴다. 이 차이는 접지 영역과 화면 아래 절반에 들어갈 수 없다. 1.38.0의 측면 사진은 1.37.0과 비교할 때도 같은 반복 허용폭을 적용했다.

1.39.0에서는 원래의 1.37.0과 1.38.0 사이 차이를 당시의 측정값과 다시 대조한다. `parkedPrior`는 1.38.0 검증 당시의 측면 이미지 해시와 같아야 한다. `streets-before`의 새 촬영은 그 해시를 덮어쓰지 않는다. [거리 소품 비교](../scripts/art-tyre-streets.mjs)는 1.38.0과 1.39.0 양쪽에서 차량과 그림자를 유지하고 거리 요소 17개만 가린다. 가리기 전에는 달라진 모든 위치와 앞뒤 색을 보관하고 접지 영역과 아래쪽 절반에 변화가 없어야 한다. 가린 뒤에는 화면 전체에 기존 반복 기준을 다시 적용한다. 그림자를 켜고 끈 접지 픽셀은 두 비교에서 각각 원본과 정확히 일치해야 한다.

첫 화면의 관찰 순서는 HUD를 포함한 실제 타이틀과 주행 화면을 먼저 저장하고, 정지한 차의 같은 틱에서만 측면 카메라를 준비하는 것이다. 준비 단계가 없던 시험에서 WebGPU의 RR Targa 타이틀 측면 배경 23픽셀이 최대 3단계 달랐다. 이 측정은 기각했다. 같은 곳을 다시 그려 측면 카메라를 준비한 다음 그림자 전후를 잰다. 원래 게임 화면이나 주행 시계에는 이 단계를 추가하지 않는다.

[등화 검사](../dev/art/ramp-lamps.ts)는 246틱에 고정한 도로 배경에서 그리기 전용 교통 버퍼를 복제해 한 대씩 배치한다. 실제 플레이 도중의 상대 차량은 [별도 재생](../dev/art/ramp.ts)에서 측정한다. 이전 버전의 승차와 원경을 재현할 때는 기존 관찰기를 지정했다. 이전 WebGL2에서 다리가 사라졌던 오류는 위의 `skyline` 검사와 [기존 보고서](art-skyline.md)에서 따로 다룬다.

### 해상도와 조명

일반 촬영과 같은 카메라에서 메시 가림, 고정 시야·동작 줄이기, 보닛 카메라를 각각 확인한다. `check/drs-1`은 이미 만든 기본 배율 결과를 가리킨다. 같은 시뮬레이션을 잠근 재촬영과 새로 주행한 결과를 섞지 않는다.

```bash
mesh="$run/mesh"
mkdir -p "$mesh/check"
ln -s ../../drs-1 "$mesh/check/drs-1"
REDLINE_VIEWS_DIR="$mesh" npm run art:city -- --mesh
REDLINE_VIEWS_DIR="$mesh" npm run art:circuit -- --mesh
REDLINE_VIEWS_DIR="$mesh/check" npm run test:browser:streets -- --drs --hidpi
REDLINE_VIEWS_DIR="$mesh/hood" npm run art:circuit -- --mesh --hood
REDLINE_VIEWS_DIR="$mesh/reduced" npm run art:city -- --mesh --reduced
REDLINE_VIEWS_DIR="$mesh/reduced" npm run art:circuit -- --mesh --reduced
REDLINE_VIEWS_DIR="$mesh/reduced-hood" npm run art:circuit -- --mesh --hood --reduced
for set in still repeated; do
  REDLINE_VIEWS_DIR="$mesh/$set" npm run art:circuit -- --drs --mesh --lights --hold S2
done
REDLINE_VIEWS_DIR="$mesh/aim" node --import tsx dev/art/approach.ts
REDLINE_VIEWS_DIR="$mesh/depth" node --import tsx dev/art/approach.ts --linear
REDLINE_VIEWS_DIR="$mesh" REDLINE_COMPARE_DIR="$light" node --import tsx dev/art/portals.ts
REDLINE_VIEWS_DIR="$mesh/axes" npm run test:browser:streets -- --camera --pins
REDLINE_VISIBILITY_DIR="$mesh/visibility" npm run test:browser:visibility
REDLINE_IDLE_DIR="$mesh/idle" npm run test:browser:idle
REDLINE_SETTINGS_DIR="$mesh/settings" npm run test:browser:settings
npm run test:browser:audio
cp artifacts/browser/audio.json "$mesh/"
(cd "$proof" && node scripts/art-resolution.mjs "$v" "$mesh" --views)
```

## 주행과 저장

### 물리·교통·시험장

1.26.0의 시험장 72개는 [제동 수정](art-braking.md#replay)과 같은 비교군이다. 마지막 입력을 새 정차가 끝날 때까지 유지한 기록과 새로 달린 기록을 대조한다. 이전 정차의 짧은 입력을 그대로 끊으면 결과가 달라지는 두 경로는 별도 검사에 남긴다.

`--repeat`는 같은 시드의 새 주행과 기록 재생을 모두 검사한다. 세 코스에서 장치별 기본 주행을 하고 시드 14729는 아날로그로 다섯 바퀴를 이어 간다. 각 폴더의 `.f64`와 바로 옆의 JSON을 한 쌍으로 보관한다.

```bash
npm run test:curb-braking
npm run test:grip
npm run test:circuit:practice -- --all
cp artifacts/circuits/practice.json "$run/"
npm run test:circuit:diagnostics -- --record --repeat --out="$run/exercises"
npm run test:circuit:diagnostics -- --holdout --record --repeat --out="$run/holdout"
for group in laps laps-keyboard laps-mouse laps-five; do
  case "$group" in
    laps) opts=(--device=analog) ;;
    laps-five) opts=(--device=analog --seed=14729 --laps=5) ;;
    *) opts=(--device="${group#laps-}") ;;
  esac
  for id in gp south north; do
    npm run test:circuit -- --track="$id" --all --diagnose --record --repeat \
      "${opts[@]}" --out="$run/$group/$id"
  done
done
for k in journeys license conflicts continuity anchors queues matrix handling skills road; do
  npm run "test:$k" > "$run/$k.log"
done
mkdir -p "$run"/{anchors,cold,rides,license,browser/circuit-controls,production,endurance}
cp artifacts/{journeys,garage-comparison,progression,before-rr,license,parked,released-queue}.json "$run/"
cp artifacts/{continuity-rush,continuity-night,anchors-summary}.json "$run/"
cp artifacts/conflicts/summary.json "$run/conflicts.json"
cp artifacts/anchors/*.json "$run/anchors/"
npm run test:anchors -- --all
npm run test:anchors -- --mixed
npm run test:long-journeys
for k in pairs mixed-pairs long-journeys; do
  cp -R "artifacts/$k" "artifacts/$k-summary.json" "$run/"
done
career="$run/career"
npm run test:courses -- --out="$career/records/courses"
npm run test:courses -- --compare="$career/records/courses" --out="$career/compared"
```

### 저속·직선·재가속의 추가 검사

[후보의 시험장 원본](metrics/1.38.0-driving-center.json.gz)은 각 명령의 결과를 경로별로 묶었다. 새로 생성한 파일에서 빌드, 시드, 입력 조건과 결과를 한 행씩 대조한다. 첫 실행에서 `--balance`와 `--repeat`를 함께 지정했고, 검사기가 주행 전에 이 조합을 거부했다. 일정한 원호와 두 번의 가속 해제는 각각 독립된 주행이다.

```bash
npm run test:steering -- --all
npm run test:low-speed -- --stress
npm run test:straight -- --stress
npm run test:reaccel -- --stress
npm run test:reaccel -- --stress --balance
npm run test:reaccel -- --stress --repeat
node --input-type=module - "$proof/docs/metrics/$v-driving-center.json.gz" <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const saved = JSON.parse(gunzipSync(readFileSync(process.argv[2])))
assert.equal(Object.keys(saved).length, 5)
for (const [name, original] of Object.entries(saved)) {
  const fresh = JSON.parse(readFileSync('artifacts/' + name + '.json'))
  assert.deepEqual(fresh, original)
  console.log(name, fresh.rows.length)
}
JS
```

헤드리스 코어와 개발용 브리지, 운전 보조·차종·밀도, 외부 출처 iframe에서의 마우스 잠금 허용·거부와 키보드 전환도 확인했다. `test:journeys`가 쓴 저장을 같은 디렉터리에서 읽는다.

```bash
for check in headless:smoke test:mcp playtest soak test:assists test:variety test:density test:cornering; do
  npm run "$check"
done
npm run test:journeys
npm run test:browser -- chrome fallback
```

<a id="lap-reference"></a>

### 이전 랩과 고스트 복원

1.25.0의 [장치별 자료](metrics/1.25.0-circuit-controllers.json.gz)와 [30분 주행](metrics/1.25.0-endurance.json.gz)에는 코스·차종·입력·시간·섹터와 고스트 크기가 남아 있다. [복원기](../scripts/art-lap-reference.mjs)는 해당 측정의 커밋에서 당시 운전자를 실행한다. 다섯 커밋에서 같은 Rapier 버전을 사용했다. 열 조건의 Float64 입력 전체와 랩·진행 시간·저장 키를 기존 자료에 대조한 뒤 [당시 코드로 계산한 전체 궤적과 인코딩된 고스트](metrics/1.38.0-lap-reference.json.gz)를 별도로 보관한다. 이 파일은 **당시 브라우저에서 추출한 값이 아니다**.

후보에서는 [실제 키와 가상 패드](../dev/circuit/production.ts)로 주행한 다음 localStorage의 최고 랩 객체와 IndexedDB의 고스트 전체를 120Hz 기준 운전자와 대조했다. [세션 검사](../scripts/art-release-runs.mjs)에서 이들의 SHA-256을 복원한 자료와 대조한다. 저장 키의 물리 버전은 2와 3으로 구분한다. 패드 3건은 [1.28.0 브라우저 기록](metrics/1.28.0-circuit-checks.json.gz)에도 해시가 있다. 갱신 속도 4종에서는 [1.25.0의 당시 해시](metrics/1.25.0-circuit-refresh.json.gz)를 그대로 쓴다.

```bash
(
  cd "$proof"
  ref="$run/lap-history"
  mkdir -p "$ref"
  for sha in \
    e15ea5a5455f34b4b7d706c35c138c44c1cb4ba9 \
    55aaab9c731a4c44b9fc77d4d963834840544f19 \
    6ed2d0cdf3255db6190f730811d44d9bf10e0035 \
    f48fe6212653eb75170c8588369eef095c52ad05 \
    85a9db2f21732c2a7e1eb42eaeb4d933faaa6247
  do
    mkdir -p "$ref/$sha"
    git archive "$sha" dev src public/circuits package.json tsconfig.json | tar -x -C "$ref/$sha"
  done
  node --import tsx scripts/art-lap-reference.mjs "$ref"
  node scripts/art-lap-reference.mjs
)
```

### 실제 브라우저

신규 면허와 저장 이전, 기둥·교통·표지·배차 및 조작을 나눠 실행한다. 공용 파일 이름을 쓰는 검사 직후에 결과를 옮긴다. 면허 시험은 마우스로 두 번 재생해 녹화된 입력과 배포본에서 확인한 영수증을 대조한다.

```bash
npm run test:browser:cold
cp artifacts/browser/cold/local-*.json "$run/cold/"
REDLINE_CREDITS_DIR="$run/credits" npm run test:browser:credits
REDLINE_VIEWS_DIR="$run/traffic" npm run test:browser:continuity -- --routes
cp artifacts/browser/{route-continuity,blocked-examples}.json "$run/traffic/"
REDLINE_VIEWS_DIR="$run/conflicts" npm run test:browser:conflicts -- --stills
npm run test:browser:license -- --full > "$run/issue.log"
cp artifacts/browser/license/*.png "$run/license/"
REDLINE_BACKUPS_DIR="$run/backups" npm run test:browser:backups
npm run test:browser:rides -- --ko > "$run/rides-gpu.log"
npm run test:browser:rides -- --ko --webgl2 > "$run/rides-gl.log"
cp artifacts/browser/{philly,mini_city}-*draws.json "$run/rides/"
REDLINE_ALLOCATIONS_DIR="$run/city-allocations" npm run test:browser:allocations
for k in languages first distribution turns center steering pedal road license-mouse; do
  npm run "test:browser:$k"
done
npm run test:browser:license -- --quota
mkdir -p "$career/records/browser"/{center,license-mouse}
for f in center/pedal.json license-mouse/input.json; do
  cp "artifacts/browser/$f" "$career/records/browser/$f"
done
REDLINE_LICENSE_MOUSE_DIR="$career/mouse" npm run test:browser:license-mouse
for id in gp south north; do
  npm run test:browser:circuit -- --track="$id" --storage
  mkdir -p "$run/browser/$id"
  cp "artifacts/browser/circuits/$id"/{gpu,gl}.json "$run/browser/$id/"
done
npm run test:browser:circuit-controls -- --repeat
cp artifacts/browser/circuit-controls/{gpu,gl}-revisit.json "$run/browser/circuit-controls/"
REDLINE_ALLOCATIONS_DIR="$run/allocations" npm run test:browser:allocations -- --circuit
for id in gp south north; do
  for input in pad keyboard mouse; do
    out="$run/production/$id"
    if [ "$input" != pad ]; then out="$out-$input"; fi
    npm run test:browser:circuit-production -- --track="$id" --device="$input" --out="$out"
  done
  npm run test:browser:circuit-production -- --track="$id" --refresh --out="$run/production/$id-refresh"
done
```

### 실시간 주행과 예산

단축 플래그를 쓰지 않는다. 장거리 주행과 성능 측정을 분리한다. 화면 성능은 도심 210초와 그중 첫 180초, 북쪽 서킷 조건별 180초에 걸쳐 측정하므로 120Hz 입력 재생이나 백그라운드의 가상 시간을 프레임 간격으로 환산하지 않는다. 성능 측정 동안에는 다른 주행과 빌드를 멈춘다.

```bash
for id in chrome chrome-webgl2; do
  flags=()
  if [ "$id" = chrome-webgl2 ]; then flags=(--webgl2); fi
  npm run test:browser:endurance -- chrome "${flags[@]}"
  cp "artifacts/browser/endurance/$id.json" "$run/endurance/"
  cp artifacts/browser/endurance/inputs.json "$run/endurance/$id-inputs.json"
done
npm run test:browser:circuit-production -- --track=north --minutes=30 --out="$run/production/north-30min"
REDLINE_VIEWS_DIR="$mesh/pressure" npm run test:browser:budget -- --drs
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
```

## 판정 묶기

다시 `proof`로 돌아온다. 생성한 사진과 JSON을 과거 근거에 덮어쓰기 전에 별도 작업 폴더인지 확인한다. 아래 명령은 선택한 버전의 `docs/images/art/$v`와 `docs/metrics/$v-*.json.gz`를 쓴다.

```bash
cd "$proof"
unset REDLINE_BUILD_DIR REDLINE_CANDIDATE
npm run art:candidate -- "$run" --source "$src"
for which in "$base" "$light" "$run" "$revoked" "$brake" "$stance" "$sky"; do
  npm run art:candidate -- "$which" --check-site
done
node scripts/art-release-views.mjs "$v" "$base" "$run"
node scripts/art-city-checks.mjs "$v" "$run" "$street/city-allocations"
node scripts/art-laps.mjs "$v" "$run"
node scripts/art-waterfront-checks.mjs "$v" "$run"
node scripts/art-street-checks.mjs "$v" "$run" "$bank"
node scripts/art-circuit-checks.mjs "$v" "$run" "$rail"
node scripts/art-release-handling.mjs "$v" "$run" "$controls"
node scripts/art-release-fleet.mjs "$v" "$run"
node scripts/art-release-camera.mjs "$v" "$run" "$light"
node scripts/art-resolution.mjs "$v" "$mesh"
node scripts/art-release-runs.mjs "$v" "$run"
mkdir -p "$run/traffic-prior"
git archive c122b67c519c6b2f7e45a81f1763e6079c67c9da src package.json tsconfig.json | tar -x -C "$run/traffic-prior"
node --import tsx scripts/art-traffic-cost.mjs "$run/traffic-prior" "$src"
node scripts/art-release-surfaces.mjs "$v" "$run"
node scripts/art-curb-rides.mjs --version="$v" "$revoked" "$brake" "$run"
npm run art:gate -- "$before" "$run" --collect
npm run art:package -- "$before" "$run"
node scripts/art-skyline.mjs "$v" "$run"
node scripts/art-rooms.mjs "$v" "$run"
node scripts/art-ramp.mjs "$v" "$base" "$sky" "$run"
node scripts/art-traffic-lamps.mjs "$v" "$sky" "$run"
node scripts/art-street-depth.mjs "$v" "$run"
node scripts/art-landscape.mjs "$rail" "$run" "$bank"
```

마지막으로 맨 위의 읽기 전용 검사를 반복한다. `candidate.json`의 빌드와 체크섬, 본문에서 지정한 커밋과 보관 기록의 서로 다른 필드가 맞는지 확인한다. 실패했을 때는 새 디렉터리를 만들고 처음 실패한 쪽의 입력, 화면, 환경과 로그를 보존한다. 수정한 후보가 생기면 영향을 받는 장면과 통합 검사를 다시 실행한다.

## 무엇이 실제 배포 파일에서 실행되는가

[후보 보관 도구](../scripts/art-candidate.py)가 버전, 커밋, 체크섬 파일, ZIP과 같은 체크아웃의 빌드, 압축을 푼 사이트를 검사한다. 파일 목록·순서와 파일별 바이트를 대조한다. 같은 결과 폴더에 다른 파일이나 버전의 자료가 섞이면 중단한다. `site`는 ZIP에서 처음 한 번만 꺼내고 주행 뒤 다시 검사한다.

| 검사 | 실행 방식 | 판정할 수 있는 범위 |
| --- | --- | --- |
| HUD가 있는 10장면 | 두 ZIP의 `site`를 각각 로컬 HTTP로 제공하고 Chrome에서 입력 테이프를 재생 | 실제 번들에서 그린 픽셀, 궤적, 카메라, 교통, 호출과 고스트 |
| [승차 44곳](../dev/art/zip-curbs.ts) | 승차 지점 18m 앞의 같은 방향에서 시작하고 조작 없이 46틱 뒤 화면을 저장 | 두 시간대의 표식, 보도 위 승객과 그림자 분리, 해당 시점의 드로우 콜 |
| [승차 중 움직임](../dev/art/curb-ride.ts) | 1.32.1·1.33.0·후보의 세 ZIP에서 주간·심야와 두 렌더러별 44곳을 접근 | 동일한 정차 시작 위치와 속력, 감속과 회전, 표시 속력·승차 완료 |
| 차량·입력별 유효 랩, 북쪽과 도심 장거리 | 후보의 같은 `site`에서 키·패드·마우스 이벤트 재생 | 랩과 섹터, 고스트 바이트, 운송·정산, 오류·재접속 |
| 이전 저장 | 하나의 출처와 탭에서 요청에 연결한 폴더를 1.26.0, 1.30.0, 후보 순으로 변경 | 물리 버전에 따른 기록 분리, 같은 버전의 기록 재사용, 영업 저장 유지와 백업 |
| 접촉·전체 도로·장시간 AI 주행 | 후보와 같은 커밋의 헤드리스 120Hz 실행 | 충돌면, 바퀴, 교착과 경로, 전체 입력 및 물리 재현 |
| 이전 카메라, 개별 부품·표식 마스크, 차체 반사, 고정 화면과 메시 전환, 프레임 간격과 할당 | 같은 커밋의 개발용 관찰기를 단 별도 실행 | 전후 차이의 원인, 실제 갱신 간격과 예산 |

[응답 대조](../dev/art/served.ts)는 같은 파일을 다시 받더라도 처음부터 확인한다. HTTP 304는 이미 검증한 원본이 있어야 하며 캐시 재검사 없이 다시 받아 해시를 잰다. 음원 일부만 불러오는 206은 수신 범위와 총 길이를 기록하고 같은 URL에서 전체 파일을 다시 요청해 비교한다. 부분 요청 자체의 모든 바이트를 저장했다는 뜻은 아니다.

### 재생 방법

개발용 [브라우저 도구](../dev/art/zip-view.ts)가 배포 JavaScript에서 도시 세션·렌더러 또는 서킷 세션을 찾는다. Chrome DevTools의 조건부 중단점은 대상이 하나일 때만 메모리 안에서 참조를 얻고 재생 전에 해제한다. 배포 파일 쓰기와 개발용 브리지 추가는 없다. 이 실험에서 설치하는 [입력·시계 제어](../dev/art/zip-driver.ts)는 사용자 조작 속도를 재는 데 쓰지 않는다.

- 도심은 첫 호출 직전에 시각·승하차 앵커·최초 접근 위치를 원래 시나리오로 맞춘다. 그 뒤 기록된 120Hz 조작으로 진행한다. 서킷은 선택 화면에서 트랙과 차량을 지정하고 주행을 시작한다. 마지막 46프레임 중 앞 45프레임에서 추적 카메라를 안정시킨다.
- 틱당 64비트 실수 9개로 구성한 입력의 길이와 SHA-256을 대조한다. 각 틱의 차체 상태와 네 바퀴의 접지·수직 하중·슬립률·슬립각·서스펜션 길이를 32개 값으로 기록해 궤적을 비교한다. 도심에서는 교통 버퍼와 호출 단계도 대조한다.
- [두 번의 재생](../scripts/art-zip-replay.mjs)은 새 페이지에서 따로 실행한다. 후보는 각 재생과 기준 촬영, 두 재생 사이의 차이가 각각 128픽셀 이내이고 어느 채널도 1단계를 초과하지 않아야 한다. 서킷의 투명도와 수목 원본은 HUD가 포함된 PNG를 남긴 뒤 추가 패스로 확인한다.
- [세 화면 대조](../scripts/art-release-views.mjs)는 먼저 이전과 같은 카메라에서 노면·차체·배경의 변화를 비교하고 후보의 실제 카메라에서 안내 가림과 도로 대비를 다시 잰다. 1.26.0의 코스 물리는 2, 1.27.1부터 3이다. 방호벽과 도심 강변이 달라진 부분은 [방호벽 수정](art-rails.md)과 [강변 수정](art-waterfront.md)의 별도 기준으로 대조한다.

<a id="boarding"></a>

### 1.38.0 심야 승차를 네 번씩 대조한 결과

올드 시티의 410·542·610·658·846틱에서 계기판은 35·21·19·18·0km/h였다. 658틱에 정차 동작에 들어갔고, 846틱에는 승객이 사라지고 목적지 안내로 바뀌었다. 승객을 숨겼을 때 달라진 픽셀 수는 WebGPU에서 519·1,261·1,961·2,710·0개, WebGL2에서 516·1,261·1,953·2,712·0개였다.

WebGPU는 네 번 모두 PNG가 같았다. WebGL2는 첫 번째와 네 번째, 두 번째와 세 번째의 다섯 장 전체가 각각 일치했다. 두 묶음 간 차이는 순서대로 1·4·1·2·5픽셀이다. 모두 위에서 238~274행에서 RGB 채널당 최대 한 단계였다. 주행 상태와 승객 마스크 면적은 변하지 않았다. [검사기](../scripts/art-street-views.mjs)는 각 묶음 전체가 별도 재생에서 다시 나왔는지 검사한다. 한 장씩 섞거나 한쪽만 두 번 재현하면 실패한다. [기록](metrics/1.38.0-streets.json.gz)의 `firstBoarding`에 먼저 얻은 두 묶음의 해시와 세 번째 촬영 대비 좌표·RGB를 남겼다.

### 1.39.0 승차 화면을 대조하는 방법

두 렌더러의 다섯 시점을 한 번의 촬영으로 센다. 한 프레임씩 골라서 만든 묶음은 인정하지 않는다. [처음 여덟 번과 추가 촬영](metrics/1.39.0-streets.json.gz)의 계기판·위치·입력·승객 마스크와 PNG 전체를 대조한다. 시간은 첫 PNG에 대한 상대 시각(ms)이다. 파일을 옮길 때는 수정 시각도 보존한다.

1. 브라우저가 직접 배경을 그리는 검사에는 처음 8회 뒤의 48·144·48·48·48·48회, 총 384회를 전부 쓴다. [검사기](../scripts/art-boarding-repeats.mjs)는 기존 1.38.0에서처럼 연속 두 번씩 짝지어 비교한다. 양쪽 API가 함께 원래 순서이거나 둘 다 역순이어야 한다. 처음 네 쌍이 순서대로 다시 나오고 실제 시간이 겹치지 않아야 한다. 두 실행 대기열에 걸친 짝을 만들지 않는다. 더 긴 네 번씩의 자연 발생 여부는 별도로 남긴다.
2. [건물 텍스처 검사](../scripts/art-boarding-atlas.mjs)는 두 버전에서 각각 24회씩 승차 직후 독립기념관 텍스처를 읽는다. 두 배경이 모두 각 API의 일반 촬영과 같아야 한다. 일반 촬영에서 두 API의 네 조합도 각각 두 번 이상 다섯 장 전체가 일치해야 한다. [두 원본을 교체하는 검사](../scripts/art-boarding-swaps.mjs)는 한 틱에 A·B·A·B와 원래 텍스처를 같은 메시로 그린다. `map-swap`은 CPU 읽기에 최적화된 캔버스를 일부러 쓰는 대조군이다. 이 경로는 기각했으며 채택한 화면의 기준으로 쓰지 않는다.
3. [순서 검사](../scripts/art-boarding-maps.mjs)에는 실제로 관측한 [A](images/art/1.39.0/probes/hall-6feea3db7415.png)와 [B](images/art/1.39.0/probes/hall-ddd92a38bf6b.png)를 쓴다. `REDLINE_HALL_PAIR`의 첫째 자리는 WebGPU, 둘째는 WebGL2이고 1은 A, 2는 B다. 처음 여덟 번의 순서를 고정하고 매번 새 브라우저에서 다섯 시점을 끝까지 재생한다. 이 절차를 두 번 반복하며 160장의 PNG와 상태가 원본과 정확히 같아야 한다. 생성된 텍스처, 지정한 텍스처, 원래 상태로 돌린 텍스처를 따로 확인한다.
4. 모든 일반 촬영의 픽셀 차이를 가능한 모든 조합에 대해 원래 RGB로 복원한다. 두 이미지 사이의 허용폭은 그대로 128픽셀 이내, 채널당 1단계다. [같은 틱의 최초 화면과 재렌더링](../scripts/art-boarding-repaint.mjs)이 다르면 양쪽 원본을 보존한다. [승객·건물·지면을 뺀 대조](../scripts/art-boarding-detail.mjs)와 [거리 시설물 17개 층 검사](../scripts/art-boarding-isolation.mjs)에서 영향을 확인할 수 없는 지점은 실패한다.

묶음 수와 날짜가 달라지면 브라우저가 두 배경을 생성하는 순서나 희귀한 픽셀 차이의 재현을 보장할 수 없다. 위 순서와 검증기는 이 후보의 기록을 대조하기 위한 것이다. 새 표본의 처음 여덟 번이나 차이가 난 위치가 다르면 원본과 별도로 보존하고 원인을 먼저 확인한다. 이미 측정한 기록은 이 문서 맨 위의 명령으로 브라우저 없이 다시 판정할 수 있다.

<a id="curb-clock"></a>

### 승차 시 계기판 갱신 시점

[첫 검사](../scripts/art-curb-rides.mjs)는 준비 21프레임 뒤에 `performance.now`를 가상 시계로 바꿨다. 화면은 이미 33ms마다 갱신 중이었다. 이 때문에 실제 소요 시간에 따라 첫 갱신 시점이 달라졌다. 1.32.1 / 1.33.0 / 1.38.0의 88쌍 중 각각 45 / 58 / 9쌍에서 WebGPU와 WebGL2의 숫자가 달랐다. 차이는 계기판에만 있었다.

[재검사](../dev/art/curb-ride.ts)는 도심 입장 직전부터 입력 한 프레임당 시계를 1/60초씩 진행한다. 첫 가상 시간까지 RAF와 같게 놓은 중간 실험은 시작이 46틱에서 42틱으로 달라져 기각했다. 현재 브라우저 시각을 시작점으로 두면 첫 프레임에서 원래의 50ms 상한을 거치고 정지 화면과 같은 46틱에 출발한다. 이후 W를 96프레임 누른 다음 놓아 승차를 마친다. 별도 성능·장거리 측정에는 이 시계를 쓰지 않는다.

세 ZIP에서 44곳 × 주간·심야 × WebGPU·WebGL2를 다시 주행했다. 렌더러끼리 다른 쌍은 0이다. 첫 검사 대비 바뀐 숫자는 각각 2,723 / 2,287 / 220개다. 모든 표시는 해당 프레임이나 직전 프레임의 실제 속력을 반올림한 값이다. [원자료](metrics/1.38.0-curb-rides.json.gz)의 `first`에 첫 실행의 응답, 숫자 차이와 전체 해시를 보관한다. 숫자만 되돌렸을 때 최초 전체 해시와 맞아야 한다. 여기에는 다른 차의 이동·정지, 바퀴 회전, 표시 여부와 충돌까지 포함된다.

[1.39.0의 주행 원본](metrics/1.39.0-curb-rides.json.gz)에서는 첫 검사에서 88쌍 중 8쌍이 달랐다. 시계를 맞춘 뒤에는 다른 쌍이 없었고, 첫 검사와 차이가 난 계기판 표시는 200개였다. 위의 이전 관찰기에는 시계를 맞춘 시점의 변경만 적용한다.

30번가 북쪽은 두 번 더 주행한다. `--trim`은 1.38.0의 점포 몰딩을 숨기고 1.39.0에서는 같은 층을 강제로 그린다. `--bounds`에서는 [장식 상자](../src/renderer/shopfronts.ts)의 여덟 꼭짓점도 투영한다. [검증기](../scripts/art-curb-trim.mjs)는 각 프레임에서 클립 좌표의 `w − x` 최댓값이 음수인지, 정상 화면과 대조 화면의 차이가 한 번의 그리기와 상자당 삼각형 열 개인지 확인한다. 1.39.0의 RGBA 해시는 화면마다 원래 상태와 강제 표시, 복원까지 셋이 모두 같아야 한다. [이전 빌드에서 따로 기록한 차이](art-motion.md#30번가-북쪽-승차-지점)를 새 후보의 허용폭에 넣지 않는다.

<a id="historical"></a>

### 이전 ZIP에서 발견한 변동

1.26.0의 원래 촬영은 Chrome 159.0.8154.108이었다. 같은 ZIP을 두 번째 Chrome 빌드에서 다시 재생했다. 20쌍 중 16쌍은 정확히 일치했다. S3 WebGPU는 17픽셀, S6 WebGL2는 2픽셀이 각각 최대 1단계 달랐다. 나머지 두 곳에서 과거 빌드의 반복 편차가 기준을 넘었다.

| 장면 | 달라진 픽셀 | 최대 채널 차 | 1단계를 넘은 픽셀 | 별도의 숨김 검사 |
| --- | ---: | ---: | ---: | --- |
| S3 고속 숲길 WebGL2 | 587 | 10 | 25 | 25곳 모두 256×512 수목을 숨길 때 변함 |
| S5 북쪽 심야 WebGPU | 259 | 44 | 8 | 8곳 모두 같은 크기의 수목을 숨길 때 변함 |

과거 버전의 Canvas 2D 그리기만 소프트웨어로 강제한 대조군에서는 수목의 알파 마스크가 일치했다. 이때 S4 WebGPU의 8픽셀이 최대 5단계 달랐다. 그중 1단계를 넘은 3픽셀은 512×512 잔디를 숨겼을 때 모두 달라졌고 한 곳은 128×128 펜스에도 걸렸다. [개별 묶음 숨김](../dev/art/zip-layers.ts) 전후에 정상 화면을 다시 그렸을 때 해당 점들은 일치했다. 이 실험은 차이가 나타난 영역을 좁힌 것이다. 과거 표본의 차이를 가장 큰 값으로 삼아 후보의 허용폭을 넓히지 않았다.
