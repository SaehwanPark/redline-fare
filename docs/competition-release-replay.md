# 서킷 대회 1.47.1 검증 재현

[통합 판정](competition-release.md) · [조건별 성능](competition-performance.md) · [조작과 경기 규칙](circuit-driving.md) · [1.40.1 기준선](legends-release-replay.md)

## 저장소의 결과 재검사

이 문서가 있는 커밋에서 `npm ci` 후 실행한다. 새 주행이나 외부 접속 없이 [압축 자료](data/competition/release/)를 읽는다. 실시간 측정은 아래의 별도 절차가 필요하다.

```bash
node scripts/competition-site.mjs
node scripts/competition-headless.mjs
node scripts/competition-interface.mjs
node scripts/competition-solo.mjs
node scripts/competition-starts.mjs
node --import tsx scripts/competition-performance.mjs
```

- [배포 파일](../scripts/competition-site.mjs)은 두 빌드의 목록, 파일별 바이트와 브라우저의 응답, 사용권, 차고와 면허, 첫 정산과 백업을 검사한다. [공통 검사](../scripts/competition-proof.mjs)는 후보의 소스·버전·ZIP·파일 목록을 고정한다.
- [경기](../scripts/competition-headless.mjs)는 같은 내용의 전체 경기 로그를 중복 저장하지 않는다. 단계별 원본에서 실행 커밋만 후보로 바꾸고, 각 보고서의 JSON을 정해진 필드 순서로 다시 해시한다. 새 검증 때는 먼저 원본과 모든 필드가 같은지 직접 비교한다. 기록 방식이나 주행 판단이 달라진 45건은 1.47.0에서 별도로 다시 만든 원본도 저장했다.
- [화면과 복구](../scripts/competition-interface.mjs)는 브라우저 응답, 메뉴 조작과 다시 연 기록을 확인한다. [솔로](../scripts/competition-solo.mjs)는 양쪽 렌더러에서 입력과 자세, 섹터·랩 시간, 저장 키와 고스트를 1.40.1과 비교한다.
- [출발 화면](../scripts/competition-starts.mjs)은 두 버전의 RGB 해시와 달라진 픽셀의 위치·전후 RGB를 읽는다. [성능](../scripts/competition-performance.mjs)은 프레임 표본의 바이트 순서를 복원해 SHA-256과 요약값을 재검사하고 [66행 CSV](data/competition/release/timing.csv)를 원자료에서 다시 만든 값과 비교한다. [판정 함수](../dev/competition/release-stats.ts)는 프레임마다 입력 수, 라운드, 누적 주행 틱과 실제 차량 틱을 검산한다.

## 같은 ZIP 만들기

아래는 저장소 최상위에서 같은 Bash 세션으로 실행한다. 기준 환경은 Apple M3 Max, macOS 27.3 arm64, Chrome 159.0.8154.113, Node.js 26.15.1, npm 12.2.3, Python 3.15.3이다. Chrome의 하드웨어 가속, FFmpeg와 Git 이력이 필요하다. `root`와 비교용 디렉터리를 새로 만들고 기존 결과와 구분한다.

