# Legends 1.40.1 검증을 다시 실행하는 방법

[통합 검증](legends-release.md) · [15랩 구간표](legends-sectors.md) · [원자료와 허용폭](legends-reference.md) · [기준선 1.39.0](art-release.md#baseline)

## 저장소에 보관한 결과 확인

이 문서가 있는 커밋에서 실행한다. `npm ci` 뒤 아래 명령은 브라우저를 띄우거나 새로 주행하지 않는다. 저장소의 [검증 자료](data/legends/release/)에서 각 조합의 누락과 중복, 입력·자세·고스트·배포 파일의 해시와 판정값을 검사한다. 프레임 간격, 드로우 콜, 음량, 일시정지와 회전수에 따른 음원 재생률은 표본을 다시 읽어 계산한다.

```bash
set -euo pipefail
node --import tsx dev/legends/sectors.ts
for part in stills headless browser-laps interface budget
do
  node "scripts/legends-$part.mjs"
done
node --import tsx scripts/legends-media.mjs
```

구간표의 초와 속도, 화면의 색 차이 및 음향 계측의 대상은 서로 다르다. `stills`는 기준선과 후보의 실제 ZIP 화면을 두 번씩 그린 판정과, 저장소의 입력으로 후보를 다시 두 번 그린 판정에 대해 달라진 픽셀의 위치와 RGB를 대조한다. `media`는 신규 차량의 화면과 음향, 차량 교체를 검사한다. `budget`은 각 조건에서 측정한 순서대로 틱·프레임 간격·렌더러와 그래픽 API의 콜 수·고스트 표시·최종 출력 레벨·해상도 배율을 복원한다. 이 일곱 열은 형을 줄일 때도 원래 수치와 같아야 한다.

## 같은 후보 준비

원 측정은 Apple M3 Max, macOS 27.3 arm64, Google Chrome 159.0.8154.113, Node.js 26.15.1, npm 12.2.3, Python 3.15.3, cwebp 1.6.0을 사용했다. 패키지 버전은 `package-lock.json`에 고정했다. 원본 커밋이 있는 Git 이력과 로컬 Chrome이 필요하다. GPU, 브라우저, 배율이나 프레임 주기가 다르면 별도 결과로 남긴다. 새로 재는 부분은 결과 파일이 섞이지 않도록 이 문서가 있는 깨끗한 작업 트리에서 같은 Bash 셸로 진행한다.

```bash
set -euo pipefail
unset REDLINE_URL REDLINE_REFERENCE REDLINE_VIEWS_DIR REDLINE_LEGEND
npm ci
npm run verify
source_id=3de8b73270ac6c829c297d099bf95e2cb2452102
game="$(mktemp -d)/redline-fare"
mkdir -p "$PWD/artifacts/legends"
root="$(mktemp -d "$PWD/artifacts/legends/rc1401-XXXXXXXX")"
mkdir -p "$root/logs"
git worktree add --detach "$game" "$source_id"
(cd "$game" && npm ci && npm run package:release)
npm run art:candidate -- "$root" --source "$game"
export REDLINE_CANDIDATE="$root" REDLINE_BUILD_DIR="$root/site"
python3 - "$root" <<'PY'
import hashlib, json, pathlib, sys
root = pathlib.Path(sys.argv[1])
m = json.loads((root / 'candidate.json').read_text())
assert m['version'] == '1.40.1'
assert m['revision'] == '3de8b73270ac6c829c297d099bf95e2cb2452102'
assert m['zip'] == 'fa3c434951441bda55ec77065f1bcdadcdd6026ac01c7bb6b38532b760574534'
assert m['zip'] == hashlib.sha256((root / 'sample.zip').read_bytes()).hexdigest()
assert (m['bytes'], m['static'], len(m['files'])) == (5755199, 11625646, 49)
PY
```

게임은 `$game`의 커밋에서 만들고 검사기는 이 문서가 있는 체크아웃에서 실행한다. [압축 검사기](../scripts/art-candidate.py)는 ZIP 파일 목록·순서와 해제한 각 파일을 `dist`에 대조한다. 같은 결과 폴더에 다른 후보를 넣을 수 없다. 이후 모든 Chrome 명령은 하나의 `$root/site`를 로컬에서 제공한다. 앞에서 검증한 해제본이나 소스가 바뀌면 새 폴더에서 다시 시작한다.

[응답 검사](../dev/art/served.ts)는 실제 요청별 바이트를 `candidate.json`의 길이와 SHA-256에 대조한다. 캐시 재사용은 그 페이지에서 확인한 원본에 연결한다. 미디어 범위 요청은 바이트 구간과 전체 파일을 함께 대조한다. 브라우저가 취소한 미디어 요청은 같은 파일을 확인한 206 응답이 있어야 한다. 여러 페이지를 이동하는 검사에서는 파비콘 응답을 공급하기 직전에 복사해 둔다. 문자셋 없는 Markdown의 개발자 도구 응답이 다르면 실제 원본 해시와 Chrome의 문자 변환 결과가 모두 맞아야 한다.

일부 검사는 [초기화 지점](../dev/art/zip-site.ts)에 Chrome 개발자 도구의 조건부 중단점을 걸어 실행 중인 객체를 얻고 해제한 뒤 진행한다. 관찰기와 입력 재생 코드는 검사 탭에서만 쓴다. 프로덕션 파일에 검사 코드를 추가하거나 게임이 호출하는 서버에 개발 모듈을 제공하지 않는다. 의도적으로 차단한 요청은 [저장 복구](../dev/legends/storage.ts)와 [연결 복구](../dev/legends/reconnect.ts)에서 따로 집계한다.

## 주행 입력과 과거 기록 준비

고정 세팅의 물리는 120Hz다. 결승선 전 600m 이내의 첫 표본에서 출발한다. 북쪽의 실제 준비 거리는 599.384m다. 한계 주행은 개별 출발한 시드 14729·58313·91009, 일반 세 장치의 연속 주행은 731이다. [입력 생성기](../dev/legends/matrix.ts)가 저장한 조향·페달과 바퀴별 계측을 사용한다. 주행 AI에 쓰는 속도 계수는 한계 주행에서 차종 순서대로 1.04·1.04·1.01·1.04·0.99, 연속 주행에서 0.8이다.

```bash
for car in gt2 gt3 idr one evo
do
  node --import tsx dev/legends/matrix.ts "$car" north validation "$root/limits"
  node --import tsx dev/legends/holdout.ts "$car" "$root/limits"
  for id in gp north south
  do
    node --import tsx dev/legends/matrix.ts "$car" "$id" endurance "$root/endurance"
  done
done
node --import tsx dev/legends/check-inputs.ts
node --import tsx dev/legends/sectors.ts "$root"
git diff --exit-code -- docs/legends-sectors.md
```

`check-inputs.ts`는 60개 압축 입력을 다시 열어 각 틱의 자세와 기록, 최고 랩의 고스트를 대조한다. 한계 주행은 44열의 원자료도 확인한다. 일반 주행은 표준 패드의 데드존을 왕복한 축, 키 상태와 마우스 상대 픽셀을 따로 생성해 비교한다. `sectors.ts`는 각 차의 이전 판정 자료와 이번 검증 3랩의 반올림 전 수치가 일치할 때만 표를 다시 쓴다.

기존 8대는 시드 71을 쓴다. 아래의 첫 반복문은 게임 원본 트리에서 세 모드와 순정·전 부품 업그레이드를 포함한 432건을 실행한다. `test:journeys`가 현재 작업 트리의 `artifacts`에 만든 구매 전후 저장 파일 두 개는 백업 검사에도 사용한다.

```bash
for id in gp north south
do
  for device in analog keyboard mouse
  do
    (cd "$game" && npm run test:circuit -- --track="$id" --device="$device" \
      --all --record --repeat --out="$root/legacy/$id-$device")
  done
done
for test in license journeys conflicts continuity queues variety contacts density mcp
do
  npm run "test:$test" >"$root/logs/$test.log" 2>&1
done
node scripts/legends-headless.mjs "$root"
```

[물리 3 대조군](../scripts/legends-baseline.mjs)은 Git에서 1.39.0 소스 `298b6f05abce9515a2ca8025327fde7881c6d733`의 게임과 운전자를 결과 폴더 아래로 꺼낸다. 과거 코스와 후보 ZIP의 세 코스가 바이트 단위로 같은지 확인한다. 해당 판본에서 이전 24개의 입력을 만들어 [당시 해시](data/legends/legacy/)와 대조하고 두 판본에서 재생한다. 복원할 기록과 고스트는 이전 판본의 결과다. 각 기록에는 계측선을 처음 통과한 틱까지 당시의 가속·제동·조향과 매 틱의 위치·회전 해시를 별도로 보관한다. 일반 세 입력의 72조건도 같은 과거 판본에서 측정해 후보와 비교할 자세·장치 입력·기록·고스트의 SHA-256을 남긴다. 옮기는 검사 코드는 차량 선택과 계측을 위한 `production-record.ts`와 `legacy.ts` 두 개다.

```bash
node --import tsx scripts/legends-baseline.mjs "$root"
```

## Chrome 실시간 주행

성능은 다른 주행, 빌드와 화면 캡처가 끝난 뒤 단독으로 잰다. 위의 `limits`가 필요하다. Chrome의 기본 WebGPU와 `navigator.gpu`를 제거한 WebGL2 폴백에서 실제 API 호출과 렌더러 이름을 함께 확인한다. 적응형 그래픽, DPR 1, 해상도는 1440×900과 1920×1080이다. 원래의 애니메이션 프레임과 오디오 시계를 사용한다.

```bash
node --import tsx dev/legends/budget.ts --resume
node scripts/legends-budget.mjs "$root"
cwebp -quiet -q 86 "$root/budget/gt2-midday-1080-webgl2.png" -o "$root/gt2-chase.webp"
```

- 도심은 시드 20261219, 면허 취득 상태, 기본 전륜 차량, Comfort, 첫 standard VIP 호출이다. 시간대를 퇴근길·한낮·심야로 각각 고정하고 8초 대기한 뒤 이동한다. 각 주행의 첫 180초와 첫 정산을 포함한 210초를 따로 판정한다.
- 북쪽 5대는 한낮·심야로 고정한다. 측정용 운전자의 시드는 731이다. 차량끼리 계속 겹치는 것을 막으려고 한계 주행에 쓴 계수에서 0.005를 뺀다. 동봉된 AI와 한계 주행 판정은 그대로 둔다. 첫 T13 통과 3초 뒤부터 180초간 잰다.
- [측정기](../dev/legends/native-observer.ts)는 준비 구간부터 매 틱의 차체 좌표와 회전을 Node와 대조한다. 각 프레임에 탭이 보이는지, 오디오가 실행 중인지, 북쪽의 고스트가 활성 상태인지 확인한다. 고스트 메시의 표시 플래그가 켜진 프레임도 센다. 겹치면 숨기는 처리를 확인하기 위한 값으로, 화면 안의 픽셀 수를 뜻하지 않는다. 프레임 간격은 누적 시간이 목표에 처음 도달하는 간격까지 포함한다. 오름차순으로 정렬한 뒤 `ceil(백분위 × 표본 수)`번째 값을 쓴다. 드로우 콜은 렌더러와 API 중 더 큰 최댓값을 쓴다.
- 중간 확인은 `node scripts/legends-budget.mjs "$root" --progress`로 한다. `--quick`의 10초 결과는 별도 폴더에 남으며 본 검사에 포함하지 않는다. `--resume`은 후보와 입력이 일치하고 통과한 완료 건만 재사용한다. 실패한 표본은 원본과 사유를 보존하고 원인을 해결한 뒤 영향받는 조건을 다시 잰다.
- 통합 문서의 첫 화면은 WebGL2 주간 1080p 측정 직후의 PNG를 WebP로 압축한 것이다. 이 장면의 원본 SHA-256은 `2859c656b416237c7da5d3eec1ad5d04a84150dc574b75e4037bb66a592e7c06`이다. 실시간 측정의 종료 틱과 HUD 시각은 실행마다 달라질 수 있다. 픽셀 단위 비교에는 아래의 고정 장면만 쓴다.

## 기록과 이전 저장 복원

```bash
node --import tsx dev/legends/production.ts --resume
node --import tsx dev/legends/limit-replay.ts
node --import tsx dev/legends/road-cars.ts --resume
node --import tsx dev/legends/restore-v3.ts
node scripts/legends-browser-laps.mjs "$root"
```

- [신규 차량](../dev/legends/production.ts)은 세 코스에서 표준 가상 패드·키·마우스 입력을 60Hz로 보내 각 5랩씩 연속 주행한다. 동일한 45개 입력을 두 렌더러에 각각 보낸다. 120Hz 자세, 랩·섹터, 10m 간격 기록, 개인 고스트와 도심 저장 여부를 확인한다.
- [검증 입력 15개](../dev/legends/limit-replay.ts)는 입력 장치 가공을 이미 거친 매 틱의 입력을 게임의 주행 함수에 전달한다. 빠르게 재생하는 동안 렌더링을 멈춘다. 고스트가 실제로 활성화되었는지 확인하고 측정한 랩과 저장 바이트를 맞춘다. 실시간 성능 집계에서는 제외한다.
- [기존 8대](../dev/legends/road-cars.ts)는 순정 Sport에서 패드 40Hz, 키·마우스 60Hz로 매 틱의 위치·회전과 유효 랩, 개인 최고 궤적과 고스트 바이트를 1.39.0과 비교한다. [이전판 복원](../dev/legends/restore-v3.ts)은 저장된 기록 24개를 읽어 당시의 진입 입력으로 출발선까지 주행한다. 모든 틱의 자세와 첫 통과 틱이 같고, 그 순간 해당 고스트가 활성화돼야 한다. 실제로 재생 중인 표본을 다시 인코딩해 원본 바이트와 대조한다. 같은 탭에서 물리 4 기록을 만든 뒤 물리 3으로 돌아와 이전 24개와 영업 저장을 다시 읽는다.
- `production.ts`와 `road-cars.ts`는 `--backend=webgpu` 또는 `--backend=webgl2`로 나눌 수 있다. `--resume`은 이전에 완료한 경우를 건너뛴다. 요약 검사는 모든 조합이 있어야 통과한다. 여기서 재생 속도를 높여 얻은 벽시계 시간과 실시간 프레임 측정은 분리한다.

## 메뉴, 면허, 저장과 전송

```bash
export REDLINE_COLD_DIR="$root/cold" REDLINE_CREDITS_DIR="$root/credits"
export REDLINE_BACKUPS_DIR="$root/backups" REDLINE_LICENSE_DIR="$root/license"
export REDLINE_LICENSE_MOUSE_DIR="$root/license-mouse"
npm run test:browser:cold
npm run test:browser:credits
npm run test:browser:backups
npm run test:browser:license -- --full
npm run test:browser:license -- --quota --full
npm run test:browser:license-mouse
REDLINE_VIEWS_DIR="$root/menu" node --import tsx dev/legends/controls.ts
REDLINE_VIEWS_DIR="$root/menu" node --import tsx dev/legends/storage.ts
node --import tsx dev/legends/reconnect.ts
node scripts/legends-interface.mjs "$root"
```

캐시 없는 첫 전송과 크레딧의 다운로드·고지문을 각각 확인한다. `--quota`는 저장 불능을 유도한다. 쓰기가 거부된 같은 탭에서 면허 획득과 영업 진입을 확인한다. 정상 저장 조건에서는 첫 요금 정산과 다시 열기를 검사한다. [기록 도전](legends-challenge.md)과 같은 메뉴 조합, 연습, 개인 최고 기록과 AI 고스트의 선택, 용량 초과, 손상과 재시도를 비교한다.

[연결 복구 검사](../dev/legends/reconnect.ts)는 새 탭마다 메뉴 스크립트·스타일·미리보기·차체 모듈·GP 코스·게임 AI 중 한 경로만 차단한다. Chrome이 요청 실패를 보고한 뒤 연결을 복원한다. 메뉴 또는 배경 그림을 다시 읽을 때는 페이지를 새로 연다. 코스는 같은 메뉴, AI는 같은 주행에서 다시 불러온다. 차체는 같은 메뉴에서 먼저 재시도하고 브라우저가 모듈 실패를 유지하면 다시 연다. 실제 재요청 바이트, 표시된 AI 기록, 가속과 영업 저장을 확인한다.

## 기준선과 신규 차량의 화면·음향

```bash
REDLINE_REFERENCE=1.39.0 npm run art:zip-views -- "$root"
REDLINE_REFERENCE=1.39.0 npm run art:zip-views -- "$root" --repeat
node scripts/legends-stills.mjs "$root" --check
node --import tsx dev/legends/visuals.ts --resume
node --import tsx dev/legends/listening.ts --resume
node --import tsx dev/legends/switches.ts
node --import tsx scripts/legends-media.mjs "$root"
```

- [1.39.0의 기록](metrics/1.39.0-release-views.json.gz)과 [입력 원본](data/legends/release/inputs/)으로 20개 장면·렌더러 쌍을 각각 두 번 그린다. [입력 복원](../dev/art/reference-139.ts)은 S1의 앞부분을 S2에, S5의 앞부분을 S3·S4에 사용한다. 각 장면의 길이와 SHA-256을 먼저 확인한다. `--check`는 기보관한 두 판본의 이미지 해시와 모든 물리·카메라 조건을 확인한다. PNG 해시는 해당 장면의 기존 여섯 장 중 하나와 일치해야 한다. 신규 해시가 나오면 자동 승인하지 않는다. 원본 PNG가 있는 1.39.0 폴더를 `$old`로 지정해 양쪽의 첫 촬영·재촬영 간 네 쌍과 후보끼리의 한 쌍을 다시 비교한다. 자료를 갱신할 때만 `node scripts/legends-stills.mjs "$root" "$old"`를 사용한다. 저장소 입력의 추가 두 촬영은 `--published`를 덧붙여 첫 판정을 보존한다. 이 두 명령의 픽셀 비교에는 FFmpeg가 필요하다.
- 신규 차량은 북쪽 4,720·4,824·4,887·11,812·11,905·19,107m를 지난 첫 틱에 주야간 추적·보닛 화면을 확인한다. 시드 731과 계수 0.8, 120Hz 운전자다. 차체의 실제 삼각형과 바퀴·그림자 위치를 읽어 제동판과의 시선, HUD 경계, 휠 아치 여유와 접지점을 검사한다. 4,824m와 19,107m에서는 PNG도 보존한다.
- [음향 검사](../dev/legends/listening.ts)는 다른 주행 없이 실행한다. 북쪽 준비 구간에서 가속 6초, 타력 0.8초, 제동 뒤 정차 3초와 도중 일시정지를 포함한다. 라디오·교통·안내를 끄고 실제 믹서 출력 양쪽을 분석한다. 매 프레임의 8,192표본 피크와 마지막 1,024표본의 RMS, 음원 수, 재생률, 속도와 회전수 등을 보존한다. RMS와 피크는 디지털 수준이다. [차량별 평지 검사](legends-replay.md)와는 주행 조건이 다르다.
- [자원 검사](../dev/legends/switches.ts)는 동일 탭에서 15개 Legends 조합과 일반 차량 8대를 세 번씩 교체한다. 메뉴 복귀와 GC 후의 JS 힙·이벤트 리스너·음원·버퍼·텍스처·장치를 기록한다. 생성과 해제 호출, 약한 참조의 회수, 소유 장치 파기와 오디오 컨텍스트 종료를 구분한다. 이는 운영체제 전체의 GPU 메모리 바이트 측정과 범위가 다르다.

## 마지막 대조

```bash
npm run package:release
cmp artifacts/redline-fare-1.40.1.zip "$root/sample.zip"
npm run art:candidate -- "$root"
git worktree remove "$game"
```

`legends-headless`, `legends-budget`, `legends-browser-laps`, `legends-interface`, `legends-media`에 결과 폴더를 넘기면 새로 집계한 자료는 `$root/checked`에 남는다. 원본을 보관하는 담당자는 모든 검사를 마친 뒤에만 `--archive`로 저장소의 요약 자료를 갱신한다. `stills`는 위의 별도 대조 절차를 따른다. 전체 ZIP, 매 틱의 입력과 화면 PNG 원본은 로컬 검증 폴더에 남긴다.

후보는 위의 `npm run art:candidate -- "$root"`로 `candidate.json`과 대조한다. 원래 1.39.0의 로컬 촬영 폴더를 보관한 경우에만 `$old`를 그 경로로 설정하고 `npm run art:candidate -- "$old" --check-site`로 기존 ZIP도 확인할 수 있다. 이 옵션은 당시 촬영한 `broad-webgpu.trace.json`의 빌드 정보가 필요하다.
