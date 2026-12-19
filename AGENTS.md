# AGENTS.md — Philly Fare (`redline-fare`)

웹 브라우저용 2×2km 압축 필라델피아 오픈월드 심케이드 라이드셰어 드라이빙 게임(Three.js + Rapier WASM). 현재 저장소는 **Phase 3 구현 완료 (`v0.4.0`, Feature Freeze)** 단계로 2×2km 필라델피아 4대 구역·6종 랜드마크·200m 청크·8종 차량/성장·4단계 시간대 순환·헤드리스 소크 스위프 및 MCP 9종 서버가 구현되어 있다. **v1.0까지 신규 기능 추가 금지.** Phase 4 진입 판정은 보류 중이다. [로드맵](docs/roadmap.md)에서 기존 실행 결과와 검증 보완안을 구분한다.

## SSOT 문서

작업 전 관련 문서 섹션만 먼저 읽는다.

- 기획·주행 감각·승객 루프·월드 설계: [`docs/project-proposal.md`](docs/project-proposal.md)
- 마일스톤·Pass Gate·Feature Freeze: [`docs/roadmap.md`](docs/roadmap.md)
- 기술 스택·최적화 예산·에셋 파이프라인: [`docs/technological-considerations.md`](docs/technological-considerations.md)
- 차량·튜닝은 제안서 §7의 순정값과 체감 가설을 구분한다. 시각 품질은 §5.3의 필라델피아 실경과 §8.1의 게임 화면을 참고하고, 속도감은 §3.4의 주행 영상과 사람 주행으로 확인한다.

## 핵심 불변식

- **스택 고정:** Vite + TypeScript(`strict`) + Three.js(`WebGPURenderer` + WebGL2 폴백, TSL) + 싱글스레드 Rapier WASM(itch.io iframe의 COOP/COEP 제약 회피) + 분리형 DOM HUD + Web Audio API.
- **모듈 경계:** `Physics`, `Traffic`, `Navigation`, `Audio`, `Renderer`, `HUD` 간 직접 import 금지. 경량 이벤트 버스 또는 읽기 전용 스냅샷으로만 통신하고, 도시 데이터는 City Data Pack으로 분리한다.
- **런타임 예산:** 120Hz 고정 타임스텝 + 보간, 메인 루프 제로 할당, 드로우 콜 ≤100, 초기 로딩 ≤20MB, 최종 ZIP ≤50MB.
- **AI 테스트 플레이(개발 전용):** 시뮬레이션 코어는 DOM·렌더·오디오 없이 헤드리스(Node + MCP `stdio`)로 실행 가능하게 경계를 유지하고, MCP/브라우저 브리지는 프로덕션 번들·모듈 의존에서 완전히 분리한다. AI 자동 플레이는 회귀·교착·밸런스 검증에 적극 활용하되, 최종 '손맛'·재미 판정은 사람 주행과 병행한다.
- **스코프 가드:** 현재 Phase의 Pass Gate를 통과한 뒤 다음 단계로 진행한다. Phase 3 종료 시점부터 v1.0까지 Feature Freeze.
- **기본 규칙:** 들여쓰기 **2스페이스**. 코드베이스·런타임 행동 변화가 없는 문서/설정 작업에서는 테스트·CI를 실행하지 않고 `CHANGELOG.md` 버전도 올리지 않는다.

## 명령어

패키지 관리자: **`npm`** (`package-lock.json` 고정).

- `npm run dev` — Vite 개발 서버 실행
- `npm run build` — `typecheck` + 프로덕션 `vite build` + 모듈 경계/번들 격리 검사(`check:boundaries`)
- `npm run typecheck` — 프로덕션(`tsconfig.json`) 및 개발/테스트(`tsconfig.dev.json`) 타입 체크
- `npm run lint` — ESLint 검사
- `npm run format` / `npm run format:check` — Prettier 포맷 / 검사
- `npm run test` — Vitest 유닛/계약 테스트 (`tests/**/*.test.ts`)
- `npm run check:boundaries` — 모듈 경계·개발 전용 패키지/MCP 번들 격리·COOP/COEP·초기 번들 예산(≤20MiB) 검사
- `npm run licenses:generate` — `assets-manifest.json` → `ASSETS_LICENSE.md` 생성
- `npm run headless:smoke` — Phase 0 헤드리스 120Hz 스모크 러너 (`dev/headless/smoke.ts`)
- `npm run playtest` — Phase 1 화이트박스 + Phase 2 미니 시티 AI 테스트 플레이어 스위프 (`dev/headless/playtest.ts`, `--phase=1|2|all`)
- `npm run soak` — Phase 3 필라델피아 2×2km 구역·시간대 16개 표본(8차종 분산)·청크(3×3)·모의 경제·트레이드오프 검사 (`dev/headless/soak.ts`)
- `npm run mcp:server` — 개발 전용 `stdio` MCP 서버 기동 (`dev/mcp/server.ts`)
- `npm run verify` — `format:check` + `lint` + `typecheck` + `test` + `build` 일괄 검증
- `cd tools/osm-pipeline && uv run --no-sync python generate_source_geojson.py && uv run --no-sync python convert_osm.py` — 오프라인 OSM GeoJSON → `src/data/generated/philly-pack.json` 재생성 (`uv` 관리)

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
| [`render-perf-budget`](.agents/skills/render-perf-budget/SKILL.md) | 실경·게임 화면 비교, 속도감·카메라, WebGPU/TSL 최적화, 그림자/라이트 풀/인테리어 매핑, DRS, 오디오 가상화, 제로 할당, itch.io 호환성 |
| [`ai-playtest`](.agents/skills/ai-playtest/SKILL.md) | 헤드리스 시뮬레이션/MCP·개발용 브라우저 브리지 기반 AI 자동 주행, 회귀·교착·밸런스·도달성 플레이테스트 |
| [`phase-gate-audit`](.agents/skills/phase-gate-audit/SKILL.md) | 모듈 경계 위반, 코드·테스트 부채/리팩토링, Phase Pass Gate·Feature Freeze 감사 |
