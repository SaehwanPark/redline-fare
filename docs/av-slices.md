# Phase 63~77 · 차량과 주행 장면 제작 순서

[로드맵](roadmap.md#av) · [공통 Pass Gate](av-direction.md#criteria) · [V·S 판정](av-direction.md#identity) · [제작표](av-production.md) · [결과 기록](av-results.md)

각 슬라이스는 바로 앞 슬라이스 통과 후 시작한다. 첫 선행은 62A다. 각 단계의 두 가정은 조사 방향이며 실제 독립 설계·구현과 비교 증거를 남겨야 한다. 마지막 슬라이스에는 Phase 종합 조건도 적용한다. 체크 표시는 검증을 끝낸 항목에만 붙인다.

<a id="phase-63"></a>

## 63 · 기준 장면과 판정 도구

**Phase Pass Gate**　1.84.1의 같은 입력에서 장면·음원·차량 정답을 분리하고 가짜 개선을 검출한다.

<a id="s63a"></a>

### [63A #249](https://github.com/SaehwanPark/drive-lets-drive/issues/249) · 기준 주행과 두 작품의 장면 선정

1.84.1의 해시와 재현 경로를 고정한다. 도심 정차·GP 제동·북쪽 숲·남쪽 추월·하루나 양방향·연습 출발의 입력과 시간대를 보관한다. [작업 출발점](../docs/drive-candidate.md)

- 가정 A — 대표 정지 화면이 특징을 잘 설명한다.
- 가정 B — 조작 전후 연속 구간이 결함을 잘 드러낸다.
- [x] [7개 장면](av-baseline.md)의 틱·카메라·무음 화면·게임음·FH6 및 우마무스메 대조 위치를 연결한다. 같은 입력 재생에서 차량 위치와 이벤트 틱이 일치한다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s63b"></a>

### [63B #250](https://github.com/SaehwanPark/drive-lets-drive/issues/250) · 이름과 음량을 가린 독립 판정 도구

개발 전용으로 회색 차체, 실루엣, 실제 주행, 음량 정규화 음원과 정답 분리 도구를 만든다. 18대 혼동표와 자유 응답을 따로 남긴다. [작업 출발점](../dev/drive)

- 가정 A — 실차 참조와의 형상·음색 거리가 유효하다.
- 가정 B — 새 시점의 익명 자유 응답이 더 민감하다.
- [x] 파일명·캡션·번호판 누출, 같은 차의 중복, 음량만 높인 안, 차종을 뒤바꾼 음원을 검출한다. 정답을 공개하기 전 응답을 고정한다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-64"></a>

## 64 · Blender 원본과 게임 연결

**Phase Pass Gate**　깨끗한 환경에서 원본을 재출력하고 손상된 모델·재질·음원으로도 기존 차로 주행을 복구한다.

<a id="s64a"></a>

### [64A #251](https://github.com/SaehwanPark/drive-lets-drive/issues/251) · Blender 차량·트랙 제작 규격과 재출력

차축·카메라·등화·도로 단면 가이드를 만들고 .blend 원본, 외부 의존 파일, 배치 export 명령과 출처를 묶는다. [작업 출발점](../scripts/pack-assets.mjs)

- 가정 A — 축과 단면을 Blender에 먼저 생성한다.
- 가정 B — 기존 메시를 겹친 뒤 기준점 오차를 역검사한다.
- [x] 차량 한 대와 경사진 도로 한 조각을 두 번 내보내 축·스케일·법선·UV와 피벗을 대조한다. 반전 축과 누락 텍스처를 거부한다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s64b"></a>

### [64B #252](https://github.com/SaehwanPark/drive-lets-drive/issues/252) · GLB·KTX2와 음원 로딩 및 실패 복구

Meshopt·KTX2 디코더와 상대 경로를 연결한다. 차량 전환 시 이전 로드 취소, 자원 해제, 대체 메시·합성음과 재시도를 설계한다. [작업 출발점](../src/renderer/vehicle-rig.ts)

- 가정 A — 선택 화면에서 미리 준비하면 일관된다.
- 가정 B — 주행 진입 시 차량 단위로 교체하면 안전하다.
- [x] 정상·404·손상·늦은 응답에서 다른 차량이 덮어쓰지 않는다. Chrome 두 경로에서 출발·교체·재진입·제동등·소리 복구가 된다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-65"></a>

## 65 · 차량을 크게 보여 주는 카메라

**Phase Pass Gate**　현행과 후보를 같은 차로 비교해 고속 차폭이 커지고 오르막 출구·앞차·신호·정차선이 더 늦게 보이지 않는다.

<a id="s65a"></a>

### [65A #253](https://github.com/SaehwanPark/drive-lets-drive/issues/253) · 근접 추적과 속도별 차폭

현행 원거리 옵션을 남긴다. R32·NSX·AE86·ID.R에서 거리·높이·주시점과 화각을 분리하고 차체 물리 크기는 유지한다. [작업 출발점](../src/renderer/camera-rig.ts)

- 가정 A — 낮고 가까운 고정 암이 후면을 살린다.
- 가정 B — 차폭과 경사에 맞춘 가변 암이 시야를 지킨다.
- [x] 0·100·150km/h에서 실제 픽셀 폭과 가림을 기록한다. 100km/h 승용차 16~18%를 출발점으로 삼고 150에서 현행보다 작아지지 않는다. ID.R 윙과 하단 계기가 겹치지 않는다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s65b"></a>

### [65B #254](https://github.com/SaehwanPark/drive-lets-drive/issues/254) · 출발 연출과 주행 시야 전환

뒤 3/4에서 추적으로 이어지는 출발, 뒤 보기, 보닛·운전석 전환과 멀미 감소 설정, 저장 복원을 다룬다. [작업 출발점](../docs/drive-camera.md)

- 가정 A — 출발 전 짧은 이동으로 차를 소개한다.
- 가정 B — 정지 구도와 즉시 전환이 조작을 지킨다.
- [x] 출발 입력 첫 틱을 보존한다. 오르막·GP 제동·도심 정차에서 화면 관통과 표식 가림이 없고 연출 생략·재시작·이전 설정 복원이 된다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-66"></a>

## 66 · R32와 NSX의 독립 차체

**Phase Pass Gate**　두 대 모두 차량 기준 V를 통과하고 Broad St Coupe와도 무채색·후면·측면에서 혼동되지 않는다.

<a id="s66a"></a>

### [66A #255](https://github.com/SaehwanPark/drive-lets-drive/issues/255) · Skycrest GT-32의 R32 독립 모델

BNR32의 긴 보닛과 쿼터 유리, 뒷펜더·원형 렌즈 깊이·윙·순정 휠과 실내를 Blender에서 제작한다. [작업 출발점](../docs/haruna-cars.md)

- 가정 A — 측면 비율과 어깨선이 정체성을 만든다.
- 가정 B — 뒤 펜더와 트렁크 단면이 가장 중요하다.
- [x] V 통과. 원형등을 가린 측면도 별도로 맞힌다. 기존 쿠페와 정면·제동 후면을 대조하고 우핸들·바퀴·접지를 확인한다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s66b"></a>

### [66B #256](https://github.com/SaehwanPark/drive-lets-drive/issues/256) · Nexis NA-1의 NSX 독립 모델

낮은 코와 검은 캐노피, 입체 흡기 통로, 긴 데크와 일체형 윙, 전후 다른 바퀴와 실내를 만든다. [작업 출발점](../src/renderer/vehicle-coachwork.ts)

- 가정 A — 캐노피와 축 사이의 비례가 핵심이다.
- 가정 B — 측면의 음영과 흡기 깊이가 결정한다.
- [x] V 통과. 팝업을 닫은 각도에서도 R32·AE86과 구분한다. 1,170mm 전고 기준, 앞뒤 휠과 미드십 시점의 간섭을 확인한다.
- [x] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s66c"></a>

### [66C #257](https://github.com/SaehwanPark/drive-lets-drive/issues/257) · 도장과 유리·조명·상대차의 재질

두 차량의 금속 도장, 플라스틱·유리·고무, 렌즈와 실내 가죽을 분리한다. 플레이어와 상대차를 맞바꾼다. [작업 출발점](../src/renderer/circuit-opponent.ts)

- 가정 A — 긴 반사띠와 곡면 연속성이 중요하다.
- 가정 B — 재질별 거칠기와 주변 차폐가 중요하다.
- [ ] 한낮·노을·심야에서 반사띠 단절, 검게 묻히는 실내, 앞차 백색 번짐을 비교한다. 10m 후행에서 제동 시작과 소등이 양쪽 차 모두 구분된다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-67"></a>

## 67 · 이름 없이 듣는 두 엔진

**Phase Pass Gate**　R32·NSX가 각각 음향 기준 S를 통과하고 같은 4,000rpm에서도 가속·타력과 공간 위치가 구별된다.

<a id="s67a"></a>

### [67A #258](https://github.com/SaehwanPark/drive-lets-drive/issues/258) · 회전수·부하별 엔진음 제작과 대체 경로

권리 확인 원음과 독자 합성 소스를 분리하고 흡기·배기·기계음·타력의 동기 및 반복 경계를 설계한다. 산길 과급과 엔진 위치를 읽기 전용으로 전달한다. [작업 출발점](../src/audio/drive-sound.ts)

- 가정 A — 회전 동기 샘플이 실제 질감을 보존한다.
- 가정 B — 점화 차수 중심 합성이 과도 응답을 살린다.
- [ ] 두 방식의 같은 가속 입력에서 반복 이음·음량 편향·일시정지·누락 소스를 확인한다. 새 파일 없이도 재시작하며 물리·변속 틱은 일치한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s67b"></a>

### [67B #259](https://github.com/SaehwanPark/drive-lets-drive/issues/259) · RB26DETT와 C30A의 가속·타력·재가속

R32의 직렬 6기통과 터빈 압력 해제, NSX의 좌석 뒤 V6와 고회전 흡기를 차량별로 제작한다. [작업 출발점](../src/audio/audio-engine.ts)

- 가정 A — 점화 사이 배음과 공명 차이가 핵심이다.
- 가정 B — 부하 전환 때 흡기와 터빈의 시간차가 핵심이다.
- [ ] 각 차 S 통과. 동일 4,000rpm과 각 차의 변속 전후를 포함한다. 피치만 바꾼 대조군보다 낫고 상대차와 운전석에서 엔진 위치가 맞는다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-68"></a>

## 68 · 하루나산 대표 추격전

**Phase Pass Gate**　R32와 NSX의 양쪽 역할에서 옹벽·숲·계곡이 화면과 소리에 동시에 반응한다. 대표 장면이 두 작품의 기준을 모두 넘긴 뒤 확장한다.

<a id="s68a"></a>

### [68A #260](https://github.com/SaehwanPark/drive-lets-drive/issues/260) · 하루나산의 옹벽에서 계곡까지

튜닝 가능 구간 수백 m를 선택한다. Blender로 절개지·배수로·옹벽·반사경·가드레일·나무 뿌리와 수관을 만들고 원경을 연다. [작업 출발점](../src/renderer/haruna-roadside.ts)

- 가정 A — 근경의 구조와 마모가 장소를 만든다.
- 가정 B — 숲에서 조망으로 바뀌는 구도가 장소를 만든다.
- [ ] 양방향 낮·심야에서 같은 세 지형을 구분한다. 타이어와 노면·난간 접촉 위치가 같고 오르막에서 출구와 반사경이 가려지지 않는다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s68b"></a>

### [68B #261](https://github.com/SaehwanPark/drive-lets-drive/issues/261) · 실내·흡기·배기와 옹벽의 반사음

지형 단면에서 방향·차폐·공간 전환 정보를 추출한다. 운전석·보닛·추적과 상대 접근에 적용한다. [작업 출발점](../src/audio/traffic-sound.ts)

- 가정 A — 짧은 방향성 초기 반사가 위치를 알린다.
- 가정 B — 공간별 잔향과 차체 차음이 위치를 알린다.
- [ ] 같은 RPM에서 세 시점과 열린 계곡·옹벽을 소리로 구별한다. 반대 방향에서 반사 방향이 바뀌며 전환 클릭·다른 헤어핀의 소리 누출이 없다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s68c"></a>

### [68C #262](https://github.com/SaehwanPark/drive-lets-drive/issues/262) · 심야 R32와 NSX의 대표 장면 판정

조명·노면·배기·제동·카메라를 한 구간에 통합한다. 음악과 HUD를 각각 끄고 켠 실제 주행을 남긴다. [작업 출발점](../docs/haruna.md)

- 가정 A — 시선과 소리를 앞차에 모으면 추격이 산다.
- 가정 B — 자차 하중과 노면 반응 중심이 더 몰입된다.
- [ ] 선행과 후행 각각 제동→헤어핀→탈출을 무편집으로 비교한다. 두 차 V·S, 공간·판정·재시작을 통과하고 FH6 및 우마무스메 대비 열세 항목이 없다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-69"></a>

## 69 · 산길 일본차 5대

**Phase Pass Gate**　각 차 V·S와 운전석을 통과한다. GC8·에보 VI의 상호 혼동과 AE86·NSX의 팝업 의존을 해소한다.

<a id="s69a"></a>

### [69A #263](https://github.com/SaehwanPark/drive-lets-drive/issues/263) · Impulse WR-6와 GC8의 형상·EJ20

좁은 차체, 필러와 안개등 함몰, 스쿠프, 날개와 우핸들 실내를 만들고 수평대향 터보의 배기와 흡기를 분리한다. [작업 출발점](../docs/haruna-cars.md)

- 가정 A — 창틀과 전면 함몰이 가장 강하다.
- 가정 B — 펜더와 보닛·엔진 맥동이 가장 강하다.
- [ ] V·S 통과. 파란색과 금색 휠을 제거해도 GC8로 식별한다. Fairmount와 에보 VI를 함께 비교한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s69b"></a>

### [69B #264](https://github.com/SaehwanPark/drive-lets-drive/issues/264) · Lance Evo VI와 에보 VI의 형상·4G63

비대칭 번호판 자리, 냉각구와 넓은 아치, 이중 윙을 별도 제작한다. 변속 후 과급 회복을 연결한다. [작업 출발점](../docs/haruna-cars.md)

- 가정 A — 전면 냉각 구조가 가장 강하다.
- 가정 B — 옆모습과 윙의 빈 공간이 가장 강하다.
- [ ] V·S 통과. 같은 회색·휠색에서 GC8과 구분하고 동일 RPM에서 AE86과 과급 차이를 확인한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s69c"></a>

### [69C #265](https://github.com/SaehwanPark/drive-lets-drive/issues/265) · Thunder Apex 86과 트레노의 형상·4A-GEU

3도어 해치와 필러, 팝업, 13인치 휠·두꺼운 타이어, 시대에 맞는 실내와 자연흡기 반응을 제작한다. [작업 출발점](../docs/haruna-cars.md)

- 가정 A — 해치와 창 비율이 핵심이다.
- 가정 B — 바퀴와 차체의 비례가 핵심이다.
- [ ] V·S 통과. 투톤 없이 팝업 양 상태에서 식별한다. 일본차 5대의 최근접 오답을 재검토하고 차고·상대차·선택 이미지를 맞춘다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-70"></a>

## 70 · Legends 5대

**Phase Pass Gate**　차별 V·S와 기록 호환을 확인한다. 911 세대, 두 프로토타입 및 하이브리드의 에너지 단계가 섞이지 않는다.

<a id="s70a"></a>

### [70A #266](https://github.com/SaehwanPark/drive-lets-drive/issues/266) · 911 GT2 RS와 GT3 RS Manthey

991.2와 992.1의 독립 루프·펜더·배기·윙·실내를 만들고 터보와 자연흡기를 구분한다. [작업 출발점](../docs/legends-manthey.md)

- 가정 A — 기본 차체 세대 차이가 지배한다.
- 가정 B — 기능성 공력 부품과 배기 배치가 지배한다.
- [ ] 각각 V·S 통과. 911 정답과 GT2·GT3 세부 정답을 분리한다. 4,000rpm과 고회전에서 구별하며 기록·고스트를 보존한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s70b"></a>

### [70B #267](https://github.com/SaehwanPark/drive-lets-drive/issues/267) · ID.R의 실루엣과 전동 상대음

휠 포드·캐노피·윙과 시점을 제작하고 점화 주파수 0인 상대차에 모터·인버터·회생·바람을 연결한다. [작업 출발점](../docs/legends-electric.md)

- 가정 A — 모터 차수 변화가 중심이다.
- 가정 B — 회생과 타이어·바람의 대비가 중심이다.
- [ ] V·S 통과. 919와 구분한다. 앞뒤 추월 방향이 맞고 정차 시 무의미한 내연기관음이 없으며 배터리 궤적이 같다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s70c"></a>

### [70C #268](https://github.com/SaehwanPark/drive-lets-drive/issues/268) · AMG ONE의 차체 통로와 V6 하이브리드

램프·루프 흡기·중앙 배기·캐빈과 가동부를 제작한다. V6와 전륜·터빈을 분리한다. [작업 출발점](../docs/legends-hybrid.md)

- 가정 A — 루프와 차체 개구부가 핵심이다.
- 가정 B — 램프·배기와 작동하는 공력 장치가 핵심이다.
- [ ] V·S 통과. 변속 때 전륜 모터의 연속성과 가동부 간섭, 에너지·기록 격리를 대조한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s70d"></a>

### [70D #269](https://github.com/SaehwanPark/drive-lets-drive/issues/269) · 919 Hybrid Evo의 휠 포드와 V4

캐노피와 등핀, 휠 사이 음영·램프·끝판을 만들고 V4와 전륜 회생과 재가속을 구분한다. [작업 출발점](../docs/legends-sprint.md)

- 가정 A — 포드 사이 실루엣이 핵심이다.
- 가정 B — 캐노피와 수직 핀이 핵심이다.
- [ ] V·S 통과. 무채색·무음에서 ID.R과 구분한다. 다섯 대 모두 기존 도전·개인 기록·고스트와 선택 화면을 확인한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-71"></a>

## 71 · 일반차 8대와 도심 차고

**Phase Pass Gate**　각 차의 시각·음향 참조와 게임 사양 차이를 명시한다. 8대 각각 V·S, 구매·부품·저장·선택 이미지를 통과한다.

<a id="s71a"></a>

### [71A #270](https://github.com/SaehwanPark/drive-lets-drive/issues/270) · Civic Hatch와 911 Heritage의 목표 세대

8대 참조표를 확정한다. Civic과 911의 실내·외형·동력원 음색을 만들고 일반차의 무조건 4기통 대체를 없앤다. [작업 출발점](../src/shared/presets.ts)

- 가정 A — 차축과 창 비율이 세대를 보여 준다.
- 가정 B — 램프와 고유 엔진 위치가 세대를 보여 준다.
- [ ] 각각 V·S 통과. Civic은 왜건, 911은 일반 쿠페와 혼동을 대조한다. 순정과 튜닝에서 소리만 달라지고 물리 사양은 유지한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s71b"></a>

### [71B #271](https://github.com/SaehwanPark/drive-lets-drive/issues/271) · Center City Sedan과 Schuylkill AWD

세단의 뒷좌석·트렁크와 해치의 짧은 후면·휠 아치를 분리한다. 실내와 흡배기·변속음을 별도 제작한다. [작업 출발점](../docs/drive-fleet.md)

- 가정 A — 도어와 루프 비례가 핵심이다.
- 가정 B — 차축 밖 질량과 실내 울림이 핵심이다.
- [ ] 각각 V·S 통과. Civic과 구별되며 도심 승객과 도어·연석 사이 관통, 부품 변경 후 차종 뒤바뀜이 없다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s71c"></a>

### [71C #272](https://github.com/SaehwanPark/drive-lets-drive/issues/272) · Broad St Coupe와 Parkway GT

두 FR의 보닛·창문·램프·운전석과 배기 공명을 다르게 만든다. 일반 쿠페의 R32 원형등 중복을 해소한다. [작업 출발점](../src/renderer/circuit-coachwork.ts)

- 가정 A — 후면 램프와 데크가 결정한다.
- 가정 B — 캐빈 위치와 측면 곡률이 결정한다.
- [ ] 각각 V·S 통과. R32·NSX와 뒤 3/4 및 음원 단독에서 구별한다. 차고 전환과 도심 재진입을 확인한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s71d"></a>

### [71D #273](https://github.com/SaehwanPark/drive-lets-drive/issues/273) · Fairmount Turbo와 Rittenhouse S

터보 세단의 스쿠프·윤거와 타르가의 유리·바를 제작한다. 과급과 후방 엔진 공명을 분리한다. [작업 출발점](../docs/drive-fleet.md)

- 가정 A — 구조물의 외곽선이 핵심이다.
- 가정 B — 실내 음향과 유리의 깊이가 핵심이다.
- [ ] 각각 V·S 통과. GC8·에보 VI·911과의 혼동을 대조한다. 8대 소유·구매·튜닝과 이전 차고 저장을 복원한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-72"></a>

## 72 · 조명과 접촉음

**Phase Pass Gate**　한낮·노을·심야에서 차체·노면·공간을 구분한다. 소리와 빛이 물리 이벤트를 앞서거나 뒤늦게 남지 않는다.

<a id="s72a"></a>

### [72A #274](https://github.com/SaehwanPark/drive-lets-drive/issues/274) · 태양·하늘·헤드라이트와 재질의 일관성

도장 반사·실내 간접광·렌즈·접지 그림자·노면 거칠기를 한 장면에서 맞춘다. 우측과 좌측 통행 환경을 확인한다. [작업 출발점](../src/renderer/paint-film.ts)

- 가정 A — 광원과 노출 변화가 우선이다.
- 가정 B — 재질과 반사 차폐가 우선이다.
- [ ] 밝고 어두운 차를 맞바꿔 흰 앞차·검은 실내의 경계와 제동등을 확인한다. 경사와 카메라 전환에 그림자 분리·노출 점프가 없다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s72b"></a>

### [72B #275](https://github.com/SaehwanPark/drive-lets-drive/issues/275) · 노면·타이어·충격과 경기 믹스

고무 비빔, 스키드, 연석·자갈, 가드레일·차체 충격, 관중과 음악의 관계를 구성한다. 자체 음원과 허용된 자료만 사용한다. [작업 출발점](../src/audio/cues.ts)

- 가정 A — 접촉 재질과 좌우 방향이 우선이다.
- 가정 B — 접촉 시간·하중·주변 소리의 대비가 우선이다.
- [ ] 한쪽 연석·긴 긁힘·단타·감속을 구분한다. 음악 켜기·끄기와 반복 경계, 일시정지·음소거 복구에서 경고 유실·클리핑·잔류음이 없다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-73"></a>

## 73 · 하루나산 전 구간과 뉘르부르크링

**Phase Pass Gate**　다섯 경로마다 HUD 없이 장소가 구별된다. 기존 입력으로 출구·기준점과 판정 틱을 보존한다.

<a id="s73a"></a>

### [73A #276](https://github.com/SaehwanPark/drive-lets-drive/issues/276) · 하루나산 정상·숲·헤어핀·이카호

대표 구간을 양방향 전체에 확장한다. 산세·식생·사면·온천 마을·전망과 반사음 경계를 Blender 배치로 연결한다. [작업 출발점](../docs/haruna.md)

- 가정 A — 지역 표지와 근경이 길을 기억시킨다.
- 가정 B — 조망과 수관 밀도의 전환이 길을 기억시킨다.
- [ ] 네 지점의 낮·밤, 양방향 연결에서 반복·팝인·벽 너머 누광과 음향 단절을 없앤다. 지정 검증 구간은 최종 확인에만 쓴다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s73b"></a>

### [73B #277](https://github.com/SaehwanPark/drive-lets-drive/issues/277) · GP 피트·관중석과 제동 구간

피트와 펜스, 보수 포장·고무 자국·배수구, 관중과 피트 반사음을 제작한다. [작업 출발점](../src/renderer/circuit-pits.ts)

- 가정 A — 건축 깊이와 관중이 장소를 만든다.
- 가정 B — 노면 마모와 제동 기준물이 장소를 만든다.
- [ ] 홈 직선→첫 제동, 아레나 탈출에서 제동판과 앞차가 보인다. 8대 출발과 피트 통과 때 소리 방향·순위를 확인한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s73c"></a>

### [73C #278](https://github.com/SaehwanPark/drive-lets-drive/issues/278) · 북쪽 카루셀과 남쪽 역사 코스

북쪽 콘크리트 이음매·숲과 남쪽 시대별 난간·초지·수관의 차이를 만든다. 복원과 추정을 구분한다. [작업 출발점](../docs/circuit-sources.md)

- 가정 A — 지형 굴곡과 원경이 핵심이다.
- 가정 B — 노면 접촉음과 시대별 구조가 핵심이다.
- [ ] 두 곳을 무표식으로 구분한다. 뱅크 접지·갓길·수관 경계·제동판, 한 구간 재시작과 고스트를 확인한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-74"></a>

## 74 · 필라델피아와 운전 연습

**Phase Pass Gate**　차에서 본 거리와 도보 높이의 근접부가 일관된다. 도심 영업과 연습에서 필요한 정보를 놓치지 않는다.

<a id="s74a"></a>

### [74A #279](https://github.com/SaehwanPark/drive-lets-drive/issues/279) · 올드 시티와 중심가의 거리·정차

창 깊이·현관·상점·보도·선로·NPC 차량과 승객을 제작하고 신호·차량 통과·거리 반향을 연결한다. [작업 출발점](../src/renderer/shopfronts.ts)

- 가정 A — 정차 높이의 소품이 장소를 만든다.
- 가정 B — 건물 단면과 반사음이 장소를 만든다.
- [ ] 낮과 밤의 같은 호출에서 승객·간판·신호·정차 위치가 보인다. 첫 운송과 요금·기둥 충돌 복구를 확인한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s74b"></a>

### [74B #280](https://github.com/SaehwanPark/drive-lets-drive/issues/280) · 강변·교량·연습장

교량 강재와 하부 음영, 수면과 원경, 연습장의 노면·콘·경계와 안내음을 제작한다. [작업 출발점](../src/renderer/riverfront.ts)

- 가정 A — 교량 아래와 개방부의 공간 대비가 핵심이다.
- 가정 B — 목표물의 명암과 주행 리듬이 핵심이다.
- [ ] 강변 합류와 교량 통과에서 반사·소리 경계를 맞춘다. 자유 연습과 기능 시험의 표식·재시작·진행 격리를 확인한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-75"></a>

## 75 · 첫 화면부터 경기 결과까지

**Phase Pass Gate**　이름 없이 차량을 고를 수 있고 주행 중 중복 계기와 전환 방해가 없다. 우마무스메와의 장면별 우위를 확인한다.

<a id="s75a"></a>

### [75A #281](https://github.com/SaehwanPark/drive-lets-drive/issues/281) · 차량 선택·차고와 출발 연출

18대의 새 메시로 썸네일·차고·상대 소개를 맞춘다. 소재와 차별 기동음, 빠른 선택과 즉시 생략을 제공한다. [작업 출발점](../docs/drive-fleet.md)

- 가정 A — 정돈된 고정 3/4 구도가 선택을 돕는다.
- 가정 B — 빛과 짧은 이동으로 특징을 드러낸다.
- [ ] 18대의 ID·이미지·시동음·실제 출발 차량이 일치한다. 패드·키·마우스와 한영에서 생략·음소거·재진입이 된다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s75b"></a>

### [75B #282](https://github.com/SaehwanPark/drive-lets-drive/issues/282) · 주행 HUD·결승·트로피와 재도전

운전석과 하단 계기의 중복을 줄인다. 역전·완주·실패의 카메라, 소리, 활자와 보상 타이밍을 맞춘다. [작업 출발점](../docs/guides/interface-design.md)

- 가정 A — 결과의 큰 한 장면이 성취를 만든다.
- 가정 B — 마지막 조작과 즉시 재도전의 연결이 중요하다.
- [ ] 가림과 상충하는 속도 표시, 결과 중복·입력 유실이 없다. 성공·실패·동점과 90개 트로피를 구별하며 재접속 후 상태가 같다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-76"></a>

## 76 · 최적화 전 품질 확정

**Phase Pass Gate**　차종별 V·S와 통합 주행에서 FH6 동급 이상, 우마무스메 비교 우위를 독립 판정한다. 미달 장면을 수정한 뒤 같은 빌드로 확정한다.

<a id="s76a"></a>

### [76A #283](https://github.com/SaehwanPark/drive-lets-drive/issues/283) · 18대 익명 판정과 미달 차종 재제작

보류한 장면·음원을 풀어 18대의 외형 단독, 소리 단독, 결합을 구별한다. 최근접 혼동 쌍을 다시 제작한다. [작업 출발점](../docs/vehicle-av-audit.md)

- 가정 A — 구조·음색 자체에서 혼동이 생긴다.
- 가정 B — 조명·시점·믹스가 구별 정보를 지운다.
- [ ] 차량별 V·S 결과와 혼동표를 공개한다. 평균으로 실패를 숨기지 않는다. 재도전은 새로운 미공개 표본으로 진행한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s76b"></a>

### [76B #284](https://github.com/SaehwanPark/drive-lets-drive/issues/284) · 구매 관점의 통합 주행과 품질 원본 보존

첫 실행부터 선택·주행·결과·복귀를 실제 게임 음향으로 연결한다. 고정 7장면과 두 작품 비교표, 원본과 게임 파일의 해시를 보관한다. [작업 출발점](../docs/drive-candidate.md)

- 가정 A — 한 구간의 절정이 평가를 주도한다.
- 가정 B — 메뉴부터 복귀까지 가장 약한 장면이 평가를 좌우한다.
- [ ] 두 Chrome 경로에서 같은 후보의 저장·고스트·음향·판정 복귀 오류가 없다. 7개 모두 비교 기준을 만족하고 심야 추격은 FH6보다 앞서는 항목을 명시한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="phase-77"></a>

## 77 · 마지막 최적화와 배포 후보

**Phase Pass Gate**　76B의 품질을 지키면서 최종 예산을 점검한다. 결과가 부족하면 품질 원본과 배포 후보 상태를 분리한다.

<a id="s77a"></a>

### [77A #285](https://github.com/SaehwanPark/drive-lets-drive/issues/285) · 실측 병목만 최적화

남쪽 8대·산길 심야·도심 첫 호출을 짧게 측정한다. 병목이 있을 때만 에셋 패킹, LOD, 로딩과 음원 관리를 바꾼다. [작업 출발점](../docs/technological-considerations.md)

- 가정 A — 전송과 디코딩이 병목이다.
- 가정 B — 가시 객체와 중복 재생이 병목이다.
- [ ] 76B와 같은 입력에서 식별·음색·가림·팝인 회귀가 없다. 병목이 없으면 무변경 근거를 남긴다. 초과 항목만 재측정한다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.

<a id="s77b"></a>

### [77B #286](https://github.com/SaehwanPark/drive-lets-drive/issues/286) · 동일 패키지와 최종 회귀 판정

기존 기준과 최종 예산을 한 후보에서 확인한다. 출처·라이선스·패키지 해시와 저장 복원, 손상 복구를 정리한다. [작업 출발점](../docs/drive-candidate.md)

- 가정 A — 단일 패키지가 복원을 단순화한다.
- 가정 B — 차량별 지연 로딩이 첫 진입을 개선한다.
- [ ] 같은 ZIP·해제본·로컬 응답과 두 렌더러를 대조한다. 품질·기능·예산을 따로 판정한다. 미해결 유실·오판정·진행 차단 0건, 공개 배포는 포함하지 않는다.
- [ ] [독립 설계·구현](av-direction.md#ab), [두 작품과 실제 화면 비교](av-direction.md#visual), [동작과 복구](av-direction.md#checks)를 기록한다.