```bash
set -euo pipefail
top="$PWD"
tmp="$(mktemp -d)"
base="$top/artifacts/replay-$(basename "$tmp")"
root="$base/rc"
mkdir -p "$root/logs"
unset REDLINE_URL REDLINE_CANDIDATE REDLINE_VIEWS_DIR REDLINE_BUILD_DIR REDLINE_REFERENCE
game_id=b5b31c973effadbfbfd88cce94780583e9650c22
old_id=97fb02f9faefe548598b533e4b3720c498f6f114
legacy_id=3de8b73270ac6c829c297d099bf95e2cb2452102

build_site() {
  local path="$1" revision="$2" folder="$3" prefix="$4"
  git worktree add --detach "$path" "$revision"
  (
    cd "$path"
    test -z "$(git status --porcelain)"
    npm ci
    if [ "$path" = "$tmp/game" ]; then
      npm run verify > "$root/logs/verify.log" 2>&1
    fi
    npm run package:release > "$root/logs/${prefix}package.log" 2>&1
    test -z "$(git status --porcelain)"
  )
  npm run art:candidate -- "$folder" --source "$path"
}
build_site "$tmp/game" "$game_id" "$root" ""
build_site "$tmp/rebuild" "$game_id" "$base/second" second-
build_site "$tmp/control" "$old_id" "$base/before" before-
build_site "$tmp/legacy" "$legacy_id" "$base/legacy" legacy-
cmp "$root/candidate.json" "$base/second/candidate.json"
cmp "$root/sample.zip" "$base/second/sample.zip"
diff -qr "$tmp/game/dist" "$tmp/rebuild/dist"
diff -qr "$root/site" "$base/second/site"
npm run art:candidate -- "$root" --source "$tmp/rebuild"
shasum -a 256 "$root/sample.zip" "$base/before/sample.zip" "$base/legacy/sample.zip"
export REDLINE_CANDIDATE="$root" REDLINE_BUILD_DIR="$root/site"
export REDLINE_PREVIOUS="$base/legacy"
```

| 용도 | SHA-256 |
| --- | --- |
| 1.47.1 후보 | `7e62d5cd903e564c699e54ff0d9cb4ffd20a35a36a987ff67374aa172b04be83` |
| 1.47.0 바퀴 변경 전 | `9ce7177f4d14a7ab067e73aaf0ab12190eee121f172bcc2210b2840e652c4eaf` |
| 1.40.1 저장 이전과 기존 솔로 기록 | `fa3c434951441bda55ec77065f1bcdadcdd6026ac01c7bb6b38532b760574534` |

[후보 고정 도구](../scripts/art-candidate.py)는 ZIP 내부 순서·파일 바이트·SHA-256 파일·빌드 폴더·해제본과 게임 소스를 대조한다. 빈 `.vite` 디렉터리는 ZIP에 파일을 추가하지 않는다. 후보를 바꾸면 별도 폴더에서 전체 검사를 다시 시작한다. `--resume`은 같은 후보의 완료된 개별 주행만 건너뛴다.

## 경기와 입력 재생

게임 트리에서 실행 파일과 커밋을 확인한다. [실행 목록](../dev/competition/release-headless.sh)은 검사 도중 바뀌지 않도록 한 번 복사해서 쓴다. 각 실행은 `logs`에 로그를 남긴다.

```bash
cp dev/competition/release-headless.sh "$tmp/matrix.sh"
(
  cd "$tmp/game"
  for group in field events extra legends; do
    JOBS=8 bash "$tmp/matrix.sh" "$group"
  done
)
(
  cd "$tmp/control"
  REDLINE_VIEWS_DIR="$root/check1470/energy" python3 dev/competition/matrix.py --five
  REDLINE_VIEWS_DIR="$root/check1470/passing" python3 dev/competition/matrix.py --grid --trial --size=6
)
REDLINE_VIEWS_DIR="$root/geometry" node --import tsx dev/competition/wheel-poses.ts
npm run test:journeys > "$root/logs/journeys.log" 2>&1
npm run test:license > "$root/logs/issue-license.log" 2>&1
npm run test:mcp > "$root/logs/mcp.log" 2>&1
node scripts/competition-headless.mjs "$root"
```

`field`의 주행은 검증 시드 26001·26002·26003, 난이도 등급표는 71·607·9001을 사용한다. `events`는 39개 고스트와 21개 사고, 배틀 기동과 100회 교대, 240개 혼합 접촉, 중도 기권, 점수 조합, 챔피언십과 라이벌을 실행한다. `extra`는 시드 71로 시작하는 8대 5랩 세 경기와 초기 주행 조정에 썼던 6대 36경기(71~73)를 분리한다. `legends`는 고정 사양 시드 731과 북쪽 독립 검증 14729·58313·91009의 입력과 고스트를 저장한 뒤 다시 연다.

## Chrome 두 렌더러

