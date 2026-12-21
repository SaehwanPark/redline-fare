# 방호벽 이음매와 서킷 물리 3 · 1.27.1

[PR #120](https://github.com/SaehwanPark/redline-fare/pull/120) · [수정 전 1.27.0](art-vehicles.md) · [스침 전후](metrics/1.27.1-rail-skims.json.gz) · [기동·저장 결과](metrics/1.27.1-rail-regression.json.gz) · [일반 충돌](metrics/1.27.1-art-impacts.json.gz) · [화면·도심](metrics/1.27.1-art.json.gz) · [북쪽 실시간 프레임](metrics/1.27.1-circuit-performance.json.gz)

[#105 시설물 확인](artwork.md#phase-14) 중 직선 방호벽을 스칠 때 앞으로 달리던 차체가 갑자기 멈췄다. 기존 평행 통과 시험은 35cm를 띄워서 이 현상을 검출할 수 없었다. 화면 수정과 분리해 1.27.1에서 해결하고, 이후 시각 변경에 사용하는 기준을 다시 측정했다. 1.26.0과 1.27.0 기록은 당시 물리 2 기준으로 남겨 둔다.

## 원인과 검출 방법

벽을 구성하는 삼각형 내부의 모서리에서 진행 방향과 거의 나란한 접촉 법선이 생겼다. 좌우 벽의 정점 순서가 반대이므로 [벽 삼각망](../src/physics/circuit-terrain.ts)을 만들 때 Rapier의 `FIX_INTERNAL_EDGES_TWO_SIDED`를 지정했다. 벽 표면, 200m 타일 경계와 활성화 범위, 노면 삼각망, 마찰·반발, 차량과 입력은 유지했다. 바뀐 동작은 코스 로드 시 설정한다.

[스침 재생](../dev/art/rail-contact.ts)은 시드 71, 순정 Sport, 8차종, 양쪽 벽, 정·역방향, 15·34m/s, 접근각 3·6·10°를 조합한다. 이음매 9m 전부터 중립 입력으로 진행한다. 차체 앞 모서리에서 벽까지의 거리를 조정해 첫 접촉을 3.2·5.73·6.55·6.86·7.07·7.55m 앞에서 유도한다. 시작할 때만 자세와 속도를 지정한다. 타일이 바뀌는 세 직선 지점은 진행 방향과 벽이 거의 평행하고 폭이 일정해 잘못된 법선을 관찰하기 쉽다.

220N·s 미만이나 재접촉 대기 중인 충격도 놓치지 않도록 개발용 검사에서만 Rapier의 힘 이벤트를 읽어 그대로 게임에 전달한다. 첫 힘 직전에 가장 가까운 충돌체의 벽 쪽 점을 [공용 단면으로 만든 삼각형](../dev/art/rail-distance.ts)과 대조한다. 이 점의 오차와 예측 충돌 직전 차체에서 벽까지의 간격은 서로 다른 측정이다.

- 이음매 전에 실제 접촉해야 하고 진행 속력이 초기의 70% 이상인 상태로 이음매 9m 뒤까지 도달해야 한다. 기준은 급정지를 검출하는 하한이다.
- 접촉점 오차와 차체 중심에서 직선 벽까지 거리의 반폭 부족분은 각각 2mm 이내, 가장 큰 힘의 단위 법선과 주행 접선의 내적 절댓값은 0.002 이하여야 한다. 곡선부나 충격으로 크게 돌아선 차체에는 이 직선 기준을 적용하지 않는다.
- 각 조건에서 시작·접촉·통과·종료의 자세와 속도, 각속도, 네 바퀴의 하중·노면·슬립을 기록하고 한 번 더 실행해 전체 레코드를 대조한다.

| 코스·표본 | 이음매 미도달 전→후 | 70% 미만 전→후 | 수정 후 최저 속력 비율 | 수정 후 최대 내적 | 수정 후 접촉점 최대 오차 mm | 최대 충격량 N·s 전→후 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GP 65 | 214→0 | 481→0 | 82.19% | 0.000737 | 0.0248 | 56,617→6,486 |
| 북쪽 5,694 | 217→0 | 476→0 | 83.48% | 0.000901 | 0.2303 | 58,443→5,884 |
| 남쪽 2,184 | 222→0 | 534→0 | 83.39% | 0.000814 | 0.0296 | 58,373→5,861 |

각 코스 1,152건이다. 3,456건 중 실제 힘을 처음 받은 틱은 2건에서 1틱 빨라지고 17건에서 1틱 늦어졌다. 1틱은 1/120초다. 이 차이는 물리 버전을 넘는 이번 비교에만 적용한다. 이후 같은 버전에서는 1틱 차이도 실패다.

## 기존 주행과 기록

- [일반 충돌](../dev/art/contacts.ts) 1,056조건을 두 번씩 재생했다. 도심 672건과 서킷 근접 통과 96건은 모든 값이 같다. 방호벽 충돌 288건은 첫 접촉 틱과 벽 쪽 점이 같고, 280건의 충돌 응답이 바뀌었다. 그중 252건은 첫 충격량이 달라졌다. 서킷 접촉점 오차는 최대 0.196mm다.
- [기동별 비교](circuit-tuning.md) 기준 구간과 별도 구간 각 720건에서 120Hz 입력 바이트가 동일하다. 버전 번호를 제외한 결과 행 전체가 일치했다. 기존 측정은 b4770a5와 d000b52, 수정 측정은 1d651a5다. 두 쌍 모두 같은 버전 내에서 런타임 소스가 같다.
- [물리 3의 완주 144건](metrics/1.27.1-art-laps.json.gz)은 3코스 × 8차종 × 3모드 × 순정·전 부품 2단계, 시드 71 아날로그다. 보정 없이 7,326,806틱을 달리고 각 조건에서 재주행과 입력 재생을 확인했다. 각 랩·섹터와 틱 수가 [1.27.0 측정](metrics/1.27.0-wheel-stress.json.gz)과 같고, [1.25.0에서 공개한 항목](metrics/1.25.0-control-laps.json.gz)은 물리 버전과 커밋을 제외하고 모두 일치했다. 세부 코너와 구간 자료, 입력 해시까지 새 기준에 포함했다.
- 도심 핸들링 216건, 연속 운송·저장, 운송 256회, 44개 경로, 소품 접촉, 교통 위험 접근·연속성·대기열을 재생했다. 운송과 경로에서 감지한 교착 190건과 48건이 모두 해소됐다. 호출 수락 후 대기한 192회에서 충돌은 0건이고 긴 대기 181건 중 마지막 재출발은 18.925초였다.
- [같은 탭에서 배포 ZIP 교대](../dev/circuit/versions.ts)로 WebGPU·WebGL2 각각 1.27.0 → 1.27.1 → 1.27.0 → 1.27.1 순으로 접속했다. GP 키보드 무충돌 입력으로 두 번의 첫 방문에는 개인 최고가 비고 재방문에는 3분 45.039초가 보였다. localStorage의 기록 키 2개, IndexedDB의 고스트 키 2개와 [랩·고스트 해시](metrics/1.25.0-versions.json)를 확인했다. 고스트는 각각 31,556바이트다. 영업 저장은 생기지 않았다.

## 10장면 비교

왼쪽이 1.27.0, 오른쪽이 1.27.1이다. [보호 영역과 측정 방식](art-baseline.md)은 유지했다. 거리는 15점 모두 보이는 가장 먼 표본이다. 대비의 두 값은 WebGPU와 WebGL2 순서다. 두 경로 모두 입력·궤적·시점·가림·대비가 같다. WebGPU의 S1·S3·S4·S5에서 각각 1·12·1·6픽셀의 RGB가 한 단계 이내로 다르고 나머지 16쌍은 같다. 수정 버전끼리 재촬영한 20쌍은 S1·S4 WebGPU에서 각각 1픽셀만 한 단계 다르다.

| 장면 | WebGPU | WebGL2 | 목표와 관찰 | 거리 m | 대비 |
| --- | --- | --- | --- | ---: | ---: |
| C1 | [비교](images/art/1.27.1/broad-webgpu.jpg) | [비교](images/art/1.27.1/broad-webgl2.jpg) | 시청·신호·정지선 유지 | 48.65 | 148.1 |
| C2 | [비교](images/art/1.27.1/merge-webgpu.jpg) | [비교](images/art/1.27.1/merge-webgl2.jpg) | 합류 차선과 난간 유지 | 50.00 | 164.4 |
| C3 | [비교](images/art/1.27.1/parkway-webgpu.jpg) | [비교](images/art/1.27.1/parkway-webgl2.jpg) | 차선·후미등·횡단보도 유지 | 49.81 | 100.6 |
| C4 | [비교](images/art/1.27.1/old-city-webgpu.jpg) | [비교](images/art/1.27.1/old-city-webgl2.jpg) | 승객·승차 아이콘·연석 유지 | 38.98 | 198.9 |
| S1 | [비교](images/art/1.27.1/S1-webgpu.jpg) | [비교](images/art/1.27.1/S1-webgl2.jpg) | 계측선과 피트 경계 유지 | 115.24 | 204.3 |
| S2 | [비교](images/art/1.27.1/S2-webgpu.jpg) | [비교](images/art/1.27.1/S2-webgl2.jpg) | 100m 제동 표지와 정점 유지 | 115.58 | 212.1 |
| S3 | [비교](images/art/1.27.1/S3-webgpu.jpg) | [비교](images/art/1.27.1/S3-webgl2.jpg) | 정상 진입 차선과 출구 유지 | 115.39 | 185.4 |
| S4 | [비교](images/art/1.27.1/S4-webgpu.jpg) | [비교](images/art/1.27.1/S4-webgl2.jpg) | 뱅크와 좌측 경계 유지 | 57.29 | 119.2 / 118.9 |
| S5 | [비교](images/art/1.27.1/S5-webgpu.jpg) | [비교](images/art/1.27.1/S5-webgl2.jpg) | 고스트 너머 도로와 양쪽 방호벽 유지 | 115.01 | 129.6 |
| S6 | [비교](images/art/1.27.1/S6-webgpu.jpg) | [비교](images/art/1.27.1/S6-webgl2.jpg) | 목책·정상 너머 경사 유지 | 115.79 | 196.5 |

## 배포와 비용

2026-12-21, Apple M3 Max와 Chrome 159.0.8154.108, 구현 87fc303이다. 1d651a5 이후 계측 도구만 바뀌었다. `npm run verify` 49파일 211건, 경계 위반 0건, 정적 파일 10.08MiB, 양쪽 첫 전송 2,177,369바이트, ZIP 5,038,192바이트, SHA-256 `e7973a746e332d0afd4c4387c3c50a1b68612507707c4bd89d9a908610542d8f`다. 각 조건을 실제 시간으로 180초씩 측정했다. 북쪽은 고스트와 게임 음향을 켰다.

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 10,801 | 16.7 / 16.8 / 16.8 | 86 / 514,639 | 90.79 | 100 |
| 도심 1280×720 | WebGL2 | 10,801 | 16.7 / 16.8 / 16.8 | 86 / 514,639 | 92.65 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 111.22 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 112.63 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 113.16 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 116.39 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 111.68 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 111.20 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 115.44 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 37 / 148,513 | 116.16 | 100 |

<a id="replay"></a>

## 재현

[1.27.0 재현 절차](art-vehicles.md#replay)로 측정한 폴더를 `base`, 별도 체크아웃의 물리 2 스침 측정 폴더를 `old`, 1.27.1 결과 폴더를 `run`에 절대 경로로 지정한다. 이전 체크아웃에는 이 PR의 `dev/art/rail-contact.ts`, `rail-distance.ts`, `rail-skims.ts` 세 파일을 복사한다. 아래 첫 명령의 종료 코드 1은 기존 이음매 오류가 검출되면 발생한다. 압축 파일이 생성됐는지 확인한다.

```sh
REDLINE_VIEWS_DIR="$old" node --import tsx dev/art/rail-skims.ts --stress
npm run test:circuit:diagnostics -- --holdout --record --repeat --out="$old/holdout"
```

이하 1.27.1에서 실행한다. `base/site`와 `run/site`는 각 버전의 ZIP을 푼 경로다.

```sh
npm run verify
npm run package:release
export REDLINE_VIEWS_DIR="$run"
npm run art:contacts
npm run art:skims -- --stress
npm run test:circuit:diagnostics -- --fixed="$base/exercises" --record --repeat --out="$run/exercises"
npm run test:circuit:diagnostics -- --holdout --record --repeat --out="$run/holdout"
npm run art:city
npm run art:circuit
REDLINE_VIEWS_DIR="$run/repeat" npm run art:city
REDLINE_VIEWS_DIR="$run/repeat" npm run art:circuit
npm run art:compare -- "$run" "$run/repeat" --repeat
npm run art:compare -- "$base" "$run" --rail-rebase
npm run art:gate -- "$base" "$run" --rail-rebase --preflight
unset REDLINE_VIEWS_DIR
for track in gp north south; do
  npm run test:circuit -- --track="$track" --all --diagnose --record --repeat --out="$run/laps/$track"
done
node scripts/art-laps.mjs 1.27.1 "$run"
unzip -q artifacts/redline-fare-1.27.1.zip -d "$run/site"
REDLINE_VIEWS_DIR="$run/versions" node --import tsx dev/circuit/versions.ts --rails "$base/site" "$run/site"
node --import tsx dev/art/rail-report.ts "$old" "$base" "$run"
npm run test:driving
npm run test:contacts
npm run test:conflicts
npm run test:continuity
npm run test:queues
REDLINE_BUILD_DIR="$run/site" npm run test:browser:cold
REDLINE_BUILD_DIR="$run/site" npm run test:browser:circuit-controls
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$base" "$run" --rail-rebase --collect
npm run art:package -- "$base" "$run"
node --import tsx dev/art/rail-report.ts
node scripts/art-laps.mjs 1.27.1
node scripts/art-review.mjs 1.27.1
```

마지막 세 명령은 저장소에 포함된 자료만으로 실행할 수 있다. `--rail-rebase`는 위 두 버전 사이의 물리 변경에만 쓰며 일반 시각 변경은 이 옵션 없이 대조한다.
