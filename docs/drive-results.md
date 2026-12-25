# 운전하자운전 검증 기록

[공통 기준](drive.md#criteria) · [1.67.1 기준선](haruna-candidate.md) · 각 항목의 직전 통과본과 별도로 비교한다. macOS arm64, Node 26.15.1, pnpm 12.30.1.

## 51A · #203 · 1.68.0

57b5613에서 삭제 상태였던 package.json은 48e15ef의 원본을 복원했다. pnpm install --frozen-lockfile 후 `pnpm exec vitest run tests/battle* tests/circuit-decks* tests/mountain-{pass,rivals}*` 92건 통과. tests/battle-pass.test.ts의 무작위성 없는 120Hz 상태열은 실제 GP·하루나 양방향의 마지막 150m부터 140m를 사용한다. 두 역할에서 4m 초과 120틱 유지 후 250틱 단독 이탈 시 기존 6건 모두 인정이 사라졌다. 수정 뒤 48조건을 두 번씩 재생해 양측 거리·접촉·노면·결승·판정이 일치하고 540틱 후행 선착이 유지됐다. 접촉·이탈 중 시도와 단순 겹침은 교대, 완전 분리 후 재추월은 승리, 실격은 우선했다. 후속 대기는 tests/battle.test.ts에서 별도로 확인했다.