[화면 검사](../dev/competition/release-ui.sh)는 `test:journeys`의 두 저장 파일과 직전 섹션의 환경 변수를 사용한다. 메뉴·주행·고스트·다시 접속·도심은 압축을 푼 `site`만 연다. 첫 저장을 만들 때만 같은 출처의 파일 제공 경로를 1.40.1에서 후보로 교체한다.

```bash
cp dev/competition/release-ui.sh "$tmp/browser.sh"
bash "$tmp/browser.sh"
node --import tsx dev/competition/upgrade-roster.ts --resume
node --import tsx dev/legends/road-cars.ts --resume
node --import tsx dev/legends/production.ts --resume
node --import tsx dev/legends/limit-replay.ts
REDLINE_CANDIDATE="$base/before" REDLINE_BUILD_DIR="$base/before/site" \
  REDLINE_VIEWS_DIR="$base/before/controls" node --import tsx dev/competition/grid-ui.ts
node scripts/competition-interface.mjs "$root"
node scripts/competition-solo.mjs "$root"
node scripts/competition-starts.mjs "$root" "$base/before"
node scripts/competition-site.mjs "$root" "$base/second"
```

[요청별 확인](../dev/art/served.ts)은 본문의 크기와 해시를 확인한다. 304는 이전 정상 응답과 새 요청을, 음향의 206은 범위와 전체 응답을 확인한다. 문자셋 없는 CSS와 Markdown에 대해 Chrome 개발자 도구가 문자 코드를 변환한 경우 그 변환을 정확히 재현하고 원본 응답도 검사한다. [전체 파일 검사](../dev/competition/release-files.ts)는 별도 탭에서 파일마다 `arrayBuffer()`로 받아 SHA-256을 한 번 더 구한다. 초기 전송량은 캐시 없는 새 탭의 첫 화면에서 따로 잰다.

[전체 차량의 이전 기록](../dev/competition/upgrade-roster.ts)은 코스와 렌더러마다 별도 탭에서 1.40.1의 차량 13대를 키 입력으로 한 랩씩 주행한다. 1.47.1로 이동한 뒤 레이스를 기권하고 다시 접속한다. 저장한 랩과 고스트, 새 주행에서 개인 고스트로 읽어 들인 데이터를 확인한다. `--quick`은 GP 두 대만 확인하는 별도 사전 검사다. [한 탭에서 양방향 기록을 추가하는 검사](../dev/competition/upgrade.ts)도 `browser.sh`에서 실행한다.

고스트 순환·저장 장애와 재접속은 오류를 일부러 주입하고 재시도를 확인한다. 그 밖의 요청 오류, 그래픽 오류와 게임 예외는 검사 실패다. 솔로 주행의 가속 시계 및 별도 자세 검사를 실시간 성능표에 포함하지 않는다.

## 실제 프레임 간격과 재진입

