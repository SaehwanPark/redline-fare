# 1.30.0 화면 재현

[수치와 결과](art-light.md) · [저장된 원자료만 대조](art-light.md#replay) · [공통 측정 방법](art-vehicles.md#replay)

Chrome, Node, npm, FFmpeg, Python 3를 사용한다. 모든 폴더 변수는 절대 경로다. 각 빌드는 Git 이력이 있는 별도 작업 디렉터리에 두고 `npm ci`와 `npm run package:release`로 시작한다. 물리 3, 기존 저장과 무관한 새 브라우저 컨텍스트, 순정 차량, 기본 설정을 쓴다. 도심·서킷을 같은 Chrome과 GPU로 촬영한다. 실시간 프레임 측정은 한 번에 한 조건만 실행한다.

## 빌드별 폴더

아래 순서로 구분한다. ZIP 해시는 [카메라](metrics/1.30.0-camera.json.gz), [조명](metrics/1.30.0-light.json.gz), [통합](metrics/1.30.0-integrated.json.gz)에 있다. `root`는 자료를 모을 새 폴더, `tools`는 검사를 담은 #122 최종 소스 루트다. Bash 예시다.

```bash
export root="$PWD/artifacts/art/replay16" tools="$PWD"
mkdir -p "$root"
export base="$root/base" light="$root/light" cam="$root/camera" guide="$root/guide"
export trial="$root/outline" run="$root/current" fixed="$root/current/fixed"
export old=b086436e2ea29a263c858c8a7395071c5d54b72e
```

| 폴더 | 구현 | 용도 |
| --- | --- | --- |
| `$base` | `63181af` | 1.29.0 배포본과 같은 파일, 측정 도구 추가 |
| `$light` | `caef69c` | 조명만 변경 |
| `$root/distance`, `$root/height`, `$root/fov`, `$root/yaw` | `866af11`, `1cae9d8`, `5907e26`, `48276b6` | 1.29.0에서 시점만 순서대로 조정 |
| `$cam` | `b07877f` | 보닛·장애물·동작 줄이기 포함 |
| `$guide` | `30187fc` | 코너 출구 화살표 조정 |
| `$trial` | `69ac862` | 도심 안내 경계 조정 후, 할당 개선 전 |
| `$run` | `1f1753f` | 1.30.0 통합 구현 |
| `$fixed` | `1f1753f`와 `REDLINE_CAMERA_REV=$old` | 같은 구현에 이전 카메라를 씌운 개발용 측정 |

`$base`와 카메라를 바꾼 여섯 빌드는 각 소스에서 해당 결과 경로를 `d`에 넣고 아래를 실행한다. `$base`에서 1.29.0 ZIP, 나머지 빌드에서 1.30.0 ZIP을 사용한다. `$base`는 조명과 점포 대조에도 쓰므로 두 명령에 플래그를 추가했다. 해시를 기록할 때 현재 소스의 `artifacts/redline-fare-버전.zip`을 읽는다.

```bash
set -e
mkdir -p "$d"
ver=$(node -p "require('./package.json').version")
cp "artifacts/redline-fare-$ver.zip" "$d/sample.zip"
export REDLINE_VIEWS_DIR="$d"
if [ "$d" = "$base" ]; then
  npm run art:city -- --mesh --lights --shops
  npm run art:circuit -- --mesh --lights
  node --import tsx dev/art/portals.ts
else
  npm run art:city -- --mesh
  npm run art:circuit -- --mesh
fi
npm run art:contacts
if [ "$d" != "$base" ]; then
  npm run art:compare -- "$base" "$d" --camera
  npm run art:gate -- "$base" "$d" --preflight
fi
case "$d" in
  "$base"|"$root/distance"|"$cam") REDLINE_VIEWS_DIR="$d/pace" npm run test:browser:pace -- --stills ;;
esac
case "$d" in
  "$base"|"$cam") REDLINE_VIEWS_DIR="$d/axes" npm run test:browser:streets -- --camera ;;
esac
unset REDLINE_VIEWS_DIR
```

### 조명만 비교

`caef69c`에서 실행한다. `art-light-checks`는 양쪽 ZIP을 모두 확인한다. 먼저 `$base/sample.zip`을 이 소스의 `artifacts/redline-fare-1.29.0.zip` 경로에 둔다.

```bash
export REDLINE_VIEWS_DIR="$light"
npm run art:city -- --lights --boarding
npm run art:circuit -- --lights
npm run art:contacts
npm run art:compare -- "$base" "$light"
npm run art:gate -- "$base" "$light" --preflight
REDLINE_COMPARE_DIR="$base" node --import tsx dev/art/portals.ts
node "$tools/scripts/art-light.mjs" "$base" "$light" "$light/light.json.gz"
node "$tools/scripts/art-light-checks.mjs" 1.30.0 "$base" "$light"
unset REDLINE_VIEWS_DIR
```

### 시점만 비교

`b07877f`에서 보닛과 추적, 8차종의 화면을 얻는다. `REDLINE_CAMERA_REV`는 카메라 계산 모듈 두 개만 해당 커밋에서 읽는다. 한 프레임만 강제로 옮기지 않고 카메라의 이동 이력을 처음부터 재생한다.

```bash
REDLINE_VIEWS_DIR="$cam/wall" npm run test:browser:pace -- --walls
REDLINE_CAMERA_REV="$old" REDLINE_VIEWS_DIR="$cam/old-hood" npm run art:circuit -- --mesh --hood
REDLINE_VIEWS_DIR="$cam/hood" npm run art:circuit -- --mesh --hood
REDLINE_VIEWS_DIR="$cam/reduced" npm run art:city -- --mesh --reduced
REDLINE_VIEWS_DIR="$cam/reduced" npm run art:circuit -- --mesh --reduced
REDLINE_VIEWS_DIR="$cam/reduced-hood" npm run art:circuit -- --mesh --hood --reduced
REDLINE_CAMERA_REV="$old" REDLINE_VIEWS_DIR="$cam/old-fleet" npm run art:fleet
REDLINE_VIEWS_DIR="$cam/fleet" npm run art:fleet
```

`5cfa290`은 같은 ZIP에 제동판·안내와 보닛의 검사 도구를 추가한다. ZIP 일치 확인 후 실행한다.

```bash
cmp artifacts/redline-fare-1.30.0.zip "$cam/sample.zip"
node --import tsx dev/art/hood-height.ts "$cam/old-fleet" "$cam/fleet"
REDLINE_CAMERA_REV="$old" REDLINE_VIEWS_DIR="$cam/old-aim" node --import tsx dev/art/approach.ts
REDLINE_VIEWS_DIR="$cam/aim" node --import tsx dev/art/approach.ts
```

`30187fc`에서 고개를 지나는 같은 화살표를 비교한다. 선형 버퍼 검사는 이 커밋에 `1d1560d`의 개발 파일 `dev/art/approach.ts`, `dev/art/linear-frame.ts`, `dev/circuit/film-probe.ts`를 복사한 뒤 실행했다. 배포 코드는 동일하다.

```bash
REDLINE_VIEWS_DIR="$guide/aim" node --import tsx dev/art/approach.ts
REDLINE_VIEWS_DIR="$guide/hood" npm run art:circuit -- --mesh --hood
REDLINE_VIEWS_DIR="$guide/shops" npm run art:city -- --shops
REDLINE_VIEWS_DIR="$guide" node --import tsx dev/art/portals.ts
REDLINE_VIEWS_DIR="$guide/depth" node --import tsx dev/art/approach.ts --linear
node "$tools/scripts/art-camera-checks.mjs" 1.30.0 "$base" "$root/distance" \
  "$root/height" "$root/fov" "$root/yaw" "$cam" "$guide"
```

## 통합 구현 재생

`1f1753f` 작업 디렉터리에서 #122의 최종 `dev`와 `scripts` 변경분을 가져온다. `src`와 버전은 그대로 둔다. 예를 들어 #122가 병합된 커밋을 `evidence`로 지정하고, 비어 있는 검사용 작업 디렉터리에서 `git archive "$evidence" dev scripts | tar -x`로 읽는다. `npm run package:release` 결과와 [통합 해시](art-light.md)가 일치하는지 확인한다. 원자료를 다시 모을 때는 앞의 `art-camera-checks`에서 생성한 `docs/metrics/1.30.0-camera.json.gz`도 이곳에 둔다. 아래 검사는 모두 작업 디렉터리를 기준으로 결과를 기록한다.

`masks`는 [1.28.0의 점포 재현](art-city.md#replay)을 이 Chrome에서 다시 실행한 폴더다. 공식 1.28.0과 ZIP이 같은 `c70f5cd`에서 1.29.0의 알파를 처리하는 `dev/art/shop-visibility.ts`를 사용했다.

```bash
set -e
mkdir -p "$run/site" "$run/cold"
cp artifacts/redline-fare-1.30.0.zip "$run/sample.zip"
unzip -q "$run/sample.zip" -d "$run/site"
export REDLINE_BUILD_DIR="$run/site"
for d in "$run" "$fixed"; do
  export REDLINE_VIEWS_DIR="$d"
  unset REDLINE_CAMERA_REV
  opts=(--camera)
  maskbase="$guide/shops"
  passbase="$guide"
  if [ "$d" = "$fixed" ]; then
    export REDLINE_CAMERA_REV="$old"
    opts=()
    maskbase="$masks"
    passbase="$base"
  fi
  npm run art:city -- --mesh --shops --lights --boarding
  npm run art:circuit -- --mesh --lights
  npm run art:contacts
  npm run art:compare -- "$base" "$d" "${opts[@]}"
  npm run art:gate -- "$base" "$d" --preflight
  node scripts/art-shops.mjs "$maskbase" "$d" "$d/shops.json.gz"
  REDLINE_COMPARE_DIR="$passbase" node --import tsx dev/art/portals.ts
  REDLINE_VIEWS_DIR="$d/pins" npm run test:browser:streets -- --camera --pins
done
unset REDLINE_CAMERA_REV REDLINE_VIEWS_DIR
node scripts/art-light.mjs "$base" "$fixed" "$run/light.json.gz"
REDLINE_VIEWS_DIR="$run/aim" node --import tsx dev/art/approach.ts
REDLINE_VIEWS_DIR="$run/depth" node --import tsx dev/art/approach.ts --linear
REDLINE_VIEWS_DIR="$run/wall" npm run test:browser:pace -- --walls
REDLINE_VIEWS_DIR="$run/axes" npm run test:browser:streets -- --camera
REDLINE_VIEWS_DIR="$run/hood" npm run art:circuit -- --mesh --hood
REDLINE_VIEWS_DIR="$run/reduced" npm run art:city -- --mesh --reduced
REDLINE_VIEWS_DIR="$run/reduced" npm run art:circuit -- --mesh --reduced
REDLINE_VIEWS_DIR="$run/reduced-hood" npm run art:circuit -- --mesh --hood --reduced
node scripts/art-integrated.mjs 1.30.0 "$base" "$guide" "$run"
node scripts/art-pickup-checks.mjs 1.30.0 "$fixed/pins" "$run/pins"
node scripts/art-light-images.mjs "$base" "$cam" "$run"
```

### 화면 해상도와 설정

```bash
REDLINE_VIEWS_DIR="$run/check" npm run art:city -- --drs --mesh --lights
REDLINE_VIEWS_DIR="$run/check" npm run art:circuit -- --drs --mesh --lights
REDLINE_VIEWS_DIR="$run/check" npm run test:browser:streets -- --drs --hidpi
REDLINE_VIEWS_DIR="$run/still" npm run art:circuit -- --drs --mesh --lights --hold S2
node scripts/art-resolution.mjs 1.30.0 "$run" --views
REDLINE_VISIBILITY_DIR="$run/visibility" npm run test:browser:visibility
REDLINE_IDLE_DIR="$run/idle" npm run test:browser:idle
REDLINE_SETTINGS_DIR="$run/settings" npm run test:browser:settings
npm run test:browser:cold
cp artifacts/browser/cold/local-*.json "$run/cold/"
REDLINE_CREDITS_DIR="$run/credits" npm run test:browser:credits
REDLINE_VIEWS_DIR="$run/poles" npm run test:browser:poles -- --stills
REDLINE_VIEWS_DIR="$run/traffic" npm run test:browser:continuity -- --routes
cp artifacts/browser/{route-continuity,blocked-examples}.json "$run/traffic/"
```

`--hold`는 게임 카메라를 움직이지 않고 매 화면 갱신마다 같은 장면을 다시 그린다. `--lights`는 같은 화면 갱신 안에서 복제한 카메라로 광원을 바꿔 가며 그린다. S2의 추가 반복은 [실패 기록](metrics/1.30.0-s2-repeats.json.gz)의 `edit`에 있는 개발용 패치로 별도 실행했다. 이 파일은 이전 실행의 오차를 설명하는 자료다. 채택 검사에서는 원래의 8단계 중단 조건을 적용한다.

### 통합 전후의 할당량

`$trial`의 `69ac862`는 배포 코드가 같은 `1d1560d`에서 추가한 `dev/art/steady.ts`, `dev/art/steady-probe.ts`, `dev/art/trace.ts`, `dev/browser/streets.ts`를 사용한다. 해당 소스에서 `REDLINE_VIEWS_DIR="$trial" npm run art:city -- --mesh --shops --lights --boarding` 및 `REDLINE_VIEWS_DIR="$trial" npm run art:circuit -- --mesh --lights`로 조정 전 20장을 찍는다.

`$base`, `$trial`, `$run`은 각각 해당하는 소스에서 다음을 실행한다. `d`는 해당 결과 폴더다.

```bash
REDLINE_ALLOCATIONS_DIR="$d/city-allocations" npm run test:browser:allocations
REDLINE_ALLOCATIONS_DIR="$d/allocations" npm run test:browser:allocations -- --circuit
if [ "$d" != "$base" ]; then
  REDLINE_VIEWS_DIR="$d/steady" npm run art:city -- --steady old-city
fi
```

통합 구현 디렉터리에서 `node scripts/art-light-runtime.mjs 1.30.0 "$base" "$trial" "$run"`으로 확인한다.

### 도심 안내의 두 시안

두 시안의 경계별 수치와 원본 해시를 확인하려면 `node scripts/art-city-contrast.mjs 1.30.0`을 실행한다. 새로 촬영하려면 아래 세 가지 결과가 필요하다.

1. `e49748d`에서 `REDLINE_VIEWS_DIR="$root/first" npm run art:city -- --mesh --shops --lights --boarding`으로 처음 합친 화면을 저장한다.
2. 같은 소스에 [기각한 시안](metrics/1.30.0-street-contrast.json.gz)의 `rejected` 필드에 저장한 `city-overlays.ts` 변경만 적용한 별도 검사용 커밋을 만든다. ZIP을 다시 만들고 같은 명령의 저장 위치를 `$root/gradient`로 바꿔 촬영한다. 원래 기각된 실험 커밋은 필요 없다.
3. `caef69c`의 압축을 푼 경로를 `REDLINE_BUILD_DIR`에 넣는다. 이 구현의 `test:browser:visibility`가 남긴 `artifacts/browser/day-stages`를 `$run/light-visibility`에 복사한다. 같은 ZIP을 `1f1753f`의 `REDLINE_VISIBILITY_DIR="$run/old-anchored" npm run test:browser:visibility`로 측정한다.

`node scripts/art-city-contrast.mjs 1.30.0 "$root/first" "$root/gradient" "$run"`은 각 빌드의 점포·표식 마스크를 읽고 같은 좌표에서 명도 차이를 다시 계산한다.

### 실시간 조건과 패키지

`1f1753f`의 ZIP을 추출한 경로로 돌려놓는다. 측정 중 구현 커밋을 변경하지 않는다. `--drs`는 제어기 반응을 확인하는 별도 검사다. 그다음 10개 조건의 정상 운행을 각각 180초씩 측정한다.

```bash
export REDLINE_BUILD_DIR="$run/site"
REDLINE_VIEWS_DIR="$run/pressure" npm run test:browser:budget -- --drs
node scripts/art-resolution.mjs 1.30.0 "$run"
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$base" "$run" --collect
npm run art:package -- "$base" "$run"
node scripts/art-review.mjs 1.30.0
```
