# 차량 목록과 이전 기록

[다음 제작 참조표](av-production.md)는 모델링과 음향의 목표다. 아래 표시명과 ID, 저장·고스트 호환은 유지한다.

차량 이름은 한국어와 영어에서 같다. 차량 선택, 상대 차량, 기록표와 고스트 안내에서 같은 이름을 사용한다. 1.75.0에서 기존 ID를 유지하고 표시명만 바꿨다. 이전 차체와 동일한 부품을 공유해도 영업 차고와 개인 기록은 차량별로 구별한다.

## 일반차

도심 차고의 선택·구매와 튜닝은 이 여덟 대에 적용한다. 서킷과 산길에서 고른 차는 영업에 쓰던 차량이나 부품을 변경하지 않는다.

| 저장 ID | 표시명 |
|---|---|
| `ff_compact` | Civic Hatch (FF) |
| `ff_exec` | Center City Sedan (FF) |
| `fr_coupe` | Broad St Coupe (FR) |
| `fr_grand` | Parkway GT (FR) |
| `awd_hatch` | Schuylkill AWD |
| `awd_rally` | Fairmount Turbo (AWD) |
| `rr_targa` | Rittenhouse S (RR) |
| `rr_classic` | 911 Heritage (RR) |

## 고정 사양

| 분류 | 저장 ID | 표시명 | 이전 자료의 구분 |
|---|---|---|---|
| 스포츠 | `gc8` | Impulse WR-6 | GC8 |
| 스포츠 | `evo6` | Lance Evo VI | Evo VI |
| 스포츠 | `r32` | Skycrest GT-32 | R32 |
| 스포츠 | `ae86` | Thunder Apex 86 | AE86 |
| 스포츠 | `nsx` | Nexis NA-1 | NA1 |
| Legends | `gt2` | Flat Six GT2-R | Flat Six Turbo · 2021 |
| Legends | `gt3` | Flat Six GT3-R | Flat Six RS · 2026 |
| Legends | `idr` | Volt ID-X | Electric Prototype · 2019 |
| Legends | `one` | Apex One Hybrid | V6 Hybrid · 2024 |
| Legends | `evo` | Proto 919 Evolution | V4 Sprint · 2018 |

[일반차 물리 3](art-rails.md), [스포츠 물리 5와 차량별 버전](haruna-cars.md), [Legends 물리 4·사양 1](legends-challenge.md)의 기록을 구분한다. 원자료의 제원과 촬영 당시 이름은 과거 기록을 대조할 때 그대로 사용한다. 상업적 이용에 관한 권리 검토는 별도다.

[공용 목록](../src/shared/fleet.ts)에서 물리 모델에 연결된 ID를 읽고 표시명을 찾는다. [이전 기록 대조](drive-results.md#fleet)에서 이 변경 전후의 저장 키, 개인 고스트와 주행을 확인할 수 있다.
