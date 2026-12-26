# 하루나산 단계별 검증

## 41A · 1.55.1 · [#173](https://github.com/SaehwanPark/drive-lets-drive/pull/188)

`node --import tsx dev/mountain/check.ts` · 순정 Civic Sport, 41001, 120Hz · 시험로 정·역 결승 2,825·3,179틱, 기록 17.342·19.646초, 결승 뒤 90.51·59.76m에서 감속 후 재시작. `node --import tsx dev/competition/references.ts --gp-civic` · GP 27,498틱과 입력·고스트 일치. `npx vitest run tests/{open-track,circuit-time,circuit-practice,corner-guide,legend-storage}.test.ts` · 18건 통과.

## 42A · 1.56.0 · [#174](https://github.com/SaehwanPark/drive-lets-drive/pull/189)

[고정 표본과 기준점](haruna.md) · `uv run tools/haruna/build.py` 및 `node --import tsx dev/mountain/road.ts` · 양방향 3,235단면, 가까운 굽이 21.76·22.95m, 중앙선·벽 감속(105틱)·지름길·복귀 통과. `node --import tsx dev/mountain/check.ts --haruna` · Civic 41001 양방향 496.205·501.972초, 접촉·복귀 0. `npm run build` 후 `node --import tsx dev/mountain/browser.ts`와 `--gl` · Chrome 한글 800×500 양방향 진입·키보드·복귀 통과.

## 42B · 1.57.0 · [#175](https://github.com/SaehwanPark/drive-lets-drive/pull/190)

`node --import tsx dev/mountain/practice.ts` · Chrome Civic 41001, 다운힐 고속 진입 106.227km/h·업힐 연속 헤어핀 94.931km/h, 재시작 후 네 바퀴와 첫 안내 일치. 60,592틱 직후 재접속 시 고스트 누락을 임시 사본으로 수정하고 496.205초 고스트를 두 번 복원. `npx vitest run tests/{mountain-record,circuit-ghost,circuit-practice,legend-storage}.test.ts` · 저장·재생 10건 통과.

## 43A · 1.58.0 · [#176](https://github.com/SaehwanPark/drive-lets-drive/pull/191)

`node --import tsx dev/mountain/pace.ts` · 41001 Pro 4/4 유효 완주, 이탈·접촉 0, [지정 헤어핀](haruna.md) 안내 대비 최저 속도 차 0.70km/h 미만. `node --import tsx dev/mountain/advice.ts` 및 `npx vitest run tests/{mountain-pace,corner-guide,open-track}.test.ts` · Chrome N 전환과 계약 9건 통과.

## 44A · 1.58.1 · [#177](https://github.com/SaehwanPark/drive-lets-drive/pull/192)

`node --import tsx dev/mountain/passing.ts` · 41001 양방향 4/4, 좁은 진입은 8.95·10.52m 뒤에서 대기, 직선은 11.84·12.03m 앞에서 유효 추월, 접촉·관통·교착 0. `npx vitest run tests/{mountain-pass,circuit-field,battle}.test.ts` · 33건 통과.

## 44B · 1.59.0 · [#178](https://github.com/SaehwanPark/drive-lets-drive/pull/193)

`npx vitest run tests/{battle,circuit-field,mountain-pass}.test.ts` · 36건 통과. `node --import tsx dev/mountain/round.ts` · 41001 양쪽 완주·교대 2/2, 다운힐 전체 Civic 동차 후행 60,029틱과 업힐 복합 코너 Civic 선행 대 Fairmount Turbo 9,728틱. 업힐 출발선 간격 117.144틱을 확인해 두 차 투입 간격 120틱과 물리적 통과 시차를 분리해 검사했다. `npm run build` 후 `node --import tsx dev/mountain/duel.ts` · Chrome 한국어 기본·영어 WebGL2 800×500 선택·조작·기권·재대결·실격·저장 격리 2/2.

## 45A · 1.60.0 · [#179](https://github.com/SaehwanPark/drive-lets-drive/pull/194)

[GC8 사양과 비교](haruna-cars.md) · `node --import tsx dev/mountain/gc8.ts`, `limits.ts`, `pair.ts gc8`, `vehicle.ts gc8` · 41001 Pro 대 Schuylkill AWD 양쪽 완주 2/2(56,803·56,955틱), 좌우 반전 각 11틱, Chrome 가감속·접지·복귀 1/1. `npx vitest run tests/{mountain-cars,mountain-record,drivetrain,vehicle-rig,vehicle-visuals,corner-guide,presets,audio,circuit-field}.test.ts` · 26건 통과.

## 46A · 1.61.0 · [#180](https://github.com/SaehwanPark/drive-lets-drive/pull/195)