브라우저나 빌드, 다른 자동 주행을 동시에 실행하지 않는다. 먼저 [바퀴 변경 전](competition-release.md#wheels)의 남쪽 야간 조건을 두 렌더러에서 확인한다. 같은 관찰기 네 파일을 비교용 작업 트리에 복사한다. 이때 게임 소스와 ZIP은 그대로 둔다. 종전 빌드의 초과를 재현하면 실행기가 원자료를 쓰고 실패를 알린다. 출력이 없거나 다른 오류라면 원인을 조사한다.

```bash
(
  cd "$tmp/control"
  export REDLINE_CANDIDATE="$base/before" REDLINE_BUILD_DIR="$base/before/site"
  for module in budget observer stats tape; do
    cp "$top/dev/competition/release-$module.ts" dev/competition/
  done
  for backend in webgpu webgl2; do
    if ! node --import tsx dev/competition/release-budget.ts --track=south --kind=race \
      --stage=late_night --height=1080 --backend="$backend"; then
      node -e 'const r=require(process.argv[1]); require("node:assert")(r.summary.calls>100)' \
        "$base/before/timing/south-race-8-late_night-1080-$backend.json"
    fi
  done
  for module in budget observer stats tape; do
    file="dev/competition/release-$module.ts"
    cmp "$top/$file" "$file" && rm "$file"
  done
)
node --import tsx dev/competition/release-budget.ts --track=south --kind=race --height=1080 --stage=late_night --resume
node --import tsx dev/competition/release-budget.ts --track=south --kind=race --resume
node --import tsx dev/competition/release-budget.ts --resume
node --import tsx dev/competition/release-budget.ts --sizes --resume
node --import tsx dev/competition/release-budget.ts --long --resume
node --import tsx dev/competition/tape-heap.ts
node --import tsx scripts/competition-performance.mjs "$root" --before="$base/before"
```

- [입력 생성](../dev/competition/release-tape.ts)은 해제본에서 코스를 읽고 순정 `rr_classic`, Sport, 시드 71로 120Hz 조향과 페달, 매 틱의 자세와 상대 차량의 코스 내 위치를 만든다. 배틀은 전체 코스 Classic, 레이스는 Pro 원메이크 후미 정지 출발이다. 기본치는 GP 3랩, 북쪽 1랩, 남쪽 2랩이다.
- [브라우저](../dev/competition/release-budget.ts)는 메뉴에서 조건을 선택한다. [일회용 관찰 지점](../dev/art/zip-site.ts)을 해제한 뒤 검사 탭에 [입력과 계측](../dev/competition/release-observer.ts)을 연결한다. 프레임 시계와 시뮬레이션은 게임이 진행한다. 매 틱에서 플레이어 위치·회전, 상대 차량의 틱과 코스 내 거리를 위의 원본과 대조한다. 실제 `requestAnimationFrame` 간격과 활성 틱이 모두 목표 시간에 도달해야 끝난다.
- `timing`은 필수 48조건, `sizes`는 북쪽 1440×900에서 2·4·6대 주야간과 자유 주행의 주간 2대, `long`은 북쪽 1920×1080 심야 8대 5랩 설정으로 30분 연속 주행한 뒤 같은 탭에서 GP 배틀에 들어간 결과다. 버튼이 나타나면 첫 프레임에 재경기를 선택한다. 메뉴와 카운트다운, 배틀 진입 시간은 제외한다.
- [재생 자료 메모리 검사](../dev/competition/tape-heap.ts)는 게임이 없는 빈 Chrome 탭에서 북쪽 180초와 1,800초의 실제 입력과 프레임 버퍼를 각각 세 번 펼쳐 본다. 전송 전, 변환 직후, 메모리 정리 후 배열을 유지할 때와 참조를 해제한 뒤의 사용량을 남긴다. 이 여섯 번은 실시간 검사와 분리한다.
- `--quick`은 32초 사전 점검이다. `--sweep`은 가상 시계 50ms를 쓴 호출 수 탐색이다. 두 경우 모두 정식 표에서 거부한다. `--track`, `--kind`, `--stage`, `--height`, `--backend`, `--size`로 범위를 좁힐 수 있다. 실패한 표본은 원인과 함께 별도 보관한다. 게임을 수정하면 기존 후보의 `--resume`으로 이어갈 수 없다.
- `*.json`은 조건과 요약, 입력 해시, 응답 증거와 전후 힙이다. `*.f64.gz`는 리틀 엔디언 Float64로 각 행의 `result.columns` 순서를 따른다. 재진입의 접미사는 `-again`이다. [보관 형식](../scripts/competition-frames.mjs)은 같은 바이트 위치를 묶어서 무손실 압축한다. 재검사 때 원래 배열을 복원한다.

독립 실행 결과는 `$root/checked`에 저장된다. `--archive`를 명시할 때만 저장소의 검증 자료를 갱신한다. 마지막에 작업 트리를 정리해도 `$base` 아래의 ZIP과 해제본, 원본 기록이 남는다.

```bash
for tree in game rebuild control legacy; do
  git worktree remove "$tmp/$tree"
done
```
