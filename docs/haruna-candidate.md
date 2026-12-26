# 하루나산 1.67.1 통합 후보

[50A 판정 기준](mountain-pass.md#phase-50) · [단계별 검증](mountain-results.md) · [조작과 코스](haruna.md#주행-방법) · [검사 자료](data/mountain/candidate.json.gz)

## 같은 ZIP으로 확인한 범위

[게임 소스 7b4e69c](https://github.com/SaehwanPark/drive-lets-drive/commit/7b4e69c9923eff36d096caa2e9cd8c41bf657b86)와 [해당 소스의 CI](https://github.com/SaehwanPark/drive-lets-drive/actions/runs/51540893181)를 기준으로 삼았다. 이후 변경은 검증 도구와 기록에 한정했다. `npm run package:release`로 한 번 만든 `artifacts/redline-fare-1.67.1.zip`은 9,140,974바이트다. SHA-256은 `a3f438440999b5d55eca0d558d3ba39338020955cab715c6182837cd97a6bbaf`다.

빌드·ZIP·해제본 84개 파일은 총 15,730,661바이트로 모두 일치했다. `artifacts/mountain/50/site`를 로컬에서 제공하고 [Chrome 응답](../dev/art/served.ts)의 경로와 바이트를 해제본 목록에 대조했다. WebGPU는 21개, WebGL2는 18개 경로를 읽었다. 첫 화면에서 요청한 파일의 압축 전 크기 합계는 양쪽 모두 6,629,743바이트였다. 산길 도로 파일은 선택 후에만 요청했다. 초기 20MB와 ZIP 50MB 예산을 지켰다.

## 두 차의 결승

macOS 27.3, Apple M3 Max, 데스크톱 Chrome 159.0.8154.113에서 같은 브라우저 프로필의 새 탭을 각 경기에 사용했다. 한국어, 1440×900, 기기 픽셀 비율 1, 추적 카메라와 동적 해상도, 코너 안내와 주행음을 켰다. 라디오는 껐다. 첫 탭은 기본 WebGPU, 두 번째 탭은 WebGPU 미지원 조건을 만든 WebGL2 폴백이다.

게임 시드 71, Sport 순정, Pro, 물리 5와 고정 사양 1이다. 출발 전 개발자 도구로 경기 상태를 참조한 뒤 디버거를 분리했다. [독립 운전 입력](../dev/mountain/measure.ts)은 시드 41001로 매 화면 가상 표준 패드의 축과 버튼을 갱신했다. 두 경기에서 네 차량이 모두 출발선부터 결승까지 209개 관문을 순서대로 통과했다. 각 시각은 한 라운드 안에서 계산한 120Hz 물리 틱이다. 격차는 두 결승 시각의 차를 120으로 나눈 값이다.

| 경로와 차량 | 출발 틱 | 결승 틱 | 접촉 수 |
| --- | ---: | ---: | ---: |
| WebGPU 심야 다운힐 Classic · GC8 (후행) | 419.354 | 56,222.000 | 0 |
| WebGPU 심야 다운힐 Classic · Evo VI (선행) | 299.349 | 55,659.000 | 0 |
| WebGL2 주간 업힐 Breakaway · AE86 (후행) | 419.000 | 60,993.551 | 0 |
| WebGL2 주간 업힐 Breakaway · R32 (선행) | 299.000 | 56,941.922 | 0 |

Classic에서 선행 Evo VI가 4.692초 먼저 들어왔다. 후행 GC8의 유효 추월이 없어 승부를 보류하고 역할을 바꾸라는 안내가 나왔다. Breakaway에서는 선행 R32가 AE86보다 33.764초 먼저 도착해 3초 조건을 충족했다. 두 경기 모두 결승 틱으로 다시 계산한 판정과 격차가 화면 표시와 같았다. 결승을 빼거나 유효 추월 없이 승자를 지정하는 등 다운힐 표본을 바꾼 사본 10개는 검증기가 모두 거부했다.

## 실시간 표본

롤링 진입이 끝나고 양쪽 모두 출발선을 지난 첫 화면부터 실제 경과 60초와 주행 7,200틱을 모두 채웠다. 메뉴와 롤링 구간은 표본에서 제외했다. 화면 갱신 시계와 물리 시계는 그대로 두었다. [검산](../dev/mountain/budget.ts)에서 프레임마다 `requestAnimationFrame` 간격, 경기 틱, 네이티브 호출, 내부 호출, 해상도 배율, 음원 수를 순서대로 읽는다. 긴 간격도 포함해 오름차순으로 정렬하고 표본 수에 백분위를 곱해 올림한 순번의 값을 사용한다.

| 경로 | 초 | 틱 | 프레임 | p95 / p99 (ms) | 최대 ms | 최대 콜(네이티브 / 내부) | 최저 배율 | 출발선 이후 최대 콜 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGPU 다운힐 | 60.0144 | 7,202 | 3,601 | 16.8 / 16.8 | 16.8 | 74 / 74 | 100% | 82 |
| WebGL2 업힐 | 60.0142 | 7,202 | 3,601 | 16.7 / 16.8 | 16.8 | 61 / 61 | 100% | 81 |

**1.67.1 ZIP을 하루나산 통합 후보로 채택했다.** 두 경로에서 p95 17ms, p99 33.4ms와 최대 100콜 기준을 모두 지켰다. 롤링 후 결승까지 100콜을 넘긴 화면은 없었다. 음원은 두 표본에서 최대 15개였다. 각 60초 표본으로 장시간 안정성이나 사람의 조작감을 판정하지 않았다.

## 기록 보존과 이전 결과

- 같은 WebGPU 탭에서 [42B의 Civic 다운힐](mountain-results.md)을 120Hz로 재현했다. IndexedDB에만 저장한 백업에서 8분 16.205초의 최고 기록이 복구됐다. W로 출발선을 지나 실제로 재생 중인 위치와 회전 표본을 전부 대조했다.
- GP Civic 키보드 기록과 고스트는 [1.47.1 Chrome 자료](data/competition/release/solo.json.gz)에 보관한 해시와 대조했다. 첫 검사에서 마지막으로 선택된 Comfort로 Sport 기록을 조회해 빈 표시가 나왔다. 두 사양을 분리해 확인하니 Comfort에는 기록이 없고 Sport에서는 3:45.039였다. 두 저장값의 바이트와 기존 설정이 보존됐다.
- 배틀 전후 도심 저장값을 대조했다. 같은 탭을 새로고침하고 면허가 있는 시험용 프로필에서 **운행 시작**을 눌러 필라델피아로 진입해 5km/h까지 주행했다.
- [Civic 왕복과 업힐 인계](haruna.md#솔로-왕복)는 `8114718` 이후 주행·전환·계측 코드와 도로가 같아 16:31.884 결과를 인용했다. [일본차 5대](haruna-cars.md)의 사양과 차체·물리·주행음, Pro 운전 코드도 `606f4e6` 이후 같다. 차량당 2회씩 양방향 총 10회 결과는 [45A~47C](mountain-results.md)에 있다.
- 이후 [라이벌 종합전](haruna.md#라이벌-종합전)이 추가된 공용 메뉴는 같은 ZIP에서 별도로 검사했다. 13대를 차례로 고르고 라이벌에서 NSX 왕복으로 전환해 가속한 다음 R을 눌렀다. 다운힐 출발선 150m 전과 0:00.000으로 돌아왔고, 솔로에 복귀할 때 NSX 선택을 유지했다.

## 재현

저장소의 [검사 자료](data/mountain/candidate.json.gz)에는 ZIP 목록과 동봉 고지문, Chrome 응답 해시, 두 차량의 계측과 판정, 실시간 표본과 호환성 결과가 들어 있다. `node --import tsx dev/mountain/audit.ts`로 다시 집계한다. 이 명령은 빌드나 브라우저 실행을 하지 않는다.

첫 계측 시도에서 경기 시작 전 브라우저에 전달한 개발용 함수가 tsx의 `__name`을 참조해 중단됐다. 객체 메서드로 바꾸고 같은 ZIP에서 다시 시작했다.

새로 측정하려면 1.67.1의 게임 소스와 [PR #202](https://github.com/SaehwanPark/drive-lets-drive/pull/202)의 검증 도구를 함께 사용한다. Node.js 26.15.1, npm 12.2.3, Python 3.15.3과 Chrome을 사용했다. 같은 ZIP과 해제본, `candidate.json`과 `sample.zip`이 있으면 첫 두 명령을 생략한다.

```bash
npm run package:release
npm run art:candidate -- artifacts/mountain/50
node --import tsx dev/mountain/selection.ts
node --import tsx dev/mountain/candidate.ts
node --import tsx dev/mountain/audit.ts --local
```

`candidate.ts`의 `--gpu` 또는 `--gl`은 해당 경기만 재현한다. 예산을 초과한 경로는 해당 옵션과 `--expand`를 함께 사용해 실시간 180초를 별도 파일로 남긴다. 원래 두 경기 저장본은 유지한다. `audit.ts --pack`은 새로 검사한 결과가 통과할 때만 저장소의 압축 자료를 교체한다.

## 자료와 배포 범위

[코스 원자료와 변환](haruna.md#변환-전-기준), [차종별 실차 제원과 추정치](haruna-cars.md), [동봉한 출처와 이용 조건](../ASSETS_LICENSE.md)을 함께 확인한다. 도로는 © OpenStreetMap contributors, ODbL 1.0과 일본 국토지리원 자료를 가공했다. ZIP 안의 `licenses/haruna.json`은 주행에 쓴 파일과 같다. 차로 폭, 숲과 건물, 차량 제어의 추정 범위는 게임용이다.

처음 검산할 때 저장소의 `ASSETS_LICENSE.md`와 배포용 파일의 해시가 달랐다. [빌드 과정](../scripts/generate-licenses.mjs)에서 내려받기 링크와 소프트웨어 고지가 추가되므로, 검증 도구에서 원래 고지문 전체와 추가 링크의 파일 존재 여부를 확인하고 배포용 고지문 전체를 ZIP 목록의 해시와 대조했다.

후보 판정 당시에는 `main` 병합 시 [GitHub Pages 워크플로](../.github/workflows/deploy-pages.yml)가 자동으로 실행됐다. 현재는 수동으로 실행한다. 후보 판정은 별도 공개 릴리스나 상업 배포 승인을 포함하지 않는다.
