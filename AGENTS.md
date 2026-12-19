# AGENTS.md — Philly Fare (`redline-fare`)

웹 브라우저용 2×2km 압축 필라델피아 오픈월드 심케이드 라이드셰어 드라이빙 게임(Three.js + Rapier WASM). 현재 저장소는 초기 기획 문서 단계(Phase 0 스캐폴딩 전)다.

## SSOT 문서

작업 전 관련 문서 섹션만 먼저 읽는다.

- 기획·주행 감각·승객 루프·월드 설계: [`docs/project-proposal.md`](docs/project-proposal.md)
- 마일스톤·Pass Gate·Feature Freeze: [`docs/roadmap.md`](docs/roadmap.md)
- 기술 스택·최적화 예산·에셋 파이프라인: [`docs/technological-considerations.md`](docs/technological-considerations.md)

## 핵심 불변식

- **스택 고정:** Vite + TypeScript(`strict`) + Three.js(`WebGPURenderer` + WebGL2 폴백, TSL) + 싱글스레드 Rapier WASM(itch.io iframe의 COOP/COEP 제약 회피) + 분리형 DOM HUD + Web Audio API.
- **모듈 경계:** `Physics`, `Traffic`, `Navigation`, `Audio`, `Renderer`, `HUD` 간 직접 import 금지. 경량 이벤트 버스 또는 읽기 전용 스냅샷으로만 통신하고, 도시 데이터는 City Data Pack으로 분리한다.
- **런타임 예산:** 120Hz 고정 타임스텝 + 보간, 메인 루프 제로 할당, 드로우 콜 ≤100, 초기 로딩 ≤20MB, 최종 ZIP ≤50MB.
- **스코프 가드:** 현재 Phase의 Pass Gate를 통과한 뒤 다음 단계로 진행한다. Phase 3 종료 시점부터 v1.0까지 Feature Freeze.
- **기본 규칙:** 들여쓰기 **2스페이스**. 코드베이스·런타임 행동 변화가 없는 문서/설정 작업에서는 테스트·CI를 실행하지 않고 `CHANGELOG.md` 버전도 올리지 않는다.

## 명령어

Phase 0 스캐폴딩 전이라 빌드·린트·포맷·테스트 명령어가 아직 없다. `package.json`(및 Python 도구 도입 시 `pyproject.toml`)이 추가되면 이 섹션에 검증된 정확한 명령어만 기록한다.

## 조건부 문서

- 코드 설계·타입·함수형·테스트·도구·TS/Rust 규칙: [`docs/guides/engineering.md`](docs/guides/engineering.md)
- 엔드유저 UI·HUD·설정·내비게이션 UX 원칙: [`docs/guides/interface-design.md`](docs/guides/interface-design.md)

## 재사용 스킬 (`.agents/skills/`)

| 스킬 | 언제 사용하는가 |
| --- | --- |
| [`vertical-slice-ship`](.agents/skills/vertical-slice-ship/SKILL.md) | 수직 슬라이스 WIP PR, GitHub 이슈 처리·종료, 문서/체크리스트 동기화, `CHANGELOG.md` `a.b.c` 버전 갱신 |
| [`simcade-physics-tuning`](.agents/skills/simcade-physics-tuning/SKILL.md) | 차량 물리, 하중 이동, 타이어 그립, 구동계, 입력 어시스트, 노면 마찰, 자동 정차, 디버그 튜닝 UI |
| [`traffic-nav-system`](.agents/skills/traffic-nav-system/SKILL.md) | 공유 도로/차선 그래프, 동적 A* 내비게이션, IDM 교통 AI, 랜덤 트러블, 승객 호출·정산 루프 |
| [`city-data-pack`](.agents/skills/city-data-pack/SKILL.md) | City Data Pack 스키마, 200m 청크 분할, OSM GeoJSON → 도로 그래프 오프라인 변환 |
| [`asset-pipeline`](.agents/skills/asset-pipeline/SKILL.md) | 3D/텍스처/오디오 정규화, `gltfpack`/KTX2/Opus 압축, `assets-manifest.json`, `ASSETS_LICENSE.md`, 용량 예산 |
| [`render-perf-budget`](.agents/skills/render-perf-budget/SKILL.md) | WebGPU/TSL 최적화, 그림자/라이트 풀/인테리어 매핑, DRS, 오디오 가상화, 제로 할당, itch.io 호환성 |
| [`phase-gate-audit`](.agents/skills/phase-gate-audit/SKILL.md) | 모듈 경계 위반, 코드·테스트 부채/리팩토링, Phase Pass Gate·Feature Freeze 감사 |
