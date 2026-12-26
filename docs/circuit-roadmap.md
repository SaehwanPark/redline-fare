# 뉘르부르크링 솔로 서킷 확장 로드맵

[전체 로드맵](roadmap.md)에서 이어진 Phase 6~11의 **초기 계획**이다. 1.25.0에서 Phase 11을 마쳤고 구현 이슈 #71~#89는 모두 닫혔다. 아래 수치와 절차는 기획 당시의 목표다.

실제 구현과 차이는 [코스 자료와 복원 범위](circuit-sources.md), [주행 방법](circuit-driving.md), [Phase 6~10 검증](circuit-validation.md), [차량 조정과 채택 근거](circuit-tuning.md), [1.25.0 통합 검증](circuit-release.md)에서 확인한다.

첫 화면에서 면허 없이 서킷에 들어가 8차종과 부품을 자유롭게 고른다. 혼자 달리며 기록을 줄이고, 놓친 코너는 따로 연습한다. 커리어 잔액·차고·면허를 바꾸지 않는다. 교통, 운송, 경쟁 AI와 멀티플레이는 범위에서 제외한다. AI 운전자는 개발 단계의 검증에만 사용한다.

## 단계별 통과 기준

각 단계의 작업과 아래 기준을 모두 충족한 뒤 다음 단계로 넘어간다. 각 작업의 선행 항목은 직접 의존성이다. 첫 작업은 자료 조사와 합성 시험 트랙 제작으로 나눠 진행할 수 있다.

| 단계 | 플레이 가능한 결과 | 다음 단계로 넘어가는 조건 |
| --- | --- | --- |
| 6 | 경사와 뱅크가 있는 1~2km 시험 트랙 | 순정 8차종 × 3모드 24조건에서 AI가 보정 없이 완주한다. 경사·충돌 한계 시험과 기존 평지 회귀를 별도로 통과한다. |
| 7 | GP-Strecke 5.148km 자유 주행과 타임 어택 | 순정 24조건에서 유효 랩을 기록한다. Chrome 두 경로에서 무효 랩 뒤 정상 기록과 재접속을 확인한다. |
| 8 | Nordschleife 20.832km T13 플라잉 랩 | 순정 24조건을 완주하고 대표 차량으로 연속 2랩 동안 교차부 오판·충돌체 누락·계측 중단이 없다. |
| 9 | Südschleife 7.747km 역사 복원판 | 기준 연도와 불확실한 구간을 표시한다. 순정 24조건의 완주와 급경사 복구를 검증한다. |
| 10 | 세 코스 구간 연습과 개인 고스트 | 연습·고스트가 공식 세션의 기록 판정에 영향을 주지 않는다. Chrome 기본과 WebGL2에서 성능 예산을 지킨다. |
| 11 | AI 비교 주행으로 조정한 차량과 입력 | 최종 144조건에서 유효 랩을 확보한다. 사전 정의한 지표와 별도 검증 구간에서 개선을 확인하고 도심 회귀와 배포 검토를 마친다. |

## 설계 원칙

