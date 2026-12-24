# 하루나산 단계별 검증

## 41A · 1.55.1 · [#173](https://github.com/SaehwanPark/redline-fare/pull/188)

`node --import tsx dev/mountain/check.ts` · 순정 Civic Sport, 41001, 120Hz · 시험로 정·역 결승 2,825·3,179틱, 기록 17.342·19.646초, 결승 뒤 90.51·59.76m에서 감속 후 재시작. `node --import tsx dev/competition/references.ts --gp-civic` · GP 27,498틱과 입력·고스트 일치. `npx vitest run tests/{open-track,circuit-time,circuit-practice,corner-guide,legend-storage}.test.ts` · 18건 통과.

## 42A · 1.56.0 · [#174](https://github.com/SaehwanPark/redline-fare/pull/189)

[고정 표본과 기준점](haruna.md) · `uv run tools/haruna/build.py` 및 `node --import tsx dev/mountain/road.ts` · 양방향 3,235단면, 가까운 굽이 21.76·22.95m, 중앙선·벽 감속(105틱)·지름길·복귀 통과. `node --import tsx dev/mountain/check.ts --haruna` · Civic 41001 양방향 496.205·501.972초, 접촉·복귀 0. `npm run build` 후 `node --import tsx dev/mountain/browser.ts`와 `--gl` · Chrome 한글 800×500 양방향 진입·키보드·복귀 통과.
