---
name: render-perf-budget
description: >-
  Three.js WebGPURenderer/WebGL2 폴백·TSL 쉐이더, 드로우 콜 압축, 그림자·라이트 풀·인테리어 매핑·DRS,
  오디오 보이스 가상화·타이어/엔진 사운드, 메인 루프 제로 할당, Web Worker 분리, itch.io iframe 호환성 작업 시 사용한다.
  물리 튜닝은 simcade-physics-tuning을, 에셋 파일 압축·라이선스는 asset-pipeline을 사용한다.
---

# Rendering, Audio & Runtime Budget

내장 GPU 노트북 브라우저에서도 혼잡 시간대 60fps(또는 DRS 하 안정 프레임)와 AA급 체감 비주얼·오디오, itch.io iframe 호환성을 동시에 유지한다.

## SSOT 참조

- 기술 스택·시뮬레이션·워커 배치: [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §1
- Perceptual Cheating·오디오·DRS: [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §3
- itch.io 배포·호환성: [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §5
- HUD/UI 시각 기준: [`docs/guides/interface-design.md`](../../../docs/guides/interface-design.md)

## 그래픽·프레임 예산

- **드로우 콜 ≤100:** 동일 소품·NPC는 `InstancedMesh`, 형태가 다른 로우하우스·거리 소품은 `BatchedMesh`로 통합한다.
- **그림자 제한:** 실시간 Shadow Caster는 플레이어 차량과 반경 40~50m 핵심 구조물에만 건다. 모든 NPC 하단은 블롭 섀도우 평면 1장으로 처리한다.
- **광원 트릭:** 가로등·NPC 전/후미등에 동적 `PointLight`를 붙이지 않는다. 노면 **Projected Light Pool(Additive Decal)** + Emissive/선택적 Bloom을 쓰고, 실시간 `SpotLight`는 플레이어 헤드라이트 1~2개만 허용한다.
- **저비용 퀄리티:** 빌딩 창문은 2삼각형 **인테리어 매핑 쉐이더**, 아스팔트는 `roughnessMap` 물웅덩이·마모 대비 + 시간대별 PMREM HDRI + 거리 안개 컬러 그레이딩으로 체급을 높인다.
- **WebGPU + 폴백:** `WebGPURenderer`와 TSL 노드 쉐이더를 기본으로 쓰되 WebGL2 폴백 경로에서 깨지지 않는지 확인한다.
- **DRS(동적 해상도 스케일링):** 프레임 타임이 16.6ms를 넘을 조짐이 있으면 3D 캔버스 `pixelRatio`만 0.8~0.85배로 낮춘다. DOM HUD는 네이티브 해상도를 유지한다.

## 오디오 예산 & 감각 피드백

- 동시 활성 `PositionalAudio` 보이스를 **12~16개**로 제한한다(가장 가까운 NPC 3~4대만 개별 할당, 나머지는 교통 밀도 연동 스테레오 앰비언스).
- **2단계 타이어 마찰음:** 그립 한계 75~95% `Scrubbing`과 한계 초과 `Skid`를 분리한다.
- **다중 레이어 엔진음:** 3~4개 RPM 루프 교차 페이드 + 스로틀 부하 연동 로우패스 필터.
- 저비용 속도감(FOV 55°→68°, 노면 마이크로 쉐이크, Near Miss 0.3초 미세 비네팅/방사형 블러)은 과도해 인지부하를 높이지 않도록 조절한다.

## 스레드·할당·itch.io 호환성

- **메인 루프 제로 할당:** 렌더/업데이트 틱에서 `new THREE.Vector3()`, 임시 배열, 클로저 생성을 금지한다.
- **Web Worker 경계:** 입력→물리→렌더 경로는 메인 스레드에 두고, **KTX2/Meshopt 디코딩·청크 메쉬 준비·거시적 교통 스케줄링**만 워커로 분리한다.
- **itch.io iframe 체크:** 싱글스레드 WASM 유지(COOP/COEP 비의존), `ESC`/외부 클릭으로 Pointer Lock 해제 시 자동 일시정지 + 유저 클릭 내 재잠금, 첫 제스처에서 오디오 컨텍스트 재개, `LocalStorage`/`IndexedDB` 자동 저장 + JSON 내보내기/불러오기.

## 검증 확인

- FPS·드로우 콜·할당량 확인이 필요할 때는 디버그 오버레이 지표와 Chrome/Firefox/Safari(macOS) 프로파일 결과를 남긴다. 코드 변화가 없는 문서 점검에서는 테스트/빌드를 돌리지 않는다.
