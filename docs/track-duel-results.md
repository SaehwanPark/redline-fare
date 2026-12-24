# 추격전과 주행 안내, 사운드 검증

[단계별 기준](track-duel.md) · [주행 안내](circuit-driving.md) · [비교 기준](competition-release.md)

1.47.1 ZIP의 SHA-256은 `7e62d5cd903e564c699e54ff0d9cb4ffd20a35a36a987ff67374aa172b04be83`이다. ZIP의 73개 파일과 기존 빌드를 대조했다. 이 문서의 실행 환경은 Apple M3 Max, Chrome 159.0.8154.113과 Node.js 26.15.1이다. 자동 주행과 사람이 직접 운전한 평가는 구분한다.

<a id="finish"></a>

## 34 · 1.48.0 결승 판정

[소스](../src/shared/circuit/battle.ts) · [경계 검사](../tests/battle.test.ts) · [실행 기록](data/competition/duel-finish.json.gz)

첫 차의 결승 통과 틱 사이에서 두 차의 간격을 보간한다. 추월 후 차체 전체를 연속 120틱 앞세우면 유효하고, 이후 간격이 좁혀져도 선두를 내주기 전까지 유지한다. 접촉이나 이탈 시에는 상대 뒤로 완전히 빠져야 다시 인정한다. 결승 직전에는 후행이 먼저 통과하는 순간 두 차체가 완전히 분리되면 인정한다. 먼저 완주한 차가 지나간 뒤의 움직임은 추월 판정에서 제외한다.

- 두 규칙에서 재역전과 재추월, 접촉·이탈·재시도, 통과 틱의 25·50·75% 지점에서 겹침·경계·완전 분리, 동시 도착, 동시 실격과 재경기를 확인했다. Breakaway 판정에는 출발 시차를 포함한 종료선 통과 차이 359.999·360·360.001틱을 넣었다. 360틱부터 선행 승리다.
- 먼저 완주한 차는 자동 주행으로 결승선을 벗어난다. 반대편은 직전 30초간 0.5m 이상 전진하면 계속 달릴 수 있다. 정차 후 재출발을 다섯 번 반복해도 시간 초과 없이 끝났고 양쪽 역할 모두 정차가 3,600틱에 도달하면 기권으로 기록했다. 일시정지는 주행 틱에 포함되지 않는다.
- 세 코스의 S1에서 순정 전륜 소형차 Sport, 시드 71로 두 역할과 두 규칙을 검사했다. 18회의 주행과 120Hz 입력 재생에서 추월 성립과 종료 틱, 게이트 통과와 승패가 같았다. 매번 두 차가 모두 결승선을 통과했다. 아래는 플레이어가 후행으로 앞차를 추월한 경우다.

| 코스 | 유효 추월 틱 | 후행 완주 틱 | 선행 완주와 판정 틱 |
| --- | ---: | ---: | ---: |
| GP | 3,244 | 9,041 | 9,574 |
| 북쪽 | 2,943 | 31,240 | 33,403 |
| 남쪽 | 3,419 | 11,466 | 12,163 |

별도의 GP S2에서 ID.R 두 대로 820,250틱을 달려 접촉 없이 100회 교대했다. 101라운드까지 매번 선행 164.99668kWh와 후행 165kWh로 시작했다. Chrome 기본 경로와 WebGL2에서 한영·키보드·패드·마우스 12조합의 선택, 조작 인계, 일시정지, 재개, 기권, 재대결과 메뉴 복귀도 확인했다.

게임 코드 `7e1959d`에서 `npm run verify`의 404개 검사와 모듈 경계 검사를 통과했다. 아래 재현 절차는 해당 시점의 게임 코드에 적용한다. 기존 실행 기록은 마지막 명령에서 경로를 생략해 확인한다.

```bash
export REDLINE_VIEWS_DIR=artifacts/duel/34/evidence
node --import tsx dev/competition/battle-moves.ts
node --import tsx dev/competition/battles.ts gp 1 0 71 --swaps
node --import tsx dev/competition/battle-ui.ts
node scripts/duel-finish.mjs "$REDLINE_VIEWS_DIR"
```

<a id="roster"></a>

## 35 · 1.49.0 상대 사양과 난이도

[편성](../src/data/duel.ts) · [40경기와 재생](../dev/duel/roster.ts) · [실행 기록](data/competition/duel-roster.json.gz) · [메뉴](circuit-driving.md#배틀)

게임 코드 `c20447e`에서 GP S2와 네 난이도, 양 역할로 다섯 편성을 대조했다. 시드 71, 무작위는 14625다. 동일 사양은 Comfort와 부품 1·2·1·0인 전륜 소형차를 두 대에, 동급은 순정 Sport를 두 대에 적용했다. 직접 선택은 같은 전륜 소형차와 부품 2·0·2·1의 Parkway GT, 고정 사양 V4 Sprint와 Electric Prototype이다. 무작위는 V4 Sprint와 순정 Parkway GT다. 부품은 서스펜션·터보·타이어·브레이크 순서다.

- 372,190틱의 입력과 재생에서 80대가 모두 완주했다. 36회 교대와 후행 승리 4건에서 위치·속도·접촉 해시와 통과 틱이 일치했다. 첫 역할과 상관없이 재대결에서 차종과 부품이 유지됐다. 별도 계약 검사에서 세 코스 × 13대 × 네 난이도의 동급 상대가 레이스와 일치했다.
- 개발 중 Pro의 무작위 조합에서 2,742틱에 한 차가 중앙으로 복귀하며 접촉했다. 두 차의 중심 순서가 바뀐 뒤에도 반길이 합 4.879m와 추가 여유 1.5m까지 병렬 주행을 유지하도록 조정했다. 배틀에서만 적용한다. 다시 달린 40경기에서 접촉은 없었다. 추월 판정은 반길이 합만 사용한다.
- 순정 소형차의 세 코스 18건을 다시 대조했다. GP·북쪽·남쪽에서 플레이어가 후행으로 추월할 때 마지막 차가 결승선을 통과한 틱은 9,565·33,383·12,130이었다. 라이벌 5명의 양 역할에서 패배·승리·재도전 30건의 지정 사양과 스타일, 해금, 저장용 결과를 확인했다.
- 800×500 Chrome 두 경로의 한영·세 입력 12건에서 기본값, 편성, 재대결과 솔로 복귀를 확인했다. 이전 저장의 바이트가 같고 쓰기가 거부된 상태에서도 플레이했다. 한글 선택지는 Chrome의 문자 입력을 이용했다. 포맷·린트·타입과 409개 검사, 12.57MiB 빌드의 모듈 경계 검사를 통과했다.

```bash
export REDLINE_VIEWS_DIR=artifacts/duel/35/evidence
node --import tsx dev/duel/roster.ts
node --import tsx dev/competition/battle-moves.ts
node --import tsx dev/competition/rivals.ts 71
node --import tsx dev/competition/battle-ui.ts
node scripts/duel-roster.mjs "$REDLINE_VIEWS_DIR"
```
