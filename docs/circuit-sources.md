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
