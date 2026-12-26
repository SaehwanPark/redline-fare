---
name: phase-gate-audit
description: >-
  모듈 경계 위반, 핫 루프 할당, 타입/언어 안티패턴, 유닛테스트 비대화·리팩토링 필요성, Phase Pass Gate 및 Feature Freeze 준수 여부를
  점검하거나 PR·코드베이스를 감사할 때 사용한다. PR 생성·머지 절차는 vertical-slice-ship을 사용한다.
---

# Phase Gate Audit

*운전하자운전*의 아키텍처 불변식, 엔지니어링 품질, 로드맵 통과 기준이 코드와 문서에서 깨지지 않았는지 증거 기반으로 감사한다.

**Phase 63~77** · [av-direction](../av-direction/SKILL.md)과 [공통 기준](../../../docs/av-direction.md#criteria)이 아래 일반 절차보다 우선한다. [슬라이스별 체크](../../../docs/av-slices.md)와 Phase 종합 기준, V·S, 두 안의 독립 증거와 장면 비교를 감사한다. 63~76에는 성능 수치 미측정이나 사람 평가 부재를 차단 사유로 보고하지 않는다.

## 기준 문서

- 마일스톤 Pass Gate & Feature Freeze: [`docs/roadmap.md`](../../../docs/roadmap.md) §1, §3
- 엔지니어링·테스트·언어 규칙: [`docs/guides/engineering.md`](../../../docs/guides/engineering.md)
- 엔드유저 인터페이스 원칙: [`docs/guides/interface-design.md`](../../../docs/guides/interface-design.md)
- 런타임/번들 예산: [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §1, §3, §5

## 점검 항목

변경 범위(diff) 또는 대상 모듈에 해당하는 항목만 확인한다. (코드가 없는 문서 변경이면 문서·링크 일관성만 확인하고 테스트는 실행하지 않는다.)

1. **모듈 경계 및 데이터 분리**
   - `Physics`, `Traffic`, `Navigation`, `Audio`, `Renderer`, `HUD` 간 직접 import가 없는가? (이벤트 버스·읽기 전용 스냅샷만 허용)
   - 도시 고유 좌표·랜드마크·노면 태그가 코어 엔진에 하드코딩되지 않고 City Data Pack으로 분리되어 있는가?
   - 개발 전용 헤드리스/MCP·브라우저 테스트 브리지 코드가 코어 모듈에 역참조되거나 프로덕션 번들/최종 ZIP에 유입되지 않았는가?

2. **Phase 게이트 & 스코프 크립**
   - 구현 완료, 기존 검사 통과, 사람 평가, 추가 검증안을 구분한다. [플레이테스트 결과 해석](../ai-playtest/SKILL.md#결과-해석)에 따라 보정 없는 완주·실제 정산·조합 수를 확인한다.
   - 현재 작업이 목표 Phase의 산출물/Pass Gate에 기여하는가?
   - Phase 3 완료 후 v1.0까지라면 신규 기능 추가(Feature Freeze 위반)가 섞이지 않았는가?
   - Phase 1/2/3/4/5의 리스크 대응(싱글스레드 Rapier, 사전 예고, 교착 해제, 라이선스 분리 등)이 유지되는가?

3. **성능·핫 루프·브라우저 호환**
   - 120Hz 물리/60Hz AI 루프 내부에 `new`, 임시 배열/클로저 등 GC 유발 할당이 없는가?
   - COOP/COEP 헤더를 요구하는 멀티스레드 WASM API가 유입되지 않았는가?
   - 드로우 콜(≤100), 오디오 보이스(12~16), 초기 로딩(≤20MB), 최종 ZIP(≤50MB) 예산을 넘지 않았는가?

4. **코드·타입·테스트 건강도**
   - [`docs/guides/engineering.md`](../../../docs/guides/engineering.md)의 DDD·타입 안전·함수형 코어·2스페이스·TS/Rust 금지 패턴 위반이 없는가?
   - 지나치게 큰 함수/파일이 생기지 않았는가?
   - 유닛테스트가 함수 계약(불변식·경계값·실패 경로)에 집중하며, 중복·구현결합 테스트가 쌓였으면 리팩토링 대상을 짚었는가?

5. **UI/UX 및 문서 정합성**
   - 차고 설명과 실제 부품 효과를 대조한다. 정지 화면의 시각적 매력과 주행 중 속도감·제동 시야를 따로 판정한다.
   - HUD/설정/안내 변경 시 [`docs/guides/interface-design.md`](../../../docs/guides/interface-design.md)의 인지부하 감소·대비·복구 동선 기준을 충족하는가?
   - `docs/*.md`, `AGENTS.md`, `CHANGELOG.md`가 현재 구현과 모순되지 않는가?

## 출력 형식

심각도 순(`Blocker` / `Major` / `Minor`)으로 정리하고, 각 항목에 **파일·라인 근거**, **위반 기준**, **최소 수정 방향**을 적는다. 테스트 리팩토링 제안과 Pass Gate 미달 항목은 별도 섹션으로 요약한다.
