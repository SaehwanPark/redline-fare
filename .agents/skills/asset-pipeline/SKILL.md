---
name: asset-pipeline
description: >-
  3D 모델(GLB), 텍스처(KTX2), 오디오(Opus/AAC), HDRI, 라디오 BGM 등 외부·자체 에셋의 추가, Blender 정규화,
  gltfpack/KTX2/오디오 일괄 압축, assets-manifest.json 및 ASSETS_LICENSE.md·크레딧 갱신, 번들 용량 점검 시 사용한다.
  OSM 도로 그래프 변환은 city-data-pack을, 쉐이더·드로우 콜·오디오 보이스 코드는 render-perf-budget을 사용한다.
---

# Asset Pipeline & Licensing

외부 무료 에셋이 "에셋 플립"처럼 이질적으로 보이지 않게 정규화하고, 웹 전송·VRAM 예산과 라이선스 분리를 자동으로 지킨다.

**Phase 63~77** · [av-direction](../av-direction/SKILL.md)과 [공통 기준](../../../docs/av-direction.md#criteria)이 아래 일반 절차보다 우선한다. [차량별 제작표](../../../docs/av-production.md)에 따라 Blender 독립 원본과 고해상도 재질·음원을 먼저 보존한다. 아래 해상도와 패킹·용량 기준은 배포용이다. 원본의 선제 축소와 예산 측정은 77까지 미룬다.

## SSOT 참조

- 에셋 소스·정규화·압축·라이선스·로딩 예산: [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §4, §5
- 에셋 플립 리스크 대응: [`docs/roadmap.md`](../../../docs/roadmap.md) §3

## 필수 불변식

- **라이선스 분리:** 루트 `LICENSE`는 **코드 전용(MIT)**, `ASSETS_LICENSE.md`는 **에셋 전용(CC0/CC-BY/ODbL)**으로 분리한다. 라이선스가 불명확하거나 상업/재배포 제한이 있는 에셋은 절대 포함하지 않는다.
- **단일 출처 매니페스트:** 모든 외부/생성 에셋(OSM 데이터 포함)은 `assets-manifest.json`에 등록한다(필수 항목: 파일 경로, 용도, 출처 URL, 원작자, 라이선스, 변형 여부, 지연 로딩 여부). `ASSETS_LICENSE.md`와 인게임 `[Credits / Licenses]` 모달 데이터는 이 매니페스트에서 생성하며 손으로 이중 관리하지 않는다.
- **Blender 정규화 규칙:** 모든 외부 3D 모델은 미터 단위 스케일(승용차 전장 ~4.5m), 통일된 전방 축, 바퀴 피벗 정렬, 512~1024px 텍스처(또는 팔레트 아틀라스)로 정규화한다.
- **압축 포맷:**
  - 3D GLB → `gltfpack` (Meshopt)
  - 텍스처 → **KTX2** (Basis Universal)
  - 효과음 → **Opus**(`.webm`/`.ogg`) 또는 **AAC**(`.m4a`)
- **웹 배포 용량 예산:** 초기 타이틀 진입 번들 **15~20MB 이하**, 최종 ZIP 패키지 **50MB 이하**. 라디오 BGM과 후반부 차량은 지연 로딩으로 분리한다.

## 작업 순서

1. 라이선스(CC0/CC-BY/ODbL)와 출처 메타데이터를 먼저 확인하고 `assets-manifest.json`에 등록한다.
2. 정규화(스케일·전방 축·피벗·텍스처 해상도) 후 `gltfpack` / KTX2 / Opus·AAC 변환을 실행한다.
3. Python 자동화 스크립트(매니페스트 검증, `ASSETS_LICENSE.md` 생성, 용량 집계)를 사용할 때는 **`uv`**로 실행한다.
4. 아직 자동화 스크립트가 없는 경우(Phase 0 전), 먼저 최소 스키마와 생성기를 도입한 뒤 에셋을 누적하고 `AGENTS.md` 명령어 섹션을 갱신한다.

## 완료 확인

- 모든 신규/변경 에셋 파일이 `assets-manifest.json`에 1:1 매핑되어 있고 누락·고아 항목이 없다.
- `ASSETS_LICENSE.md`가 최신 매니페스트와 일치하며, `LICENSE`(MIT)와 섞이지 않았다.
- 초기 번들 ≤20MB, 최종 ZIP ≤50MB 예산을 초과하지 않았다(또는 초과 시 지연 로딩 분리가 반영되었다).
