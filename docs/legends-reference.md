# 북쪽 기록 비교용 원자료 · Phase 18

[판정 기준](legends.md#criteria) · [코스 자료와 고지](circuit-sources.md) · [비교 원본](art-release.md#replay)

## 1.39.0과 거리축

2026-12-23 macOS arm64에서 보관 ZIP을 직접 읽었다. 게임 소스 [298b6f0](https://github.com/SaehwanPark/drive-lets-drive/commit/298b6f05abce9515a2ca8025327fde7881c6d733)과 조사 시작점 f404367 사이에 src와 public 변경은 없다. 서킷 물리 3, 북쪽 코스 판본 1이다.

```sh
zip=artifacts/redline-fare-1.39.0.zip
wc -c "$zip"
shasum -a 256 "$zip"
unzip -p "$zip" circuits/north.json | shasum -a 256
shasum -a 256 public/circuits/north.json
git diff --stat 298b6f0 f404367 -- src public
```

- ZIP 5,145,086바이트, SHA-256 `784954ef387bd531e82b9e02f59ba2ce86d2b0a565575234f6eba64dbd515ec1`
- 두 north.json 모두 `675502a769c25ad5cb7d0db11d77931fb33ba53b167345f2dd978b08f75f067f`

[중심선](../tools/circuits/north.csv)의 주석 다음 행을 0으로 센다. T13 추정선은 UTM 32N 동 354143.643m, 북 5578223.646m, 지면 621.830m다. way 41395670 진입 표본과 평면상 약 74.5m 떨어져 있다. [컴파일러](../tools/circuits/generate.py)는 표고를 평활하고 기준 높이를 뺀 뒤 6,495개 3차원 구간의 합을 20,832m로 정규화한다. 따라서 게임 좌표 (143.754, 297.074, −223.818)의 y는 해발고도가 아니다. [팩](../public/circuits/north.json)의 points[i][0]을 누적 거리 s(m)로 쓴다.

[북쪽 생성 규칙](../tools/circuits/courses.py)에서 교량·통로 양안 높이를 직선으로 이은 뒤 σ 3.5표본으로 평활한다. 아래 차이는 CSV 지면과 **평활 전** 선형 보간 사이의 최대 절댓값이다. 지면을 상판으로 쓰면 생기는 굴곡의 크기이며 실측 상판 오차는 알 수 없다.

| 양안 행 | s (m) | 원 지면 양안 (m) | 최대 차이 (m) |
| --- | --- | --- | ---: |
| 34–54 | 109.007–173.065 | 627.09 → 627.13 | 5.73 |
| 575–601 | 1843.185–1926.452 | 560.26 → 559.59 | 5.89 |
| 2485–2505 | 7970.796–8034.894 | 339.25 → 336.48 | 6.17 |
| 5567–5589 | 17858.527–17928.992 | 554.66 → 554.17 | 6.38 |
| 6456–6476 | 20707.275–20771.140 | 617.47 → 619.53 | 5.65 |

뱅크는 곡률 κ(1/m)의 −3.5배를 ±0.085rad로 제한하고 평활한 설계값이다. Karussell 3727–3807행은 최대 0.34rad(19.5°)까지 보간하고 3743–3789행은 콘크리트로 표시한다. 연석 표시는 |κ| > 0.004이고 뱅크 전환부 밖인 1,988개 표본이다. 실제 연석 높이, 재포장 연도와 횡단 경사는 OSM·DGM1에서 확인할 수 없다. 표지 이름이 붙은 행과 실제 굴곡의 정점도 구분한다.

## 기록 차량과 외형 자료

2026-12-23 열람. 날짜는 [운영사 기록표](https://nuerburgring.de/info/nuerburgring/records?locale=en)의 주행일이다. 다섯 랩 모두 T13 플라잉 스타트 20.832km다. 첫 링크는 그날의 사양과 사진, 두 번째는 치수·동력원 근거다. 전장/전폭/전고/축거는 mm, 질량은 kg이다. 연식별 기본차와 기록차의 부착물·탑승 상태가 달라 같은 정의의 치수만 2% 비교에 쓴다. 아래 제원은 제작사 발표값이고 기록차를 따로 계량하지 않았다.

| 차 · 주행일 · 기준 시간 | 사진과 제원 | 치수 · 질량 기준 | 타이어와 동력계 |
| --- | --- | --- | --- |
| GT2 · 2021-06-14 · 403.300s | [Lars Kern, 991.2](https://newsroom.porsche.com/en_US/2021/products/porsche-911-gt2-rs-manthey-performance-kit-lap-record-nuerburgring-nordschleife-24889.html) · [2017 독일판 p.63](https://files.porsche.com/filestore/download/germany/none/991-2nd-gt2rs-catalogue-price/default/fbc3d7cb-825a-11e7-99c7-0019999cd470/911-GT2-RS-Preisliste.pdf#page=63) | 4549/1880/1297/2453, [기본차 만탱크 1470](https://newsroom.porsche.com/en/products/porsche-911-gt2-rs-world-premiere-festival-of-speed-2017-goodwood-13892.html) | Michelin Pilot Sport Cup 2 R, 후륜 3.8L 수평대향 6기통 트윈 터보 515kW, PDK 7단 |
| GT3 · 2026-04-15 · 405.389s | [Jörg Bergmeister, 992.1](https://www.manthey-racing.com/645389-minutes-porsche-911-gt3-rs-manthey-kit-sets-official-lap-time-nordschleife) · [2022 독일 사양 pp.1–3](https://newsroom.porsche.com/dam/jcr%3A1d390f77-93c3-49c0-89c7-634f5f02b26a/S22_3515_en.pdf) | 4572/1900/1322/2457, 기본차 DIN 1450 | Michelin Pilot Sport Cup 2 R, 후륜 4.0L 수평대향 6기통 자연흡기 386kW, PDK 7단 |
| ID.R · 2019-06-03 · 365.336s | [Romain Dumas, 북쪽](https://www.volkswagen-newsroom.com/en/press-releases/605336-minutes-volkswagen-idr-sets-new-electric-record-on-the-nuerburgring-5045) · [2019-04 북쪽 발표판 pp.12–19](https://cdn.uc.assets.prezly.com/70a897bb-dc5d-40cd-ad65-3f1aa4ff8b8e/-/inline/no/20190424_IDR_Booklet_Weltpremiere_en.pdf#page=18) | 5219/2350/979/2850, 운전자 포함 1100 미만 | Bridgestone Potenza 330-40/18, 앞뒤 모터 합계 500kW·650Nm, 단일 감속 모델 |
| ONE · 2024-09-23 · 389.090s | [Maro Engel, Race Plus](https://media.mercedes-benz.com/en/article/0712ea57-61cf-4ff0-9585-5cd0ed2bee5e) · [2022 제원](https://media.mercedes-benz.com/en/article/ef49f7a6-e738-4716-a6da-2dcf5a7fd931) | 4756/2010/1261/2720, DIN 1695 | Michelin Pilot Sport Cup 2 R MO(발표 제원 M01), 1.6L V6 터보 422kW, 크랭크 120kW, 전륜 2×120kW, 합계 782kW, 자동화 7단. 터보 축 90kW는 바퀴 출력 합산에서 제외 |
| Evo · 2018-06-29 · 319.550s | [Timo Bernhard, 919](https://newsroom.porsche.com/en/motorsports/porsche-919-hybrid-evo-record-nuerburgring-nordschleife-5-minutes-19-seconds-55-timo-bernhard-15752.html) · [당일 제원 pp.6–7](https://newsroom.porsche.com/dam/jcr%3Ab4b6ad19-6a02-43ea-9f92-e6da83c84fe2/M18_2693_de.pdf#page=6) | 5078/1900/1050/미확인, 건조 849. 괄호 속 888은 종전 경기차 | Michelin 전후 310/710-18 전용 컴파운드, 후륜 2L V4 터보 720PS와 전륜 440PS, 순차 7단 |

운영사와 영상의 Evo 원시는 319.546s다. [기획](legends.md)의 제조사 반올림 값 319.550s를 비교와 메달에 고정한다. GT2 영상의 Short는 버린다. GT3의 공개 영상 게시일(4월 20일)을 주행일로 쓰지 않는다.

### 모델링 입력과 불확실성

- GT2의 카본 보닛·전면 플랩·후륜 디스크와 200km/h 전후 70/200kgf를 구분한다. [기본차 2차 자료](https://www.ultimatecarpage.com/spec/6880/Porsche-911-GT2-RS.html)의 3.91/2.29/1.58/1.18/0.94/0.79/0.67, 종감속 3.96은 기록차 기어 실측이 아니다. GT3의 위 제원표는 3.75/2.38/1.72/1.34/1.11/0.96/0.84, 종감속 4.27이다. [2024 키트](https://newsroom.porsche.com/en/2024/products/porsche-911-gt3-rs-with-manthey-kit-37927.html)는 펜더 루버·등핀·스완넥 지지대와 분할 DRS, 285km/h에서 1000kgf 초과다. 두 차 모두 키트 장착 후의 외곽 치수와 주행 질량은 미공개로 취급한다.
- ID.R은 낮은 캐노피와 독립 휠 아치, [북쪽 저항 저감형 윙](https://www.volkswagen-newsroom.com/en/press-releases/volkswagen-id-r-uses-formula-1-technology-for-optimal-aerodynamics-4849)이다. 발표판의 DRS 항력·하중 변화 약 −20%를 참조한다. 산악 주행판과 혼용하지 않는다. ONE은 루프 흡기·등핀·벤트·후방 가변 날개, Race Plus 전후 −37/−30mm, 352km/h 제한이다. Evo는 전방 디퓨저와 후방 윙 모두 가변, 좁은 캐노피·핀·확장 스플리터를 구별한다. [369.4km/h](https://newsroom.porsche.com/en/motorsports/porsche-919-hybrid-evo-top-5-series-technical-check-16834.html)는 별도 실측 상한 비교에 쓴다.
- **설계 추정 범위**는 운전자·장비 65–100kg 추가(이미 포함한 ID.R은 총 1000–1099kg), Evo는 추가 연료 5–45kg, 축거 2800–3100mm다. 공개되지 않은 ID.R 감속비는 5–10, ONE·Evo의 엔진에서 바퀴까지 총감속비는 1단 9–17, 7단 2.5–4.5 범위에서 회전수와 변속 화면으로 좁힌다. 차축별 공력 지도·타이어 곡선·배터리 초기 충전율은 확인할 수 없다. 비교 전 추정값과 실제 고정 세팅을 구분해서 남긴다.

## 영상 시계와 거리

2026-12-23 데스크톱 Chrome에서 아래 공식 온보드를 일시 정지해 정수 초의 계기와 전방 형상, 미니맵을 읽었다. 각 칸은 **영상 초 / 표시 km/h**다. 머리글의 링크는 원본 재생 위치다. 첫 행은 T13에 가장 가까운 정수 초다. s는 게임에서 대응하는 구역(m)이고 영상은 그 안의 대표 장면이다. GPS 로그가 없어 행 이름에 해당하는 단일 지점까지 일치한다고 가정하지 않는다.

| 구역 · 대응 s | [GT2](https://www.youtube.com/watch?v=WFHbnglmeUA&t=10s) | [GT3](https://www.youtube.com/watch?v=s0pnOVpLhjY&t=52s) | [ID.R](https://www.youtube.com/watch?v=TRCiGABQupA&t=10s) | [ONE](https://www.youtube.com/watch?v=sYy_cNMhlhQ) | [Evo](https://www.youtube.com/watch?v=PQmSUHhP3ug&t=10s) |
| --- | --- | --- | --- | --- | --- |
| T13 · 0 ±15 | 10 / 108 | 52 / 105 | 10 / 103 | 0 / 91 | 10 / 106 |
| Hatzenbach · 480–1050 | 25 / 181 | 67 / 196 | 25 / 228 | 16 / 182 | 22 / 246 |
| Flugplatz · 2180–2560 | 61 / 196 | 103 / 208 | 56 / 228 | 51 / 202 | 51 / 272 |
| Schwedenkreuz · 3300–3710 | 79 / 227 | 121 / 245 | 72 / 251 | 66 / 254 | 64 / 300 |
| Aremberg · 3780–4040 | 85 / 104 | 128 / 106 | 78 / 125 | 73 / 106 | 70 / 146 |
| Fuchsröhre · 4200–4880 | 98 / 275 | 143 / 271 | 90 / 271 | 86 / 287 | 81 / 328 |
| Bergwerk · 8660–9220 | 192 / 115 | 233 / 130 | 170 / 151 | 175 / 118 | 154 / 158 |
| Kesselchen · 9600–10700 | 210 / 267 | 254 / 253 | 188 / 249 | 193 / 273 | 166 / 316 |
| Karussell · 11950–12220 | 248 / 89 | 292 / 93 | 225 / 84 | 231 / 90 | 198 / 97 |
| Pflanzgarten · 14900–15900 | 317 / 215 | 362 / 224 | 294 / 255 | 298 / 228 | 252 / 263 |
| Döttinger Höhe · 17800–20100 | 396 / 309 | 443 / 291 | 335 / 249 | 359 / 324 | 300 / 369 |

- 영상 초 v에서 각각 9.92 / 51.97 / 10.2 / 0 / 9.86초를 빼면 랩 시계의 근사 초다. 예를 들어 영상 55초에 GT2 Full 45.08, GT3 3.033, ID.R 44.86, ONE 55.0, Evo 45.34다. ID.R은 표시가 0.1초씩 갱신되어 ±0.15s, 나머지는 ±0.1s를 허용한다. 입력은 준비 주행을 포함한 120Hz 틱으로 보관하고 T13 통과의 소수 틱 k₀를 빼서 (k−k₀)/120초를 쓴다. 거리 구간 경계는 인접 두 틱의 s로 선형 보간한다. 영상 탐색에만 위 오프셋을 쓰고 게임 시계는 바꾸지 않는다.
- Fuchsröhre의 저점은 s≈4774, Bergwerk의 큰 곡률은 ≈8974다. Schwedenkreuz 이름 표본 2959와 왼쪽 굴곡 3633도 다르다. 지형과 가드레일, 연석 전환을 먼저 보고 거리 구역을 정했다. 시간 차에 전체 랩 평균속도를 곱해 지점을 정하지 않는다.

<a id="holdout"></a>

## 독립 검증 동결

모든 차에 **검증 전용 시드 14729, 58313, 91009**를 그대로 쓴다. 차량·운전자 개발에는 별도 시드 731과 다른 구간을 쓴다. 다음 세 구역과 F→B 시간은 튜닝 표본에서 제외한다. 마른 낮, T13 전 600m 정지 출발, 매번 동일한 차별 초기 에너지, 무보정 완주다. 각 랩에서 수평 주행 속력(km/h)의 구역 내 최솟값 F(Flugplatz)·B(Aremberg 급제동 후)와 최댓값 D(Döttinger Höhe)를 잰다. 동률이면 먼저 도달한 시각을 택한다. **세 랩 각각** 아래 허용폭을 포함 경계로 적용하고 총시간 중앙값 ±3%를 별도로 검사한다.

| 차 | F km/h | B km/h | F→B 초 | D km/h | 직선 1km 환산 초 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GT2 | 196 ±30 | 104 ±21 | 24 ±4 | 309 ±25 | 11.73 ±1.35 |
| GT3 | 208 ±31 | 106 ±21 | 25 ±4 | 291 ±24 | 12.60 ±1.45 |
| ID.R | 228 ±34 | 125 ±24 | 22 ±4 | 249 ±20 | 14.58 ±1.65 |
| ONE | 202 ±30 | 106 ±21 | 22 ±4 | 324 ±26 | 11.35 ±1.30 |
| Evo | 272 ±40 | 146 ±28 | 19 ±4 | 369 ±12 | 9.85 ±0.85 |

근거와 재판독 방법은 다음과 같다.

1. F·B는 표의 초 전후 2초를 1초 간격으로 읽은 국소 최저다. 표시 반올림·판독 1km/h에 표본 사이 변동 약 5–9km/h, OSM 곡률·캠버와 사용 가능한 연석 차이로 유효 반경 약 ±20%(속력 약 ±10%), 저속 제동점과 선회 경로 차이를 합산한 설계 허용폭이다. 두 지점은 각각 s≈2321, 3870 부근이다. 양 끝 표본 시차 합계 1초, 두 극값 위치가 각각 약 50m 이동할 때의 약 1초와 2초를 더해 4초로 정했다.
2. D는 직선과 말단 내리막을 포함한다. GT2 384–397, GT3 429–443, ID.R 332–347, ONE 355–367, Evo 297–308초의 매초 표시를 읽고 3600을 산술평균 속력으로 나눴다. 이는 직접 계측한 1km 통과 시간이 아닌 근사치다. 평균은 각각 307.00, 285.67, 246.88, 317.23, 365.33km/h다. 게임에서는 D 구역 안에서 가장 빠른 연속 1000m의 경과 시간을 잰다. 정수 표시와 시점 차이 약 2%, 출구 속도·경사·직선 길이 차이 6%, 평균 구간 선정에 시간 3%를 추가한다. Evo는 공개 실측이 있어 최고속도 ±3%도 별개로 적용한다. 순간 스파이크 하나로 직선 전체를 판정하지 않는다.

## 참조와 공개 범위

차량별 위 제원·기사 사진·영상은 확인 날짜 기준 링크로만 남긴다. 상표·초상·저작물의 게임 재배포 허락은 확보하지 않았다. [코스 권리 검토](circuit-sources.md)도 별도로 유지한다.

| 대상 | 개발 참고 | 공개용 처리 |
| --- | --- | --- |
| 제작사·차명 | 제원과 기록의 식별 | 허락 확인 전 독자적인 차급·연도 별칭 사용 |
| 실루엣 | 공개 치수와 차축, 공력 부품 역할 | 직접 만든 차체 비례와 별도 등화·흡기 윤곽, 원본 메시·트레이싱 제외 |
| 리버리 | 장착 위치의 색 대비 | 자체 배색, 고유 패턴과 스폰서 도안 제외 |
| 로고 | 자료 식별용 | 배지·타이어 상표·광고 제외 |
| 음원 | 위 영상의 가속·제동·변속 시점, 제원상 동력원 | GT2 과급 지연과 GT3 고회전 6기통, ID.R 전동·회생, ONE V6와 전동기, Evo V4 터보와 전륜 보조를 회전수·부하로 자체 합성. 음색은 설계 가설이며 원음·샘플은 포함하지 않음 |
| 사진·영상 | 시각별 계기와 외형 대조 | 링크와 관찰 숫자만 기록. 캡처·영상·음원 파일 제외 |

문서 조사 범위에서는 누락된 필수 구역이 없다. 별도 원격측정 로그, 기록차 분해 계측, 음압 측정, 사람 주행과 권리 취득은 하지 않았다. 게임 코드 변경이 없어 테스트·CI·버전 변경은 생략했다.
