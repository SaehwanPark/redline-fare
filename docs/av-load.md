# 64B · 주행 자산 연결과 실패 복구

[64A 차량 원본](av-author.md) · [제작표](av-production.md) · [공통 검증](av-direction.md#checks)

## 먼저 고정한 조건

- [차량 ID](../src/shared/fleet.ts)의 `fr_coupe`에만 새 자산을 적용한다. 섀시 ID를 공유하는 R32·NSX와 다른 일반 차량이 반례다. 차량의 물리·업그레이드·저장 ID와 카메라는 그대로 둔다. 실제 게임에서 청색 시험 도장은 사용자의 도장으로 치환한다. 기존 합성 주행음은 끊지 않고 자체 제작한 흡기층을 더한다.
- 선택 단계에서 자료를 미리 준비하는 안은 출발 때 온전한 차를 기대한다. 직전 선택이 늦게 도착하거나 로드 실패가 출발을 막으면 탈락한다. 실제 주행 단위로 소유하는 안은 즉시 기존 차로 달릴 수 있다. 새 차체가 부분적으로 보이거나 이전 자료를 남기면 탈락한다.
- 구현은 차체와 표면을 순서대로 교체하는 방식과 전부 검증한 뒤 한 번에 연결하는 방식을 따로 시험한다. 정상·404·손상·지연·순서 역전·종료 뒤 도착과 같은 차 재시도가 반례다. 조작 가능한 첫 프레임의 차체 윤곽과 제동 피드백의 연속성이 우선이다. 새 계층의 실패는 정상 합성음을 끄지 않아야 한다.
- Chrome 기본과 WebGL2에서 같은 시험장, 시드와 입력을 쓴다. 앞뒤 전환의 주체·윤곽 연속성과 제동등에서 진행로로 향하는 시선을 먼저 본다. [우마무스메와 FH6 공개 장면](av-baseline.md#실제-화면에서-볼-두-축) 중 접전 U0, 측면 U1, 시가지 F2, 후면 F5·F6과 익명·역순 대조한다. 산길 차의 재진입은 보류한다. 상대 경로는 하위 경로에 둔 빌드에서 확인한다.

### 중간 관찰과 수정 조건

같은 GP 출발선의 첫 비교에서 재질 실패 후 후면만 보면 새 차가 멀쩡해 보였다. 디스크와 번호판에 연결되는 채널도 검사한다. 새 모델의 빈 금속판은 기존 차의 등록 표시를 잃는다. 같은 글자·해상도로 금속판 자체에 기존 지도를 투영하는 안과 외곽 치수에 맞춰 기존 판을 한 겹 얹는 안을 비교한다. 양끝 문자나 색 띠가 접히거나, 차를 바꾼 뒤 다른 번호판에 영향을 주면 탈락한다. 공용 차체를 가진 산길 차, 직접 연습 진입과 제동 중 완료를 보류한다. 첫 스틸에서 바닥이 잘린 범퍼는 두 차가 같아도 드러내고 출발 전후를 다시 비교한다.

흡기 파일을 재생하는 방식은 같은 48kHz 엔진 출력과 252틱 가속·16틱 제동을 사용한다. 흡기 밸브가 열릴 때만 짧은 파형을 내는 방식과 엔진 출력을 계속 필터링하는 방식을 비교한다. 같은 통합 음량에서 가속 도중 엔진과 함께 움직이는 층이 남고, 제동 중 기본음이 끊기지 않아야 한다. 실패 때 추가층이 정상음을 무음으로 만들거나 임의 시점 재시도에서 시작음을 반복하면 탈락한다.

<a id="comparison"></a>

## Chrome 비교 결과

[선택·실패 실험](../dev/av/load/compare.ts)과 [통합 실험](../dev/av/load/exercise.ts)을 분리했다. Chrome 159.0.8154.113, 1440×900, 낮, 후방 추적, HUD 없는 GP, 시드 71, Sport다. 카메라와 접지를 비교하기 위해 정지 상태로 25프레임 그린 뒤 전가속 252틱, 제동 16틱을 120Hz로 적용했다. [기준 입력의 결과](data/av/64b/gp.json)는 여섯 후보 모두 일치했다. 10틱 출발 화면, 제동 직전 252틱, 268틱의 점등 후를 기록했다. 전환 때까지 기다리지 않는 실제 직접 진입은 아래의 연습 빌드에서 따로 검증했다.

[참조별 시점·화각·표시 조건](av-baseline.md#실제-화면에서-볼-두-축)과 [공개 화면 주소](../dev/av/references.json)를 썼다. [우마무스메 PC](https://store.steampowered.com/app/3224770/)와 [FH6 PC](https://store.steampowered.com/app/2483190/) 정지 장면을 후보 옆에 열었다. 개발용 비교판은 두 번 섞인 순서와 개별 원본의 SHA-256을 남긴다. 아래 선택은 첫 순서와 뒤집은 순서다. 외부 화면은 저장소나 게임에 넣지 않았다.

| 판정과 해시 | 선택 | 관찰과 반례 |
| --- | --- | --- |
| [설계](data/av/64b/design.json) · U0 F2 | X / Y | [미리 준비한 차](data/av/64b/warm-start.jpg)는 첫 화면부터 끝까지 거친 교체가 없었다. 준비 완료를 기다려야 하는 진입부가 직접 실행과 파일 지연에 약하다. [주행이 소유하는 차](data/av/64b/owner-start.jpg)는 첫 입력 때 기존 모습으로 출발할 수 있다. 이후 한 차례 모습이 바뀌는 비용이 남는다. |
| [구현](data/av/64b/implementation.json) · U1 F6, U0 F5 | XX / YY | [순차 연결](data/av/64b/staged-brake.jpg)은 거칠기 실패에도 차체를 남긴다. [완성 단위 교체](data/av/64b/atomic-brake.jpg)는 원래 차와 등화가 계속 함께 있다. |
| [수정](data/av/64b/correction.json) · U0 F2, U1 F5 | YY / XX | [표면에 직접 입힌 글자](data/av/64b/wrap-start.jpg)는 UV가 맞지 않아 중앙에 노란 띠만 남았다. [기존 표시판](data/av/64b/insert-start.jpg)을 실측한 금속판 전면에서 1mm 앞에 두고 [제동](data/av/64b/insert-brake.jpg) 때도 유지했다. |
| [통합](data/av/64b/integration.json) · U0 F2, U1 F6 | YYXY / XXYX | 보류 GP 72번 지점에서 양쪽 렌더러의 404와 같은 크기 손상 파일을 각각 비교했다. [실패 중](data/av/64b/gpu-404-brake.jpg)과 [복구 뒤](data/av/64b/gpu-404-retry.jpg)의 진행로와 제동 표시는 유지됐다. 같은 렌더러에서 두 장애의 동일 프레임은 바이트까지 같아 한 장씩만 보관했다. |

기술 단계에서 비교하는 정보는 주체와 피드백 부위의 동시 식별, 이어서 보게 되는 진행 방향이다. 268틱의 좌우 점등부와 위쪽 보조등, 미러·후면 외곽이 중앙 하단에 모인다. 1440×900 중앙선의 양쪽 약 150px 안에서 등화와 양옆 끝을 함께 읽고 바로 위쪽 직선으로 시선을 옮길 수 있다. U0은 두 주자가 겹치고 U1은 팔과 몸통이 가장자리에서 잘린다. 동작 부위의 동시 분리에서 우세, 주체에서 진행 방향으로의 연결에서 동등으로 판정했다. F2·F5·F6의 앞차와 뒷등을 따라 도로 경계를 읽는 순서, 뒷등 양끝의 분리와 두 축에서 동등했다. 최초 시험에서 정지 준비 프레임을 빼면 두 차 모두 하단 범퍼가 잘렸다. 초기 추적 시점은 그대로여서 이 비교를 출발 연출의 판정으로 사용하지 않는다. 스틸에서 타이밍·반사 품질 전체나 구매자 선호를 추정하지 않았다.

### 음향

[두 후보의 순서와 음량](data/av/64b/listening.json)을 분리해 [X](data/av/64b/X.wav)·[Y](data/av/64b/Y.wav), 그 역순으로 재생했다. 48kHz 모노, 라디오·노면·안내를 제외한 엔진 버스, 각각 −23.0003 LUFS다. 청감 차이가 작다. 앞 0.2초의 기본 합성음 대비 차이 RMS는 개방 순간 방식 0.01431, 병렬 필터 0.00407이다. 가속 120~252틱에는 각각 0.000000012, 0.00989였고 제동 중 전체 RMS는 0.11674, 0.11900이었다. 원래 신호의 피크는 0.3462, 0.3590이다. 가속이 이어지는 동안에도 층이 남는 Y / X를 채택했다. 공용 합성음은 유지하고 160ms 자체 제작 응답을 기존 주행음 페이더 앞에 연결한다.

[바로 쿠페를 생성한 녹음](data/av/64b/direct.json)은 268틱에 40.8327km/h로 끝났다. 화면은 다른 차에서 쿠페로 바꾼 뒤 40.8082km/h였다. 처음 생성을 맞추지 않은 녹음은 폐기했다. [같은 차를 같은 순서로 적용한 134프레임](data/av/64b/feedback.json)은 틱·기어·속도·제동이 모두 화면과 일치했다. 차량 선택 순서의 영향은 기존 물리의 재현 조건으로 남기고 물리 코드는 바꾸지 않았다.

## 실패 복구와 Phase 64 판정

- [WebGPU](data/av/64b/gpu.json) · [WebGPU→WebGL2](data/av/64b/gl.json) 각각 정상 1, 네 파일 개별 및 동시 404 5, 같은 크기 비트 반전 5다. [보류 입력](data/av/64b/holdout.json)과 위치·속도·기어·제동 268틱이 모두 같다. 253틱에 제동 신호를 켜고 제동 재질은 강도 2.6을 유지했다. 주행 버스 RMS는 최저 0.07479 이상, 실패한 흡기 분기만 0이 됐다. 복구 후 흡기 분기 RMS는 0.07362 이상이다. 정상 채널은 재시도 시 재생성하지 않는다.
- R32·NSX를 거쳐 다시 같은 쿠페를 만든 다음 이전 요청을 역순으로 완료했다. 종료 뒤 도착도 별도로 확인했다. [요청 소유권](../src/shared/vehicle-media.ts)이 다른 응답은 폐기한다. 각 경로에서 13회 분리 시 매번 소유 자원 103개를 해제하고 공유 재질 7개는 보존했다. 네 조향축과 회전축의 중심 오차는 0m, 두 지도 각각 11개 밉 단계, 운전석 외부 차체 숨김, 중첩된 부품을 반영한 고스트 길이 4.566m도 확인했다. 저장 형식과 랩·판정은 변경하지 않았다.
- [QA ZIP 기록](data/av/64b/checks.json)의 1.85.0 해제본을 `/drive-lets-drive/`에서 실행했다. Chrome [기본](data/av/64b/site-gpu.json)과 [폴백](data/av/64b/site-gl.json)에서 [404 출발](data/av/64b/site-gpu-before.jpg), [재시작](data/av/64b/site-gpu-after.jpg), 직접 재진입이 같은 50km/h였다. R키 전 W를 떼고 다시 누르는 입력이다. 재시작·재진입의 각 7개 응답을 파일과 대조했다. 텍스처 둘, 워커 종료 1회, 흡기 연결 1회, 저장 바이트 보존을 확인했다. 자산 자체와 선택 순서가 시험 범위다. GPU 장치 손실과 디코더 프로그램 자체의 변조는 검증하지 않았다.
- `f342291`의 추적 원본을 별도 폴더로 복사하고 배포 대상 네 파일과 해시 목록, 중간 출력, 모듈 설치 폴더가 없는 상태로 시작했다. 잠금 파일과 워크스페이스 설정으로 오프라인 설치했다. [64A 재출력과 5개 복구](data/av/64a/batch.json) 결과와 [생성 파일](../src/shared/pilot-media.json)은 모두 바이트가 일치했다. Blender 5.3.1, gltfpack 0.25.0, Basis 패키지 1.16.4의 실행 파일 1.16.3, libopus 지원 FFmpeg 9.0을 사용했다. [gltfpack 설정](https://github.com/zeux/meshoptimizer/blob/master/gltf/README.md), [Basis 인코딩](https://github.com/BinomialLLC/basis_universal/wiki/basisu.exe-Command-Line-Tool-Options), [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html)를 참고했다. 제작용 쿠페는 독립 차체·음향 판정을 대신하지 않는다.

## 재현

`python3 dev/av/load/verify.py`는 보관한 37개 파일과 판정 수치를 재검사한다. 원본 코드는 `f342291`, 검사 도구는 `f818f40`, 버전과 QA ZIP은 64B 통과본 기준이다. 출력 위치는 `DRIVE_VIEWS_DIR`로 바꿀 수 있다. QA ZIP 해제 폴더를 `DRIVE_BUILD_DIR`로 지정하면 아래의 마지막 명령이 해당 폴더를 쓴다.

```sh
pnpm install --frozen-lockfile
pnpm run assets:source --faults
pnpm run assets:pack
pnpm exec vitest run tests/{vehicle-rig,vehicle-media,driver-view,circuit-ghost,procedural-credits,audio}.test.ts
node --import tsx dev/av/load/run.ts
node --import tsx dev/av/load/run.ts --faults
node --import tsx dev/av/load/run.ts --audio
uv run --isolated --no-project --python 3.13 --with-requirements dev/av/blind/requirements.txt python dev/av/load/hear.py artifacts/av/64b
pnpm run package:qa
node --import tsx dev/av/load/site.ts
```
