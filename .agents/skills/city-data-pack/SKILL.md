---
name: city-data-pack
description: >-
  City Data Pack 스키마, 필라델피아 2×2km 압축 구역·랜드마크·커브 앵커·노면 태그 정의, 200m×200m 공간 청크 분할,
  OSM GeoJSON/Overpass 데이터를 방향성 도로/차선 그래프로 변환하는 오프라인 파이프라인 작업에 사용한다.
  런타임 A*/교통 AI 로직은 traffic-nav-system을, 3D 모델/텍스처/오디오 압축과 라이선스는 asset-pipeline을 사용한다.
---

# City Data Pack & OSM Pipeline

코어 엔진과 도시 데이터를 엄격히 분리해, 단일 필라델피아 무대의 완성도를 높이고 향후 타 도시 데이터 팩 교체 가능성을 유지한다.

## SSOT 참조

- 필라델피아 4대 구역·Corridor-First 계층: [`docs/project-proposal.md`](../../../docs/project-proposal.md) §5
- 청크 분할·도로 그래프 스펙·OSM 출처: [`docs/technological-considerations.md`](../../../docs/technological-considerations.md) §2.1, §3.1, §4.1
- 자동화 스크립트 위임·Phase 3 Pass Gate: [`docs/roadmap.md`](../../../docs/roadmap.md) §1(Phase 3), §2

## 필수 불변식

- **엔진–데이터 분리:** 코어 모듈은 특정 도시명·랜드마크 좌표·구역 하드코딩 없이 City Data Pack 스키마만 읽는다.
- **공간 청크:** 2×2km 월드를 **200m×200m 청크**로 분할한다. 런타임에서는 플레이어 주변 **3×3 청크의 정적 콜라이더만 활성화**될 수 있게 경계 인덱스를 결정론적으로 생성한다.
- **도로 그래프 데이터 계약:** 노드·엣지는 스플라인 제어점, 방향성(일방통행 포함), 제한속도, 노면 태그(`asphalt`, `cobblestone`, `trolley_rail`), 커브 정차 안전 앵커 좌표를 가진다. 구역·포트홀·랜드마크 메타데이터는 태그로 연결한다.
- **Corridor-First 예산 배분:** 1계층(노면·지상 0~4m)에 디테일의 80%를 집중하고, 2계층(2층 이상 파사드)은 도로에서 보이지 않는 옥상·뒷면을 제거하며, 3계층(외곽)은 저폴리곤 실루엣 + 핵심 랜드마크 5~6종으로 제한한다.
- **ODbL 출처:** OpenStreetMap 기반 데이터를 추가·갱신하면 [`asset-pipeline`](../asset-pipeline/SKILL.md) 절차에 따라 `assets-manifest.json`에 ODbL 출처와 날짜/바운딩 박스를 함께 기록한다.

## 오프라인 변환 워크플로

1. Python 기반 변환 스크립트(OSM GeoJSON/Overpass → 도로 그래프·청크 JSON)는 반드시 **`uv`**로 관리·실행한다(`uv run`, `pyproject.toml`/`uv.lock` 고정, `pip`/`venv` 수동 관리 지양).
2. 변환 출력은 결정론적(정렬된 ID·고정 소수점 반올림)으로 만들어 불필요한 diff를 방지한다.
3. 입력 GeoJSON은 타입을 맹신하지 말고 스키마 검증 후 변환한다([`docs/guides/engineering.md`](../../../docs/guides/engineering.md)).
4. 현재 [원본 생성기](../../../tools/osm-pipeline/generate_source_geojson.py)는 직접 설계한 도로에 OSM 태그를 붙인다. 외부 추출 데이터와 출처를 구분한다. [제안서 §5.3](../../../docs/project-proposal.md#53-실제-필라델피아-거리에서-살릴-단서)의 실경에서 도로 폭·근경 간격·랜드마크 시선을 비교하고 변경 전후의 주행 시야를 확인한다.

## 무결성 검증 체크리스트

- 모든 차선 엣지의 시작/끝 노드가 존재하며, 주행 가능 구역(4대 구역)이 강연결(또는 고립 컴포넌트 0)되어 호출 출발지→도착지 경로 생성이 실패하지 않는다.
- 일방통행 방향, 커브 앵커 위치(차선 겹침·벽 관통 없음), 청크 경계 이음새(좌표 누락·중복 콜라이더 없음)를 검증한다.
- 노드/엣지 수가 목표 범위(150~400 노드, 500~1,000 엣지)와 메모리 예산을 크게 벗어나지 않는다.
