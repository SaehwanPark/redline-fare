# 운전 화면과 충돌 기준선 · 1.26.0

[계획](artwork.md) · [관찰 대상과 출처](art-reference.md) · [PR #117](https://github.com/SaehwanPark/redline-fare/pull/117) · [주행·카메라·프레임 원자료](metrics/1.26.0-art.json.gz) · [접촉 원자료](metrics/1.26.0-art-impacts.json.gz)

## #97 · #98 촬영

2026-12-21, Apple M3 Max, Chrome 159.0.8154.108, WebGPU와 WebGL2, 1280×720, DPR 1, 적응형 100%, 한국어, 순정 FF, 기본 보조, 추적 시점. 도심은 Comfort 시드 20261219, 서킷은 Sport 시드 71과 물리 2다. 서킷은 첫 랩부터 운전해 S5에서만 두 번째 랩의 고스트를 앞에 둔다. 도심은 기존 촬영과 같이 진입 지점에서 한 번 배치한다. 이후 위치 보정은 실패다.

구현 766ac7d, 계측 보완 536b03b. 배포 ZIP 5,002,230바이트의 SHA-256은 `71b94a7add6f051791c278053b7b6353788f67d99ec078ad1116687c859802d4`다. 촬영은 같은 소스의 별도 Vite 계측 빌드에서 한다. ZIP에 계측기를 넣지 않는다. 새로 찍은 1.25.0 대조군에서 PR #29의 파크웨이와 올드 시티 위치 검사가 각각 약 1.7cm와 5.7cm 벗어났다. 원본 체크아웃에서도 같은 값을 확인하고 좌표를 갱신했다. 1cm 허용폭을 유지한다.

| 장면 | 물리 틱 | WebGPU 두 번 | WebGL2 두 번 | 보호 영역 |
| --- | ---: | --- | --- | --- |
| C1 브로드 | 554 | [비교](images/art/1.26.0/broad-webgpu.jpg) | [비교](images/art/1.26.0/broad-webgl2.jpg) | 시청 |
| C2 합류 | 1,824 | [비교](images/art/1.26.0/merge-webgpu.jpg) | [비교](images/art/1.26.0/merge-webgl2.jpg) | 합류선 |
| C3 파크웨이 | 1,104 | [비교](images/art/1.26.0/parkway-webgpu.jpg) | [비교](images/art/1.26.0/parkway-webgl2.jpg) | 역광 노면 |
| C4 야간 승차 | 410 | [비교](images/art/1.26.0/old-city-webgpu.jpg) | [비교](images/art/1.26.0/old-city-webgl2.jpg) | 승차 표식 |
| S1 피트 | 27,231 | [비교](images/art/1.26.0/S1-webgpu.jpg) | [비교](images/art/1.26.0/S1-webgl2.jpg) | 계측선 상단 |
| S2 Goodyear | 12,624 | [비교](images/art/1.26.0/S2-webgpu.jpg) | [비교](images/art/1.26.0/S2-webgl2.jpg) | 100m 보드 |
| S3 고속 숲길 | 92,196 | [비교](images/art/1.26.0/S3-webgpu.jpg) | [비교](images/art/1.26.0/S3-webgl2.jpg) | 정상 |
| S4 카루셀 | 57,971 | [비교](images/art/1.26.0/S4-webgpu.jpg) | [비교](images/art/1.26.0/S4-webgl2.jpg) | 콘크리트 |
| S5 고스트 | 151,390 | [비교](images/art/1.26.0/S5-webgpu.jpg) | [비교](images/art/1.26.0/S5-webgl2.jpg) | 고스트 |
| S6 남쪽 경사 | 26,248 | [비교](images/art/1.26.0/S6-webgpu.jpg) | [비교](images/art/1.26.0/S6-webgl2.jpg) | 오르막 끝 |

20쌍 모두 입력·120Hz 궤적·카메라·차량 상태가 같았다. HUD 포함 PNG 원본은 S1 WebGPU만 4픽셀의 RGB 최대 1단계 차이, 나머지 19쌍은 완전 일치했다. 최초 1.25.0 표본은 최대 14픽셀·1단계였다. S3는 82km/h였던 4,230m 후보 대신 19,032m의 150km/h 구간을 골랐다. C2 고정 시점에는 인접 차가 보이지 않아 NPC 판정은 별도 교통 재생에서 한다.

## #99 접촉

- 나무, 벤치, 외곽 벽, 교량 난간은 고정물이다. 가로등과 신호기는 받침과 상단 축을 구분하는 파손물이다. 연석은 바퀴를 받치는 노면이다. 깃발, 바닥의 수목 보호판, 펜스 너머의 시설은 독립 장애물에서 제외했다.
- 교량의 낮은 장식 난간은 고속에서 일부 차종이 넘어갔다. 높이 1.08m의 벽 147개를 상판·몸체와 같은 위치에 두고 기둥의 진입·파손 경로에 틈을 냈다. 첫 연속 벽 시안은 신호기를 가로막아 탈락했다. 벤치 양끝의 10.85cm 돌출을 없애고 줄기의 하단 반경을 일정하게 했다. 줄기는 16각형과 원기둥의 차이가 가장 큰 배율에서도 7mm 이내다.
- 순정 8차종, 좌우, 5·34m/s에서 도심 7종 × 정면·사선·14cm 근접 통과, 세 코스 × 정면·두 사선·35cm 근접 통과로 1,056조건을 두 번 검사했다. 실제 소품을 원점 부근에 독립 배치하고 서킷은 200m 타일 경계를 가로지르는 직선을 골랐다. 시작 위치와 속도만 설정한 뒤 무입력이다. 접촉 직전 차체와 가장 가까운 Rapier 상대 표면 점을 단면과 대조한다. 연석은 최초 바퀴 접점 높이, 레일은 두 삼각형까지의 최단거리다. 공중 충돌과 통과 누락은 별도로 실패 처리한다.
- 두 번의 전체 기록은 일치했다. 최대 오차는 나무 0.160mm, 북쪽 0.196mm 이하, 나머지는 0.026mm 이하였다. 단면 수치 오차 한도 2mm는 수 km 좌표의 단정도 반올림과 삼각형 보간 여유를 포함한다. 7m 고저차의 합성 교차로에서 상·하판 복귀 시 네 바퀴의 높이와 태그를 검사했다. 실지도 기둥 1,547개 × 두 속도, 파손 경계 48건, 도심 44경로와 시험장 이탈 검사를 통과했다.
- 도시 정적 충돌체 수는 4,750에서 4,897로 바뀌었다. [변경 전후 20조건](metrics/1.26.0-rail.json)에서 이 개수와 활성 개수를 제외한 차량 상태, 입력, 궤적, NPC와 카메라가 같았다. 서킷 물리 및 기록 키는 바뀌지 않았다.

## #100 이후 판정

5프레임마다 도심 회전·제동·정차점과 서킷 주행선의 1×0.4m 패치에 15개 광선을 보낸다. 차체 상자 가림과 화면 밖 비율이 늘면 실패다. 첫 완전 가시 표본의 거리와 최대 거리는 촬영 구간 안에서만 해석한다. 지형·조명과 다른 차량은 화면에서 별도로 확인한다. 480px 기준 고정 영역의 휘도 p98−p2 범위는 전후 90% 이상(반복 오차 1단계), 253 이상 포화는 +2%p 이내로 둔다. 숫자는 가독성 검토를 위한 하한이다. 새로 가려진 필수 단서가 있으면 탈락이다. 시드·시점·가림·1cm 표면 이격·거짓 접촉·프레임 및 콜 예산 초과를 주입해 각각 거부한다.

```sh
npm run package:release
export REDLINE_VIEWS_DIR=artifacts/art/p12
npm run art:city
npm run art:circuit
npm run art:contacts
REDLINE_VIEWS_DIR=artifacts/art/p12-repeat npm run art:city
REDLINE_VIEWS_DIR=artifacts/art/p12-repeat npm run art:circuit
npm run art:compare -- artifacts/art/p12-repeat artifacts/art/p12 --repeat
REDLINE_VIEWS_DIR=artifacts/art/p12/budget npm run test:browser:budget
cp docs/metrics/1.25.0-circuit-performance.json.gz artifacts/art/p12/circuit-budget.json.gz
npm run art:gate -- artifacts/art/p12 artifacts/art/p12
npm run test:contacts -- --all-poles
npm run test:anchors
npm run test:circuit -- --one --fault
npm run test:browser:cold
npm run verify
```

각 폴더에서 같은 이름의 PNG, JSON, trace.json, sight.json과 f64.gz를 묶는다. 입력은 리틀 엔디언 Float64로 스로틀, 브레이크, 조향, 핸드브레이크, 마우스, 자유 시야 좌우·상하, 디지털 여부, 변속 순서다. 비교 후 후보 폴더의 index.html에서 같은 위치를 확대한다. 저장소에는 축소본과 원본 해시, 주행·시야 원자료를 두고 무손실 원본과 입력은 위 명령으로 재생성한다.

## 판정

**Phase 12 통과.** `npm run verify` 48파일 209건, 경계 위반 0, 정적 파일 10.03MiB, 첫 전송 각 2,170,823바이트다. 도심 퇴근길 180초에 WebGPU와 WebGL2 각 10,801프레임에서 p95 16.7ms, p99와 최대 16.8ms, 84콜, 최대 490,011삼각형, DRS 100%였다. 도시 힙은 이 러너가 기록하지 않아 미측정이다. [북쪽 8조건의 원자료](metrics/1.25.0-circuit-performance.json.gz)는 서킷 관련 소스가 같은 [기존 180초 측정](circuit-release.md)의 간격을 다시 계산했다. 새 서킷 성능 측정으로 집계하지 않는다. 후보에서는 각 해상도의 새 결과를 1440, 1920 폴더로 저장하고 `art:gate`에 `--collect`를 지정한다. 주관적인 주행 감각은 평가하지 않았다.
