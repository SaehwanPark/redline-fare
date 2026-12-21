# 서킷 자료 대조와 배포 범위

2026-12-21 조사 · [공식 기록 기준](https://nuerburgring.de/info/nuerburgring/records?locale=en)에 따라 GP는 아레나·Goodyear·바이크형 시케인을 포함한 5,148m, 북쪽은 T13에서 시작하는 단독 20,832m를 목표로 한다. 출발선은 해당 직선 위에 배치한 추정점이다. 공식 기록과 비교할 수 있는 인증 시뮬레이터가 아니다.

## 원자료

- [OpenStreetMap](https://www.openstreetmap.org/copyright) © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Overpass 2026-12-21 06:15:28 UTC, WGS84, 경위도 7자리, 점 간격 가변. 50.30,6.91~50.40,7.04의 highway=raceway 및 남쪽 일반 도로. 상업 이용 시에도 기여자·라이선스를 표시하고 변환한 도로 DB를 동일 조건으로 제공한다. 지도 타일은 사용하지 않는다.
- [Rheinland-Pfalz DGM1](https://geoshop.rlp.de/opendata-dgm1.html) 2025 GeoTIFF, ETRS89 UTM 32N(EPSG:25832), 1m 격자, 2026-12-21 취득. [제공처 고지](https://geoshop.rlp.de/dl-de_by-2-0.html)에 따라 상업 사용·수정·재배포 시 **©GeoBasis-DE / LVermGeoRP 2026, [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), [www.lvermgeo.rlp.de](https://www.lvermgeo.rlp.de/) [Daten bearbeitet]**. 원본 타일을 동봉하지 않는다. 지형 표고와 도로 선형을 분리해 각각의 출처를 유지한다.
- [KuLaDig의 1936 지도와 설명](https://www.kuladig.de/Objektansicht/O-84161-20140124-3), [구간 서술과 지도](https://www.pro-steilstrecke.de/suedschleife/nuerburgring_suedschleife.php), [1965~74 연표](https://www.pro-steilstrecke.de/suedschleife/nuerburgring_suedschleife_1965_1974.php) 및 [1984년 회고 지도](https://porschecarshistory.com/wp-content/old/biblio6/73/Nurburgring_Tradition_Und_Fortschritt_-_Koblenz_1984_Germany.pdf#page=3)를 대조했다. 좌표계·해상도와 상업 재배포 허락을 확인하지 못해 원화, 스캔, 트레이싱은 제외한다. 1967~69 중 [1968 모터사이클 경기](https://de.wikipedia.org/wiki/S%C3%BCdschleife)가 열린 시기를 택했다. 당시 남쪽 단독 코스는 공통 출발선에서 Müllenbach를 거쳐 반대 직선으로 돌아오는 7,747m 판본이다. 북쪽 Hohenrain 변경이나 연결 지름길을 섞지 않는다. 연도별 연석·펜스와 사라진 피트는 창작한다.

## 표본 대조

OSM 노드에 가장 가까운 DGM1 셀. 좌표는 동·북에서 각각 354000, 5578000m를 뺀 값이다.

| way | 위치(m) | 표고(m) | 해석 |
| --- | --- | ---: | --- |
| 1149161210 | −84.1, 159.2 | 613.3 | GP 최종 코너 접근 |
| 820330155 | −945.6, −1241.2 | 566.1 | 남단 헤어핀 |
| 41395670 | 210.8, 191.4 | 616.3 | T13 진입 |
| 799394501 | −1785.6, 2593.7 | 514.2 | Fuchsröhre 하강, 같은 way에서 453.8m 표본 |
| 41395647 | 238.3, 4542.2 | 334.0 | Breidscheid 교량 아래 지면일 수 있어 양안으로 보간 |
| 414785755 | 2780.6, 3961.7 | 556.8 | Karussell 안쪽 뱅크의 횡단면은 별도 모델링 |

DGM은 교량 상판을 보장하지 않는다. 교량·터널 입구는 양쪽 접근로에 맞춰 보간하며 노폭, 뱅크, 연석, 런오프, 광고 없는 건물과 장식물은 게임용 설계값이다.

## 상업 출시 검토

[운영사 라이선스 안내](https://www.nuerburgring.de/business/vip-business/licensing?locale=en)는 로고와 코스 실루엣의 등록상표, 게임 라이선스 문의 창구를 명시한다. 공식 로고, 광고, 후원 표시와 원본 안내판을 넣지 않는다. Steam 판매·상점 이미지 공개 전 코스 명칭, 윤곽, 게임 내 사용과 기존 차량 명칭·외관의 권리 범위를 별도로 확인해야 한다. 이 작업에는 라이선스 취득이나 판매 등록이 포함되지 않는다.

## Südschleife 1968 · Historic Reconstruction

[구간별 설명](https://www.pro-steilstrecke.de/suedschleife/nuerburgring_suedschleife.php)의 1965 도면 설명, 1968 경기, 1972년 이전 분기와 [1936년 지도 해설](https://www.kuladig.de/Objektansicht/O-84161-20140124-3)을 기준으로 1968년 긴 코스를 선택했다. 짧은 시험용 Stichstraße, 1970년대 이후 변경점 및 GP 피트는 제외했다. 550m와 700m로 다른 남쪽 진입 설명은 각각 제동 진입과 분기로 해석했다. 옛 자료는 고저차도 [143m](https://de.wikipedia.org/wiki/S%C3%BCdschleife)와 [153m](https://www.pro-steilstrecke.de/suedschleife/nuerburgring_suedschleife.php)로 다르다. 게임에서의 값은 149.02m다. 1968년 당시 직접 측량한 자료는 없다.

| 출발선 기준 거리 | 평면 형상의 근거 |
| --- | --- |
| 0~1,011m | 공통 출발선과 Südkehre 좌회전, 분기와 다리 통과 순서를 사료에 맞춰 설계. 현재 GP 구역의 위치는 추정 |
| 1,011~3,475m | 현재 K72의 OSM way 34260996, 0부터 센 노드 4~103. Bränkekopf에서 Seifgen까지 현 도로를 근사치로 사용 |
| 3,475~3,683m | 신설 도로에 가려진 Bocksberg 우회전의 반경과 접속부 창작 |
| 3,683~3,974m | 잔존 도로 34430313의 0~17번 노드 |
| 3,974~4,244m | 사료의 Müllenbach 저점과 우회전을 따라 완만한 출구 창작 |
| 4,244~5,494m | 31009361의 0~1, 849678201의 0~18번 노드로 오르막과 Rassrück 재구성 |
| 5,494~7,747m | Scharfer Kopf 우·좌, 약 1.3km Gegengerade, Nordkehre와 콘크리트 Betonkurve 순서에 맞춘 복원. 반경과 피트 위치·뱅크는 설계값 |

평면 선형은 잔존 도로와 복원 제어점을 주기적 3차 스플라인으로 연결하고 3.2m마다 표본을 얻어 가우스 평활(σ 1.95표본)했다. [고정 원본](../tools/circuits/south.csv)에 평면과 DGM1 현재 표고를 함께 제공한다. 현대 공사 구역의 현재 지면을 그대로 쓰면 1,869번 부근에 20% 넘는 내리막이 생긴다. [고도 보간 구간](../tools/circuits/courses.py)은 GP 부지의 절토·성토와 두 직선의 교량 접속부를 별도 처리한다. 완성 선형의 경사(3차원 주행거리 기준)는 −7.86~+16.15%, 폭은 일반 8m에서 출발선 20m까지 이어진다. 2,413개 구간의 정규화 전 3D 길이 7,734.809m에 동일 배율(+0.158%)을 적용했다. 저장소 루트에서 `uv run tools/circuits/generate.py`로 인터넷과 외부 지리 라이브러리 없이 폐곡선과 미리보기를 재생성한다.
