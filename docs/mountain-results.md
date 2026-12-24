# 하루나산 단계별 검증

## 41A · 1.55.1 · [#173](https://github.com/SaehwanPark/redline-fare/pull/188)

`node --import tsx dev/mountain/check.ts` · 순정 Civic Sport, 41001, 120Hz · 시험로 정·역 결승 2,825·3,179틱, 기록 17.342·19.646초, 결승 뒤 90.51·59.76m에서 감속 후 재시작. `node --import tsx dev/competition/references.ts --gp-civic` · GP 27,498틱과 입력·고스트 일치. `npx vitest run tests/{open-track,circuit-time,circuit-practice,corner-guide,legend-storage}.test.ts` · 18건 통과.
