# 승차 때의 가속과 바퀴 회전 · 1.33.0

[PR #126](https://github.com/SaehwanPark/redline-fare/pull/126) · [도시와 서킷의 노면](art-streets.md) · [판정 기준](artwork.md#criteria) · [직접 확인](#replay)

올드 시티에서 18km/h로 정차를 시작한 차가 0.3초 뒤 39km/h까지 빨라졌다. 실제 차체가 움직이는 동안 타이어는 멈춰 있었다. [#114](https://github.com/SaehwanPark/redline-fare/issues/114)의 1.32.1 후보를 거두고, 승차·하차와 기능 시험의 마지막 정차 동작을 함께 고쳤다.

![올드 시티의 같은 승차 입력. 위는 1.32.0, 아래는 1.33.0. 각 줄의 세 화면은 0.3초 간격이다.](images/art/1.33.0/braking-webgpu.jpg)

[WebGL2 비교](images/art/1.33.0/braking-webgl2.jpg) · [프레임별 위치와 계기판](metrics/1.33.0-brake-views.json.gz)

오른쪽 끝은 두 차가 정차를 시작한 지 0.6초가 지난 순간이다. 기존 차는 이미 다음 목적지를 표시한다. 수정한 차는 13km/h로 감속 중이다. 양쪽 모두 658틱의 출발 화면과 730틱까지의 입력이 같다.

| 올드 시티 · 물리 틱 | 658 | 694 | 730 | 774 | 802 | 846 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 기존 계기판 km/h | 18 | 39 | 3 | 출발 후 | 출발 후 | 출발 후 |
| 수정 후 km/h | 18 | 17 | 13 | 11 | 7 | 0 |

[배포 코드 fdf9d8e](https://github.com/SaehwanPark/redline-fare/commit/fdf9d8e81a42de52cfb287c72160d1b90b875992)의 ZIP은 5,093,802바이트이며 SHA-256은 `3ea0218f0bee4ca732bc06d42315c80804f7715a3431d5a4fc92bc028ea9e0ac`이다. 뒤이은 자동 운전자와 재생 도구 변경 후에도 같은 ZIP을 얻었다. [시각 비교 20개](metrics/1.33.0-art.json.gz)와 [서킷 측정 원본](metrics/1.33.0-circuit-performance.json.gz)을 함께 보관한다.

## 2초 안에 어디까지 움직이는가

[정차 제어기](../src/dispatch/curb-motion.ts)는 진입 속도 중 목표 지점을 향하는 성분만 사용한다. 차체가 5m 떨어져 있어도 0.6초 안에 그 거리를 전부 움직이던 방식에서, 먼저 접근하고 마지막 0.6초 동안 정렬하며 멈추도록 바꿨다. 접근은 최대 1.26초다. 이미 서 있거나 속도가 지나치게 낮으면 짧게 전진할 수 있다. 뒤로 미끄러지거나 옆으로 움직이는 속도를 출발 가속으로 쓰지 않는다.

- 가속 키를 계속 누르면 정렬이 끝나고 남은 대기만 건너뛴다. 놓은 상태에서는 120Hz의 240틱에 끝난다. 비상등과 제동등, 타이어 회전, 엔진의 공회전 복귀를 같은 시계로 추적한다.
- [차체](../src/physics/vehicle-rig.ts)는 물리 계산 후의 이동량을 계기판과 바퀴에 반영한다. 회전할 때 안쪽과 바깥쪽 바퀴가 가는 거리를 구분한다. 앞차가 자리를 차지한 경우에는 마지막 안전 위치에서 마친다.
- 평행하게 달리다가 플레이어 뒤를 가로질러 꺾는 [교통 차량](../src/traffic/traffic-manager.ts)은 회전 전부터 두 차체 길이를 고려해 간격을 남긴다. 조향·가속 설정, 서킷의 주행 물리 3과 기록 저장 키는 유지한다.

[진입과 복귀 2,816건](metrics/1.33.0-braking.json.gz)은 시드 20261219, 순정 8차종, 필라델피아 승차점 44곳, 네 가지 진입 속도, 가속 유지·해제의 조합이다. 초기 속도를 지정한 직선 시험에서는 일반 교통을 분리했다. 표의 속도는 120Hz의 실제 위치 차이에서 계산한 최댓값이다.

| 설정 km/h | 조건 수 | 이전 최고 km/h | 수정 후 최고 km/h |
| ---: | ---: | ---: | ---: |
| 0 | 704 | 46.70 | 14.83 |
| 12 | 704 | 43.70 | 12.01 |
| 24 | 704 | 41.49 | 23.99 |
| 30 | 704 | 40.97 | 29.99 |

수정 후 목표점 오차는 최대 0.033mm, 네 바퀴 각각의 틱당 주행 거리와 회전 거리 차이는 0.000044mm 미만이었다. 승차 직후 엔진과 공회전 차이는 최대 4.83rpm, 제어가 돌아온 다음 틱의 높이 변화는 0.29mm 미만이다. 위치 복구, 후퇴, 접촉은 없었다. 앞차가 정차 중이거나 먼저 출발하는 시험은 [별도 회귀](../tests/continuous.test.ts)에서 확인한다.

## 이전 입력에 대한 판정

[합류와 파크웨이 원본 및 비교 입력](metrics/1.33.0-art-controls.json.gz)은 두 장면의 22m 승차 접근을 모두 보관한다. 가속을 누른 채 원래 72틱이 지나자마자 조향하던 녹화는 기다리는 동안 조향 부분이 먼저 지나간다. 그 파일을 그대로 사용하면 아래의 첫 열처럼 어긋난다. 도심 자동 정차 전후의 옛 입력을 재생할 때 참고할 제한이다.

| 구간 | 옛 시각 그대로 재생한 종점 오차 | 추가로 가속 키를 유지한 시간 | 이후의 옛 입력 그대로 재생한 종점 오차 | 같은 경로 제어기의 동일 시각 차이 |
| --- | ---: | ---: | ---: | ---: |
| 합류 | 44.099m | 119틱 | 1.48mm | 5.540m |
| 파크웨이 | 20.090m | 114틱 | 1.76mm | 13.313m |

합류의 옛 조작을 고정 시간으로 재생한 경우 903·1,808틱에 벽에 닿았다. 자동 정차를 마친 뒤 동일한 조향을 시작한 두 구간과, 경로에 맞춰 조향을 다시 계산한 두 구간은 충돌·위치 복구 없이 통과했다. 정차 시점이 바뀌었으므로 시간 기준 녹화의 결과와 위치를 보고 조작한 결과를 나눠 기록했다.

시각 비교에서는 합류와 파크웨이만 각각 원래 승차점에 정차한 채 출발한다. 원래 목적지를 다음 승차점으로 쓴다. 따라서 이 두 사진은 이동 경로의 화면 비교용이며 원래 승차나 운송 시간의 증거로 쓰지 않는다. 1.26.0·1.28.0·1.30.0·1.32.0에서도 같은 조건을 따로 촬영했다. 각각 1,342틱과 618틱의 입력과 궤적이 일치하며, 예전 화면의 도로상 위치에서 4mm와 115mm 이내다. 다른 여덟 장면은 그대로다. [기존 충돌 자료](metrics/1.31.0-art-impacts.json.gz)와 새 1,056조건의 압축 파일도 바이트 단위로 같다.

[기능 시험 재생](metrics/1.33.0-platform.json.gz)은 1.26.0과 1.33.0의 8차종 × 3모드 × 3노면을 대조한다. 자동 정차에 진입한 틱까지 조작 9개와 차량·바퀴 32개 채널이 매 틱 일치한다. 29번째 관문에서 138~142틱이 늘었다. 이전 입력 표본을 모두 유지하고 마지막 값만 그만큼 더 유지해 재생하자 새 완주 기록과 전체 궤적이 일치했다. 앞 28개 관문 시각, 제동·접지 등 계측과 100점은 72회 모두 같았다.

## 배차·대기·정산

[경로·장거리·실패 입력 원본](metrics/1.33.0-curb-drives.json.gz)은 양쪽의 같은 출발지와 목적지, 배정 조건, 제한 시간, 탑승 중 소요 시간, 접촉, 정산을 보관한다. 최초 배치 뒤 위치 복구나 리셋, 10초 연속 정지, 시간 초과, 미해결 교착은 허용하지 않았다. 정시 도착과 접촉 수는 정산 성공과 구분한다.

| 운행 | 1.32.0 정시 / 정산 | 1.33.0 정시 / 정산 | 탑승 중 접촉 전 → 후 | 수정 후 교착 해소 / 감지 |
| --- | ---: | ---: | ---: | ---: |
| 순정, 모든 방향쌍 | 1,890 / 1,892 | 1,883 / 1,892 | 461 → 208 | 2,011 / 2,011 |
| 차종·시간대·부품 등 864조합 분산 | 1,761 / 1,892 | 1,740 / 1,892 | 544 → 245 | 1,889 / 1,889 |
| 2시간 이상 24회, 자연 배차 | 611 / 697 | 604 / 694 | 242 → 118 | 1,086 / 1,086 |

정해진 3,784개 경로에서 접촉이 552건 줄고 정시 도착도 28건 줄었다. 각 경로의 제한 시간은 동일했다. 운송 시간 차이의 중앙값은 순정에서 약 +0.008초, 혼합에서 0초였다. 늦다가 제시간에 도착한 경로는 79개, 반대는 107개다. [승하차 대기 중 요금 시계](../tests/dispatch-loop.test.ts)와 [실제 운임 판정](../src/dispatch/scoring.ts)을 구별했다. 정차 시간은 요금에 넣지 않지만 이후 만나는 차와 신호는 달라진다. 자동 운전자도 교차로에서 더 일찍 양보한다. 이 수치로 사람의 완주율이나 조작감을 추정하지 않는다.

- 이전 시험에서 실패한 7개 구간, 세 구현의 10개 기록을 복원했다. 이전 버전에서 멈춘 위치와 실패 틱, 전체 입력 해시가 맞아야 검사한다. 인계 전 마지막 차량 상태는 같고, 이후에는 같은 교통 상황에서 조작만 바꿔 후진·접촉 없이 정산했다. 파일에 시드와 전체 입력 해시, 인계 직전부터 실패까지의 입력을 넣었다.
- 별도 구매 시험에서 13번째 운송은 교차로에서 약하게 가속하다가 회전 중인 차에 닿아 28,800틱을 넘겼다. [키 입력 시험 운전자](../dev/headless/journeys.ts)는 1.5초 이상 저속 직진 대기가 이어지면 가속을 놓는다. 이전 12건의 입력·수입을 재현하고 이어 간 13번째 운송은 28,102틱에 접촉 없이 끝났다. 처음부터 다시 달린 13건은 총수입 $1,997, 탑승 중 접촉 1건이다. 터보와 RR 차를 산 뒤 잔액 $7, 복원 후 첫 운송에서 $183을 확인했다.
- 신호 앞에서 시험용 제동 키를 오래 누르자 마우스 도로주행이 94점으로 내려갔다. [시험 운전자](../dev/headless/road-driver.ts)가 남은 거리에 맞춰 브레이크를 밟고 놓도록 바꿨다. 채점은 유지했다. Chrome 두 경로에서 마우스 기능·도로주행은 100점, 면허 발급 후 첫 정산은 $147이다. 키보드 도로주행은 충돌 후 재시작과 합격까지 확인했다.

검증 도구와 게임 코드의 모듈 경계, TypeScript, 포맷과 린트, 66개 파일의 테스트 264건을 통과했다. 서킷 연습 재시작 192건, 기동 720건을 실행하고 [기존 장거리 자료](circuit-release.md)의 랩 432쌍과 연속 5랩 144건을 다시 대조했다. 새 배포본의 GP 패드 입력은 Chrome 두 경로에서 20·30·60·120Hz로 재생했다. 여덟 번의 유효 랩은 모두 222.180초이고 고스트는 각각 31,150바이트다.

## 실시간 성능

Apple M3 Max, 메모리 64GiB, 데스크톱 Chrome 159.0.8154.113에서 측정했다. [최초 180초 기록](metrics/1.33.0-short-run.json.gz)에서는 도심 두 경로가 모두 11개 청크 경계를 지났지만 첫 정산 전에 기록이 끝나 실패했다. 각 경로의 10,801프레임 차량 위치를 시드 20261219로 재현하니 8초 준비 뒤 197.32초에 첫 운송을 마쳤다. 조작이나 차량 위치를 바꾸지 않고 210초를 재측정했다. 처음 180초와 전체 표본에 동일한 p95·p99·호출 수 상한을 각각 적용했다.

| 장면 | 경로 | 프레임 | p95 ms | p99 ms | 최장 ms | 최대 콜 | 최대 힙 MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 12601 | 16.7 | 16.8 | 16.8 | 94 | 121.6 |
| 도심 1280×720 | WebGL2 | 12601 | 16.7 | 16.8 | 16.8 | 94 | 121.1 |
| 북쪽 낮 1440×900 | WebGPU | 10799 | 16.7 | 16.8 | 16.8 | 64 | 135.5 |
| 북쪽 낮 1440×900 | WebGL2 | 10799 | 16.7 | 16.8 | 16.8 | 64 | 137.2 |
| 북쪽 심야 1440×900 | WebGPU | 10799 | 16.7 | 16.8 | 16.8 | 64 | 138.3 |
| 북쪽 심야 1440×900 | WebGL2 | 10799 | 16.7 | 16.8 | 16.8 | 64 | 137 |
| 북쪽 낮 1920×1080 | WebGPU | 10799 | 16.7 | 16.8 | 16.8 | 65 | 135.7 |
| 북쪽 낮 1920×1080 | WebGL2 | 10799 | 16.7 | 16.8 | 16.8 | 65 | 138.2 |
| 북쪽 심야 1920×1080 | WebGPU | 10799 | 16.7 | 16.8 | 16.8 | 65 | 139.7 |
| 북쪽 심야 1920×1080 | WebGL2 | 10799 | 16.8 | 16.8 | 16.8 | 65 | 137.9 |

도심 측정은 13개 청크 경계를 지났다. 첫 180초는 두 경로 모두 p95 16.7ms, p99 16.8ms였다. 북쪽은 각 180초씩, 고스트와 음향을 켠 상태다. 열 조건 111,594프레임에서 해상도 100%를 유지했다.

Chrome의 캐시 없는 첫 화면은 경로별 9개 응답, 전송 2,228,090바이트였다. 압축을 푼 정적 파일은 32개, 10,729,630바이트다. 다른 GPU, 브라우저와 실제 사람의 주행은 별도다. 최종 후보의 ZIP 주행·녹화·채택은 [Phase 17](artwork.md#phase-17)에서 따로 판정한다.

<a id="replay"></a>

## 재현

검증 보고서가 있는 PR #126의 마지막 커밋에서 `npm ci` 후 아래 명령으로 보관한 자료를 대조한다. Node 26.15.1, npm, Python 3과 데스크톱 Chrome을 썼다. 화면을 새로 만들 때는 FFmpeg도 필요하다. 개발용 기록과 관찰기는 배포 ZIP에 들어가지 않는다.

```bash
set -e
npm run verify
npm run package:release
for check in review brake-controls braking curb-courses curb-drives brake-views; do
  if [ "$check" = review ]; then
    node scripts/art-review.mjs 1.33.0
  else
    node "scripts/art-$check.mjs"
  fi
done
node --import tsx dev/headless/curb-rush.ts
npm run test:curb-braking
npm run compare:circuits
npm run test:circuit:practice -- --all
npm run test:circuit:diagnostics
npm run test:browser:circuit-production -- --track=gp --refresh
npm run test:skills
npm run test:road
npm run test:license
npm run test:contacts
npm run test:queues
npm run test:conflicts
npm run test:continuity
npm run test:driving
npm run test:mcp
for check in center road license-mouse continuity cold; do
  npm run "test:browser:$check"
done
npm run test:browser:license -- --full
npm run test:browser:conflicts -- --stills
```

### 실제 정차와 이전 입력

다음 절은 Bash에서 이어서 실행한다. 같은 커밋을 새로 받을 때는 Git 이력과 해당 버전의 의존성이 필요하다. 별도 체크아웃에서 실행해 과거 입력·실패 기록·버전을 유지한다. `proof`는 이 문서가 있는 PR #126의 폴더다. `src`는 수정하지 않는다. `r`은 새 측정 경로다.

```bash
set -e
proof="$PWD"
tmp=$(mktemp -d)
r="$tmp/current"
mkdir -p "$r"/{site,budget,1440,1920,retries,initial-budget}
prepare() {
  git -C "$proof" worktree add --detach "$tmp/$1" "$2"
  (cd "$tmp/$1" && npm ci)
}
prepare before f0502dc
prepare candidate fdf9d8e
prepare driver 27e5613
prepare purchase de5601e
prepare old 1e29e51
prepare base 536b03b
prepare pavement c70f5cd
prepare light 1f1753f
prepare a a8a79e5
prepare b 68784b2
git show 6184591:dev/headless/curb-braking.ts > "$tmp/before/dev/headless/curb-braking.ts"
(cd "$tmp/before" && node --import tsx dev/headless/curb-braking.ts --baseline)
cp "$tmp/before/artifacts/curb-braking.json" "$tmp/prior.json"

cd "$tmp/candidate"
npm run package:release
unzip -q artifacts/redline-fare-1.33.0.zip -d "$r/site"
npm run test:curb-braking
cp artifacts/curb-braking.json "$r/current.json"
node --import tsx --input-type=module - "$r/keys.json" <<'JS'
import { record } from './dev/browser/keyboard.ts'
import { writeFileSync } from 'node:fs'
writeFileSync(process.argv[2], JSON.stringify(await record(true, 1800)))
JS

cp "$proof/dev/headless/curb-launch.ts" "$tmp/old/dev/headless/"
cp "$proof/dev/headless/curb-launch.ts" "$tmp/driver/dev/headless/"
(cd "$tmp/old" && node --import tsx dev/headless/curb-launch.ts "$proof/docs/metrics" "$r/original.json" --baseline)
(cd "$tmp/driver" && node --import tsx dev/headless/curb-launch.ts "$proof/docs/metrics" "$r/arrival.json")
cd "$proof"
node scripts/art-braking.mjs "$r" "$tmp/prior.json"
```

### 72개 기능 시험과 3,784개 경로

같은 버전의 운전자와 코스를 사용한다. 묶음 실행 ID는 매번 새로 발급된다. 이전 커밋의 시험에서 새로 가져오는 부분은 매 틱의 채널을 읽는 관찰기다.

```bash
for name in base driver; do
  cp dev/headless/course-run.ts "$tmp/$name/dev/headless/"
  (cd "$tmp/$name" && npm run test:courses)
done
node --import tsx scripts/art-curb-courses.mjs "$tmp/base" "$tmp/driver" \
  "$tmp/base/artifacts/courses" "$tmp/driver/artifacts/courses"
for name in old driver; do
  (
    cd "$tmp/$name"
    npm run test:long-journeys
    npm run test:anchors -- --all
    npm run test:anchors -- --mixed
  )
done
cp -R "$tmp/driver/artifacts/"{long-journeys,pairs,mixed-pairs} "$r/"
```

아래 열 번의 첫 실행과 첫 구매 시험은 이전 실패를 재현한다. 예기치 않은 성공과 오류를 구분하려고 결과 파일의 실패 시점과 입력을 다시 검사한다. 이전 실패를 재현하기 직전부터 시험 운전만 새 버전으로 넘기는 절차다.

```bash
retry_route() {
  local tag=$1 name=$2 id=$3 group=$4
  shift 4
  if (cd "$tmp/$name" && npm run "$@"); then
    echo "Expected a historical failure at $tag-$id" >&2
    return 1
  fi
  node --import tsx scripts/art-curb-retry.mjs "$tmp/$name" \
    "$tmp/$name/artifacts/$group/$id.json" "$r/retries/$tag-$id.gz"
}
for name in a b; do
  retry_route "$name" "$name" 3 long-journeys test:long-journeys -- --shard 24 3
  retry_route "$name" "$name" 1335 pairs test:anchors -- --all --shard 1892 1335
  retry_route "$name" "$name" 844 mixed-pairs test:anchors -- --mixed --shard 1892 844
done
retry_route a a 0 long-journeys test:long-journeys -- --shard 24 0
retry_route b b 20 long-journeys test:long-journeys -- --shard 24 20
for i in 540 1406; do
  retry_route new candidate "$i" mixed-pairs test:anchors -- --mixed --shard 1892 "$i"
done
if (cd "$tmp/driver" && npm run test:journeys); then exit 1; fi
cp "$tmp/driver/artifacts/economy.json" "$r/economy-error.json"
(
  cd "$tmp/purchase"
  npm run test:journeys -- --retry "$r/economy-error.json"
  npm run test:driving
  cp artifacts/{journeys,progression,before-rr,economy-retry}.json "$r/"
)
node scripts/art-curb-drives.mjs "$r" "$tmp/old/artifacts"
```

### 같은 카메라와 화면

이전 승차 입력은 1.32.0에서 원래 조건으로 먼저 남긴다. 네 버전의 비교용 재촬영에서만 새 출발 조건을 적용한다. 1.26.0은 점포 관찰기가 생기기 전이라 해당 호출을 뺀다. Chrome, GPU와 도구 버전이 다르면 픽셀이나 압축 파일의 바이트가 달라질 수 있다.

```bash
for name in base pavement light old; do
  (cd "$tmp/$name" && npm run package:release)
done
prior="$tmp/original"
previous="$tmp/old-pair"
(
  cd "$tmp/old"
  export REDLINE_VIEWS_DIR="$prior"
  npm run art:contacts
  npm run art:city -- --shops --lights --boarding
  npm run art:circuit -- --lights
)
cp -R "$prior" "$previous"
for name in base pavement light old; do
  (
    cd "$tmp/$name"
    export REDLINE_VIEWS_DIR="$tmp/$name-pair"
    observer=dev/browser/streets-observer.ts
    if [ "$name" = base ]; then
      sed '/installShopProbe/d' "$proof/$observer" > "$observer"
      npm run art:city -- merge parkway
    else
      cp "$proof/$observer" "$observer"
      npm run art:city -- --shops --lights merge parkway
    fi
  )
done
node scripts/art-brake-controls.mjs "$prior" "$tmp"/{base,pavement,light,old}-pair
for name in old candidate; do
  (
    cd "$tmp/$name"
    cp "$proof/dev/art/boarding.ts" dev/art/
    REDLINE_BRAKE_STILLS=1 REDLINE_VIEWS_DIR="$r/detail-$name" \
      npm run art:city -- --lights --boarding old-city
  )
done
cd "$tmp/candidate"
export REDLINE_BUILD_DIR="$r/site" REDLINE_VIEWS_DIR="$r"
npm run art:contacts
npm run art:city -- --shops --lights --boarding
npm run art:circuit -- --lights
npm run art:compare -- "$previous" "$r"
npm run art:gate -- "$previous" "$r" --preflight
```

### 실시간 주행과 묶음 대조

브라우저 한 개씩 순서대로 측정한다. 버전 기록이 있는 fdf9d8e에서 원래 180초 검사도 실행한다. 이때 두 경로의 첫 정산이 없어서 실패한 결과가 남는다. 도심 관찰기만 교체한 다음 210초와 두 해상도의 서킷을 측정한다.

```bash
if REDLINE_VIEWS_DIR="$r/initial-budget" npm run test:browser:budget; then exit 1; fi
cp "$proof"/dev/browser/budget{,-observer}.ts dev/browser/
REDLINE_VIEWS_DIR="$r/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$r/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$r/1920" npm run test:browser:circuit-budget -- --1080p
cd "$proof"
cp "$tmp/candidate/artifacts/redline-fare-1.33.0.zip" artifacts/
node --import tsx dev/headless/curb-rush.ts "$r/initial-budget"
npm run art:gate -- "$previous" "$r" --collect
npm run art:package -- "$previous" "$r"
node scripts/art-brake-views.mjs "$r/detail-old" "$r/detail-candidate"
node scripts/art-review.mjs 1.33.0
```
