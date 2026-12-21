# 솔로 서킷 검증

[자료 출처와 상업 출시 검토](circuit-sources.md) · [구현 계획](https://github.com/SaehwanPark/redline-fare/pull/70). 사람의 주행감 평가는 미실시. 수치는 자동 운전과 Chrome 동작 검사 결과다.

## Phase 6 · 1.20.1

- `uv run tools/circuits/generate.py`로 재생성한다. 거리는 3D 누적 m, 좌표는 동·위·남 m, 좌우 반폭 m, 우측으로 올라가는 기울기, 양쪽 여유 폭 m, 연석·콘크리트 비트 순서다. 처음과 같은 마지막 행을 검증 후 제외한다. 구간 번호로 게이트와 복귀점을 찾는다.
- 1,633.129m, 10%·17% 직선, 최대 횡경사 16%. 200m 격자마다 같은 정점으로 노면과 벽을 분리해 생성한다. 로딩 시 미리 만들고 중심 셀 주변 3×3만 켠다. 바퀴별 평면 투영과 노면 태그를 사용한다. 서킷만 속력 보호 상한 96m/s, 도로 접선 대비 수직 −12~8m/s. 예를 들어 17% 오르막에서 수평 60m/s의 정상 수직 속도 10.2m/s는 평지 제한에 걸린다. 평지 규칙은 그대로 둔다.
- `npm run test:circuit -- --record`로 기본 시드 71, 아날로그, 기본 보조, 순정 8차종 × 3모드에서 준비 거리와 1랩을 주행했다. 24/24 통과, 최고 158.3km/h, 최대 중심 이탈 0.48m. 네 바퀴 동시 이륙 및 기존·신규 상한 개입 0. 첫 배치 후 리셋·보정 없이 매 틱 가속·제동·조향을 저장해 같은 결과로 재생했다. `artifacts/circuits/lab`에 조건별 JSON과 120Hz Float64 세 값씩을 보관한다.
- `npm run test:circuit -- --one --fault --out=artifacts/circuits/fault`는 별도 고의 이탈로 477틱에 측방 6.03m를 재현했다. `tests/circuit-terrain.test.ts`에서 RR 속도 160km/h 초과 이후 잔디·벽 접촉, 경사·뱅크 등 여섯 위치 복구와 데이터 오류 거부를 검사한다. `test:straight`와 `test:cornering` 평지 회귀 통과.
- Vite 전용 `/dev/browser/circuit.html?start=32`에서 Chrome WebGPU와 WebGL2의 W·P·R, 마우스 드래그(`&scheme=mouse_steer`) 및 가상 패드 RT·Start·Y·Back을 확인했다. 저장 키 변화 없음. 실제 패드 하드웨어 검사는 하지 않았다.