- [센터 세션](../src/center-session.ts)의 입력과 세션 제어를 공유한다. Circuit Data Pack은 도시 그래프와 분리하고 물리·렌더러·HUD가 같은 원본에서 만든 데이터를 읽는다. 모듈 간 통신은 스냅샷과 이벤트를 쓴다.
- [차량 물리](../src/physics/vehicle-rig.ts)의 바퀴별 접촉 법선을 활용한다. 고속 경사 주행에서 보호 제한이 정상 속도를 잘라내는지 계측한 뒤 변경한다. 세계 좌표의 높이가 다른 교차부는 접촉한 면과 직전 진행 구간을 함께 사용한다.
- 200m 청크와 주변 3×3 정적 충돌체 활성 범위를 유지한다. 진행 방향의 다음 청크는 미리 준비한다. 120Hz 고정 틱과 렌더 보간, 핫 루프 무할당, 단일 스레드 Rapier를 유지한다.
- [공식 코스](https://www.nuerburgring.de/info/nuerburgring/race-tracks?locale=en)와 [T13 계측 기준](https://nuerburgring.de/info/nuerburgring/records?locale=en)을 참조한다. [DGM1](https://lvermgeo.rlp.de/geodaten-geoshop/open-data)은 지형 후보로 사용하고 교량·연석·뱅킹은 따로 대조한다. [역사 지도](https://www.kuladig.de/Objektansicht/Drucken/O-84161-20140124-3#page=1)는 복원 근거 후보로 둔다. 배포 가능한 자료만 편입하고 매니페스트와 고지문에 반영한다.

## AI 테스트플레이와 주행감 최적화

### 기준선과 실패 판정

1. Phase 6부터 헤드리스로 입력을 기록한다. 커밋·팩과 물리 버전·차량·부품·모드·보조·입력 장치·시드·AI 버전·틱 수를 재현 키로 남긴다. 실제 명령과 결과 경로는 러너를 구현할 때 추가한다.
2. 기본 완주 행렬은 3코스 × 8차종 × Comfort/Sport/Drift × 순정/전 부품 2단계로 144조건이다. 각 조건에서 준비 주행 뒤 유효한 플라잉 랩을 한 번 이상 요구한다. 시드 반복과 장치별 구간 시험은 별도 집계한다.
3. 최초 배치 뒤 순간이동·리셋·시간 초과·경로 생략은 실패다. 무효 랩과 중도 실패도 분모에 남긴다. 비정상 수치·노면 관통·전복 지속·회복 불가 스핀은 재현 로그를 남기고 해결 전 통과시키지 않는다. 의도한 이탈·복구 시험은 별도 판정한다.
4. 실패를 같은 입력으로 한 번 이상 재현하고 운전자 판단·지도·차량 물리·계측 중 원인을 좁힌다. AI 경로나 목표 속도를 바꾸면 기존 차량 설정도 새 조건으로 다시 측정한다.

### 후보 선정과 재검증

| 기동 | 관찰할 값 | 조정 후보 |
| --- | --- | --- |
| 고속 직선과 강한 제동 | 도달 속도, 제동거리, 좌우 편차, 보호 제한 작동 횟수 | 공기저항, 기어비, ABS |
| 정상·압축부·뱅크 | 바퀴별 수직 하중과 접지 상실 시간, 차체 각속도 | 접촉면 계산, 감쇠, 충돌 보호 |
| 일정한 선회와 탈출 | 앞뒤 슬립각 차이, 구동륜 슬립률, 목표 회전과 실제 회전의 차이, 탈출 속도 | 타이어 곡선, 구동력 보조 |
| 키·마우스·패드 반전 | 중립 복귀 시간, 과회전, 수정 조향 횟수 | 속도별 조향과 어시스트 |

후보를 만들기 전에 기준선 반복 편차로 허용폭을 정하고 목표 지표·방향·검증용 구간과 시드를 고정한다. 예를 들어 GP 헤어핀에서 탈출 시 회전 오차 p95를 줄이는 동안 탈출 속도와 제동거리를 감시한다. 다른 코스의 미사용 코너에서 같은 개선을 확인한다.

한 번에 한 계열만 바꾼다. 같은 입력 재생으로 차체 반응을 비교한 뒤 동일 AI가 다시 달려 완주율·구간 시간·수정 조향량을 비교한다. 조건별 중앙값과 p95, 최악 사례를 함께 남긴다. 목표 개선이 반복 편차를 넘고 보호 지표가 허용폭 안이며 새로운 실패가 없을 때만 채택한다. [차종별 가설](project-proposal.md#7-차량-성장-및-튜닝-트레이드오프)을 대조하고 구동계 차이가 사라지거나 검증용 구간에서 악화된 후보는 되돌린다.

마지막으로 [드라이빙 센터](driving-center.md)의 직선·코너·조향·시험·첫 영업 흐름과 저장 호환성을 재검증한다. 보고서에 실제 실행 조건, 통과·실패·미실행, 채택·기각 근거를 남긴다. 손맛과 재미는 선택적인 사람 주행 의견으로 따로 받으며 단계 진입이나 배포를 막지 않는다.

## 구현 작업

### 1. 실측 자료와 역사 지도 사용 범위 조사

Phase 6 · [#71](https://github.com/SaehwanPark/drive-lets-drive/issues/71) · 선행 없음

GP·북쪽 코스의 OSM과 DGM1 표본을 대조하고 남쪽 코스는 1960년대 후반 후보 연도의 지도를 비교한다.

- 출처·날짜·좌표계·해상도·허용 범위·고지·재배포 조건을 자료별로 기록한다.
- 교량·뱅킹·소실 구간의 누락과 대체 제작 방법을 표시하고 명칭·로고·광고 사용 검토를 분리한다.

### 2. Circuit Data Pack과 3D 시험 트랙 생성

Phase 6 · [#72](https://github.com/SaehwanPark/drive-lets-drive/issues/72) · 선행 없음

uv 기반 오프라인 변환기로 1~2km 폐곡선을 만든다. 거리별 XYZ·좌우 폭·뱅킹·노면·경계·게이트·복구점·버전을 정의한다.

- 같은 입력으로 동일한 팩을 생성하고 비정상 수치·역순 거리·시종점 단차를 거부한다.
- 10%·17% 경사, 정상과 압축부, 뱅크, 연석, 잔디와 제동 구간을 같은 원본에서 메시와 충돌체로 출력한다.

### 3. 경사와 뱅킹에 맞춰 네 바퀴 접지와 충돌 처리

Phase 6 · [#73](https://github.com/SaehwanPark/drive-lets-drive/issues/73) · 선행 [#72](https://github.com/SaehwanPark/drive-lets-drive/issues/72)

평면 지면을 교체 가능한 충돌 지형으로 확장한다. 접촉면 기준 타이어 힘, 서스펜션, 노면 판정과 복구 자세를 계산한다.

- 68m/s 상한과 수직 -12~8m/s 제한의 영향을 계측하고 정상 경사 주행과 충돌 튐을 구별한다.
- 정상·압축·뱅크·청크 경계에서 관통과 비정상 발사를 검사하고 기존 평지 가속·제동·회전 결과를 비교한다.

### 4. 시험 트랙에서 독립 서킷 세션 주행

Phase 6 · [#74](https://github.com/SaehwanPark/drive-lets-drive/issues/74) · 선행 [#73](https://github.com/SaehwanPark/drive-lets-drive/issues/73)

드라이빙 센터의 입력·오디오·일시정지·재시작 흐름을 공유하고 개발용 시험 트랙에서 차량과 노면을 렌더링한다.

- 키·마우스·패드로 출발·복구·종료가 가능하고 경사에서 카메라와 차체가 노면을 뚫지 않는다.
- 교통·배차·정산 없이 실행하고 진입 전후 커리어와 면허 저장값이 동일하다.

### 5. 120Hz AI 서킷 주행과 실패 리플레이 구축

Phase 6 · [#75](https://github.com/SaehwanPark/drive-lets-drive/issues/75) · 선행 [#73](https://github.com/SaehwanPark/drive-lets-drive/issues/73)

개발 전용 Node 러너가 곡률·제동거리로 목표 속도를 정하고 실제 조향·가속·제동 입력을 보낸다. 고정 입력 재생도 지원한다.

- 8차종×3모드의 시험 트랙 완주와 한계 기동을 따로 집계하고 주행 중 보정·재시작·시간 초과를 검출한다.
- 의도적으로 만든 실패를 입력 로그로 재현하고 러너·MCP·브리지가 배포 모듈에 포함되지 않음을 확인한다.

### 6. GP-Strecke 전체 코스와 피트 주변 제작

Phase 7 · [#76](https://github.com/SaehwanPark/drive-lets-drive/issues/76) · 선행 [#71](https://github.com/SaehwanPark/drive-lets-drive/issues/71), [#72](https://github.com/SaehwanPark/drive-lets-drive/issues/72), [#74](https://github.com/SaehwanPark/drive-lets-drive/issues/74), [#75](https://github.com/SaehwanPark/drive-lets-drive/issues/75)

5.148km 기준 레이아웃을 선택하고 분기·시케인·교량을 확인한다. 지형에 맞춰 노폭·고도·연석·런오프·방호벽과 피트 건물을 제작한다.

- 기준 길이와 생성 길이의 차이, 수작업 보정 지점과 출처를 기록한다.
- 헤어핀·시케인·결승선 이음새를 양 렌더러에서 대조하고 AI가 무보정으로 한 바퀴 돈다.

### 7. 서킷 선택과 자유 주행을 첫 화면에 연결

Phase 7 · [#77](https://github.com/SaehwanPark/drive-lets-drive/issues/77) · 선행 [#76](https://github.com/SaehwanPark/drive-lets-drive/issues/76)

면허 없이 8차종·3모드·부품·시간대를 선택한다. 선택한 팩만 불러오고 서킷 설정을 커리어에서 분리한다.

- 신규·기존 저장 모두에서 미보유 차량을 몰아도 차고·잔액·면허·백업이 유지된다.
- 한국어·영어 800×500에서 로딩 실패 후 재시도, 일시정지, 재시작, 메뉴 복귀를 확인한다.

### 8. 플라잉 랩과 섹터 계측 및 무효 판정

Phase 7 · [#78](https://github.com/SaehwanPark/drive-lets-drive/issues/78) · 선행 [#76](https://github.com/SaehwanPark/drive-lets-drive/issues/76)

120Hz 틱 사이의 출발선 통과를 보간한다. 순서·방향·고도를 포함한 게이트와 바퀴별 경계로 유효성을 판정한다.

- 고속 통과·정지·역주행·인접 도로·지름길·네 바퀴 이탈·복구·일시정지의 판정 표와 테스트를 남긴다.
- 무효 사유를 표시하고 다음 정상 랩에서 다시 계측한다. 동일 입력의 기록이 화면 주사율에 따라 달라지지 않는다.

### 9. 타임 어택 HUD와 조건별 개인 기록 저장

Phase 7 · [#79](https://github.com/SaehwanPark/drive-lets-drive/issues/79) · 선행 [#77](https://github.com/SaehwanPark/drive-lets-drive/issues/77), [#78](https://github.com/SaehwanPark/drive-lets-drive/issues/78)

미니맵·진행 거리·랩·섹터·최고 기록과 동일 거리 기준 델타를 표시한다. 유효 랩만 저장한다.

- 코스와 물리 버전·차량·부품·모드·보조 조건을 구분하고 첫 랩과 기록 없는 구간을 처리한다.
- 재접속·손상·저장 용량 부족에도 주행 가능하고 Chrome 두 경로에서 같은 입력의 기록이 일치한다.

### 10. Nordschleife 전체 경로와 T13 계측 구현

Phase 8 · [#80](https://github.com/SaehwanPark/drive-lets-drive/issues/80) · 선행 [#79](https://github.com/SaehwanPark/drive-lets-drive/issues/79)

20.832km 단독 코스를 구성한다. T13 플라잉 랩, 고도별 교차부, 안전 복귀점, 전방 청크 로딩을 연결한다.

- GP 연결로로 잘못 진입하거나 교차부에서 진행률이 튀지 않는다. T13을 두 번 정방향으로 지나 유효 랩을 기록한다.
- Döttinger Höhe 최고속 접근과 장거리 연속 주행에서 누락 충돌체·청크 지연·메모리 증가를 계측한다.

### 11. 북쪽 코스의 고저차와 Karussell 접지 보정

Phase 8 · [#81](https://github.com/SaehwanPark/drive-lets-drive/issues/81) · 선행 [#80](https://github.com/SaehwanPark/drive-lets-drive/issues/80)

Flugplatz·Fuchsröhre·Adenauer Forst·Karussell·Pflanzgarten을 구간별로 보정하고 숲·방호벽·표지판을 배치한다.

- 콘크리트 뱅크 진입·탈출과 정상·압축부에서 바퀴 하중, 접지 시간, 차체 자세와 카메라 시야를 비교한다.
- 구간별 입력과 화면을 보존하고 8차종×3모드의 전체 유효 랩을 확인한다.

### 12. Südschleife의 기준 연도와 소실 구간 복원

Phase 9 · [#82](https://github.com/SaehwanPark/drive-lets-drive/issues/82) · 선행 [#71](https://github.com/SaehwanPark/drive-lets-drive/issues/71), [#81](https://github.com/SaehwanPark/drive-lets-drive/issues/81)

7.747km를 기준으로 옛 출발·도착 구간과 남아 있는 도로를 연결한다. 연도별 차이는 근거와 함께 하나의 판본으로 정리한다.

- 구간별 실측·사료 추정·창작 보완을 구분하고 현대 GP 시설이 들어선 부분의 높이를 검토한다.
- 폐곡선·길이 편차·경사·노폭과 출처를 검토해 재생성 가능한 역사 코스 팩을 만든다.

### 13. 역사 코스 환경과 솔로 주행 완성

Phase 9 · [#83](https://github.com/SaehwanPark/drive-lets-drive/issues/83) · 선행 [#82](https://github.com/SaehwanPark/drive-lets-drive/issues/82)

시대에 맞춘 방호 시설과 표지를 만들고 Historic Reconstruction 안내, 계측과 복구를 연결한다.

- 현대 시설과 기록이 섞이지 않고 좁은 구간·급경사·옛 출발선에서 이탈 후 안전하게 복구한다.
- 8차종×3모드 유효 랩과 Chrome 두 경로의 화면·충돌 일치를 기록한다.

### 14. 세 코스의 구간 반복 연습 제공

Phase 10 · [#84](https://github.com/SaehwanPark/drive-lets-drive/issues/84) · 선행 [#83](https://github.com/SaehwanPark/drive-lets-drive/issues/83)

대표 코너와 섹터를 선택하고 진입 준비 거리부터 반복 주행한다. 구간 시간과 진입·최저·탈출 속도를 보여 준다.

- Karussell과 각 코스의 대표 구간에서 재시작 시 잔여 속도·입력·타이머가 초기화된다.
- 연습과 전체 랩 기록을 분리하고 연습 종료 후 정상 타임 어택으로 돌아간다.

### 15. 개인 최고 랩 고스트와 재생 호환성 관리

Phase 10 · [#85](https://github.com/SaehwanPark/drive-lets-drive/issues/85) · 선행 [#83](https://github.com/SaehwanPark/drive-lets-drive/issues/83)

유효 최고 랩의 시각용 궤적을 압축 저장하고 보간해 재생한다. 고스트 표시를 끌 수 있게 한다.

- 고스트가 충돌·랩 판정·차량 궤적에 영향을 주지 않으며 일시정지와 재시작을 따른다.
- 구버전·손상·용량 부족에서 안전하게 생략하고 북쪽 코스 한 랩의 저장량과 드로우 콜을 기록한다.

### 16. 서킷 환경·음향과 Chrome 성능 예산 검증

Phase 10 · [#86](https://github.com/SaehwanPark/drive-lets-drive/issues/86) · 선행 [#84](https://github.com/SaehwanPark/drive-lets-drive/issues/84), [#85](https://github.com/SaehwanPark/drive-lets-drive/issues/85)

노면별 타이어음, 경사 추종 카메라, 근경 수목과 펜스의 LOD를 다듬고 고스트를 켠 최악 구간을 측정한다.

- Chrome 기본·WebGL2에서 주야간 시야, HUD, 프레임 간격, 힙과 로딩을 동일 입력으로 비교한다.
- 드로우 콜 100 이하, 초기 20MB 이하, 전체 ZIP 50MB 이하와 개발 코드 격리를 확인한다.

### 17. AI 완주 기준선과 코너별 주행 진단 수집

Phase 11 · [#87](https://github.com/SaehwanPark/drive-lets-drive/issues/87) · 선행 [#86](https://github.com/SaehwanPark/drive-lets-drive/issues/86)

세 코스 144조건을 고정 운전자와 시드로 주행한다. 별도 구간에서 늦은 제동·급조향·재가속·연석 이탈을 재현한다.

- 차종·구동계·모드·입력별 실패율과 코너별 하중·슬립·회전 오차·수정 조향의 중앙값과 p95를 저장한다.
- 반복 오차와 차종별 허용폭, 개선 목표 및 미사용 검증 구간을 후보 변경 전에 문서화한다.

### 18. AI 비교 주행으로 고속 제동과 코너 탈출 최적화

Phase 11 · [#88](https://github.com/SaehwanPark/drive-lets-drive/issues/88) · 선행 [#87](https://github.com/SaehwanPark/drive-lets-drive/issues/87)

공기저항·기어비·접지·감쇠·조향 복귀·구동력 보조 중 진단된 원인을 한 계열씩 조정한다. 고정 입력과 동일 AI의 재주행을 병행한다.

- 후보별 전후 차이와 기각 사유를 남긴다. FF·FR·AWD·RR의 반응 차이와 고속 안정성을 함께 검증한다.
- 미사용 구간과 별도 시드에서 개선을 재확인하고 악화된 설정을 되돌린다. 물리 변경 시 기록 호환성을 갱신한다.

### 19. 세 코스 최종 회귀와 기존 영업·면허 호환성 검증

Phase 11 · [#89](https://github.com/SaehwanPark/drive-lets-drive/issues/89) · 선행 [#88](https://github.com/SaehwanPark/drive-lets-drive/issues/88)

채택한 설정으로 전체 행렬과 장거리 반복 주행을 다시 실행하고 Chrome 양 경로에서 입력·기록·고스트를 대조한다.

- 기존 직선·코너·재가속·조향·시험·첫 정산·백업을 비교하고 배포 예산과 자료별 고지를 재확인한다.
- 조건별 결과·실패 재현 키·미검증 항목을 공개 가능한 보고서로 남긴다. 선택적 사람 평가를 별도 표기한다.
