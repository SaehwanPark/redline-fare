# Philly Fare (`redline-fare`)

웹 브라우저에서 즐기는 **2×2km 압축 필라델피아 오픈월드 심케이드(Simcade) 라이드셰어 드라이빙 게임**입니다. *Forza*–*Gran Turismo*–*NFS: Porsche Unleashed* 사이의 묵직한 주행 감각과 실제 대도시 기반의 라이드셰어 루프를 Three.js + Rapier WASM으로 구현하는 1인 개발 오픈소스 프로젝트입니다.

> **현재 상태 (`v0.4.0`, Feature Freeze):** Phase 0~3(화이트박스 트랙, 4×4 미니 시티, **2×2km 압축 필라델피아 4대 구역·6종 랜드마크·200m 청크·8종 차량/성장·성능 대 승차감 튜닝·4단계 시간대 순환·랜덤 트러블·전 구역 소크 스위프** + 개발 전용 헤드리스 MCP 9종 서버) 로컬 구현 완료. 기존 소크는 16개 구역·시간대 표본과 모의 수입을 사용합니다. [Phase 4 진입 전 검증](docs/roadmap.md#phase-23-검증-보완-순서)에는 위치 보정 없는 연속 운송과 실제 정산 기반 성장이 남아 있습니다. 주관적 손맛·외부 3회 연속 호출 피드백·원격 Pages 배포 확인은 사람 검증 대기 중입니다. **v1.0까지 신규 기능 추가 동결(Feature Freeze).**

## 핵심 특징 (기획 요약)

- **심케이드 주행 물리:** 하중 이동, Wide Slip Plateau 타이어 그립, FF/FR/AWD/RR 구동계 개성, 충돌 시 차체 성능은 유지하되 승객·지갑으로 페널티를 주는 강성 정책.
- **키보드·마우스 친화적 조작:** 속도 감응형 조향, 자동 카운터스티어, `Comfort`/`Sport`/`Drift` 어시스트 모드, 마우스 스티어링·프리룩, Gamepad API 대응, 자동 커브 정차 시퀀스.
- **승객 티어별 라이드셰어 루프:** 일반/VIP(부드러운 주행), 지각 임박(ETA 단축), 스릴/심야 특수(드리프트·위험 배율)로 안전 운전과 위험 운전의 재미를 분리.
- **압축 필라델피아 2×2km & 동적 도시:** 센터 시티/브로드 스트리트, 파크웨이/켈리 드라이브, 올드 시티/사우스 필리, I-676/I-76 일부 등 4대 구역과 자갈길(`cobblestone`)·트롤리 선로(`trolley_rail`) 노면 물리, 시간대별 교통 AI 및 랜덤 트러블·스마트 우회.

## 예정 기술 스택 및 핵심 불변식

- **스택:** Vite + TypeScript(`strict`) + Three.js(`WebGPURenderer` + WebGL2 폴백, TSL) + 싱글스레드 Rapier WASM + 분리형 DOM HUD + Web Audio API
- **구조 원칙:** `Physics`, `Traffic`, `Navigation`, `Audio`, `Renderer`, `HUD` 모듈 간 직접 참조 금지(이벤트 버스·읽기 전용 스냅샷 통신), 도시 데이터는 City Data Pack으로 분리
- **예산 목표:** 120Hz 고정 타임스텝 + 보간, 메인 루프 제로 할당, 드로우 콜 ≤100, 초기 로딩 ≤20MB, 최종 ZIP ≤50MB (itch.io iframe 호환)
- **검증 전략:** 개발 전용 헤드리스 시뮬레이션·MCP 서버로 AI 테스트 플레이를 수행해 물리 이상·교착·밸런스를 선검증하고(프로덕션 번들 제외), 최종 주행감·재미는 사람 플레이테스트로 확정

## 로드맵 개요

1. **Phase 0:** 엔진 스캐폴딩, 120Hz 루프, 헤드리스 시뮬레이션 경계, `LICENSE` / `assets-manifest.json`, GitHub Pages 자동 배포
2. **Phase 1:** 화이트박스 테스트 트랙에서 차량 물리·입력 어시스트 '손맛' 검증 + 최소 헤드리스 MCP 서버
3. **Phase 2:** 미니 시티 코어 루프(도로 그래프, 동적 A*, IDM 교통 AI, 자동 정차, 승객 티어 3종) + MCP 시나리오 자동 검증
4. **Phase 3:** 필라델피아 2×2km 압축 맵·차량 8종·시간대·랜덤 트러블·전 구역 소크 스위프 (**Feature Freeze**)
5. **Phase 4:** 필라델피아 실경·게임 화면 비교, 속도감과 시야 검증, 시청각 폴리싱·에셋 압축·실브라우저 성능 최적화
6. **Phase 5:** 라이브 타이틀·설정·라이선스 모달·AI 회귀 스위트·브라우저/itch.io QA 및 v1.0 런칭

## 문서 안내

- [docs/project-proposal.md](docs/project-proposal.md) — 기획 비전, 승객 루프, 물리·조작, 필라델피아 월드, 교통·내비게이션, 벤치마크
- [docs/roadmap.md](docs/roadmap.md) — 6단계 마일스톤, Pass Gate, AI 협업 전략, 리스크 대응
- [docs/technological-considerations.md](docs/technological-considerations.md) — 기술 스택, 공유 그래프/AI 구조, 렌더링·오디오 최적화, 에셋 파이프라인, itch.io 기준
- [docs/guides/engineering.md](docs/guides/engineering.md) — 코드·타입·함수형·테스트·도구·TS/Rust 기준
- [docs/guides/interface-design.md](docs/guides/interface-design.md) — 엔드유저 UI·HUD·내비게이션 UX 원칙
- [AGENTS.md](AGENTS.md) — AI 에이전트 작업 진입점 및 `.agents/skills/` 재사용 스킬 목록

## 로컬 실행

```bash
npm install
npm run dev        # Vite 개발 서버 (기본: 2×2km 필라델피아, ?track=mini_city | ?track=whitebox)
npm run verify     # format:check + lint + typecheck + vitest + vite build + check:boundaries
npm run playtest   # Phase 1(8차종×3모드 포함) + Phase 2 AI 헤드리스 시나리오 스위프
npm run soak       # Phase 3 필라델피아 2×2km 전 구역·청크·트레이드오프·경제 소크 스위프
npm run mcp:server # 개발 전용 stdio MCP 서버 (도구 9종, scene: philly | mini_city | whitebox)
```

## 배포 및 라이선스 계획

- **배포:** GitHub Pages 자동 배포(개발 중 검증) 및 itch.io 무료 배포(완성본)
- **라이선스:** 소스 코드는 **MIT** (`LICENSE`), 외부 에셋은 **CC0 / CC-BY / ODbL** (`ASSETS_LICENSE.md`, `assets-manifest.json` 기반 자동 생성)로 분리할 예정입니다.