[Evolution VI 결과](haruna-cars.md) · `node --import tsx dev/mountain/evo6.ts` 직진과 헤어핀 8회, `limits.ts`·`pair.ts evo6` Pro GC8 대결 2/2(56,122·55,683틱), `vehicle.ts evo6 gc8 evo6` Chrome 3/3, `npx vitest run tests/{mountain-cars,mountain-ayc,mountain-record,drivetrain}.test.ts` 12건 통과.

## 47A · 1.62.0 · [#181](https://github.com/SaehwanPark/drive-lets-drive/pull/196)

[R32 결과](haruna-cars.md) · `node --import tsx dev/mountain/r32.ts` 저접지·제동·차폭 통과, `pair.ts r32` Evo VI와 양방향 2/2(57,310·57,013틱), `vehicle.ts r32` Chrome 1/1, `limits.ts` 3대. `npx vitest run tests/{mountain-cars,mountain-center,mountain-ayc,mountain-pass,drivetrain,vehicle-rig}.test.ts` 18건, `node --import tsx dev/competition/references.ts --gp-civic` 기존 GP Civic 27,498틱 일치.

## 47B · 1.63.0 · [#182](https://github.com/SaehwanPark/drive-lets-drive/pull/197)

[AE86 비교](haruna-cars.md) · `node --import tsx dev/mountain/ae86.ts` 헤어핀 6회·경사 2회, `pair.ts ae86` Pro R32 대결 2/2(60,637·60,958틱), `vehicle.ts ae86` Chrome 1/1, `npx vitest run tests/{mountain-cars,drivetrain,battle}.test.ts` 44건 통과.

## 47C · 1.64.0 · [#183](https://github.com/SaehwanPark/drive-lets-drive/pull/198)

[NSX 비교](haruna-cars.md) · `node --import tsx dev/mountain/nsx.ts` 정지·가감속·좌우 복귀와 기존 3대 일치, `pair.ts nsx` Pro AE86 대결 2/2(60,682·61,014틱), `vehicle.ts nsx` Chrome 선택 13/13, `npx vitest run tests/{mountain-cars,vehicle-rig,vehicle-visuals,drivetrain,suspension,upgrades-progression}.test.ts` 36건 통과.

## 48A · 1.65.0 · [#184](https://github.com/SaehwanPark/drive-lets-drive/pull/199)

[왕복 절차](haruna.md) · `npx vitest run tests/{mountain-trip,mountain-record}.test.ts` 10건, `node --import tsx dev/mountain/trip.ts` Chrome Civic 1회와 `--en` 인계 통과. 59,141.72924 + 59,884.37662 = 119,026.10586틱, 표시 16:31.884 일치.

## 48B · 1.66.0 · [#185](https://github.com/SaehwanPark/drive-lets-drive/pull/200)

[라이벌 종합전](haruna.md) · `npx vitest run tests/{mountain-rivals,battle,mountain-record}.test.ts` 37건과 81/81 조합, `node --import tsx dev/mountain/rivals.ts` GC8·Evo VI 4/4 완주 및 2구간 후 복원, `duel.ts` 일반 배틀 2/2와 `--rival` 저장 실패·실격·기권 통과.

## 49A · 1.67.0 · [#186](https://github.com/SaehwanPark/drive-lets-drive/pull/201)

[경관과 등화](haruna.md) · `node --import tsx dev/mountain/scenery.ts` 42A 양방향 일치, `node --import tsx dev/mountain/forest.ts` 주간 정상·심야 헤어핀 2/2, 구역 전환·제동·상대 위치와 재시작 통과. `--gl` 심야 전환 차이 0픽셀. `npx vitest run tests/{audio,circuit-camera,circuit-reflection,circuit-regions,circuit-terrain,vehicle-visuals,mountain-pass}.test.ts` 15건 통과. 첫 CI의 절차 생성 출처 검사에서 도로변과 건물 2개가 누락됐다. 등화까지 3개를 등록하고 `npm run licenses:generate`와 `npx vitest run tests/procedural-credits.test.ts` 2건으로 확인했다.

## 50A · 1.67.1 · [#187](https://github.com/SaehwanPark/drive-lets-drive/pull/202)

[통합 후보와 재현 절차](haruna-candidate.md) · 게임 소스 `7b4e69c` · `node --import tsx dev/mountain/audit.ts` · 필수 4/4 통과. 양쪽 2대씩 완주, 고스트 복원·GP 기록·도심 진입 일치. 1440×900 각 60초의 p95/p99는 WebGPU 16.8/16.8ms, WebGL2 16.7/16.8ms, 출발선 이후 최대 82·81콜. ZIP 9,140,974바이트.
