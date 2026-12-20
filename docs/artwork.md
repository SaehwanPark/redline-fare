# Philly Fare 미술 방향과 화면 근거

[출시 이후 로드맵](roadmap.md#post-launch) · [시각 목표와 비교 방법](project-proposal.md#81-주행-스크린샷으로-비교하는-시각적-완성도) · [촬영 기록과 비교작 원본](phase-4.md) · [출시 성능](validation-1.0.0.md)

**우선안은 실제 자동차와 거리의 비례를 살리고, 빛과 재질을 사실적으로 표현하는 세미 리얼리즘이다.** 주행 중 잘 보이는 차체 후면과 상점 1층에 디테일을 집중한다. 데포르메도 별도 시안으로 비교한다. 아직 시안을 제작하거나 스타일을 확정하지 않았다.

![출시판에서 시청을 향하는 기본 차량과 양쪽 상점](images/phase-5/directions.webp)

*v1.0 출시 검증의 첫 운행 화면.* 시청과 차선은 선명하다. 지붕과 뒷유리는 넓은 단색 면처럼 보이고, 양옆 건물은 간판 색이 달라도 창과 출입구의 간격이 길게 반복된다. 실제 플레이에서 제기된 “목표보다 단순하다”는 의견을 아래처럼 구체화했다. 화면 해석은 정성적 판단이다.

## 바로 고칠 부분

현재의 차체 치수, 도시 배치, 기본 카메라를 유지하면서 같은 장면으로 개선 여부를 비교할 수 있는 세 작업이다. 세 작업 모두 기존 Three.js 코드에서 시작한다.

| 이슈 | 이번 변경 | 후속 설계에 남길 부분 |
|---|---|---|
| [#26](https://github.com/SaehwanPark/redline-fare/issues/26) 차량 후면 | 차체 모서리와 법선을 다듬고 도장과 유리의 반사 폭을 구분한다. 휠 안쪽에 쓰는 비용을 점검한다. | 차종별 차체와 실내, 전용 램프·휠, NPC 거리별 모델 |
| [#27](https://github.com/SaehwanPark/redline-fare/issues/27) 거리 반복 | 기존 외벽 안에서 점포 폭, 차양, 창틀과 나무의 외곽선을 바꾼다. | 필지 분할, 입체 상점과 골목, 지붕선, 구역별 수종 |
| [#28](https://github.com/SaehwanPark/redline-fare/issues/28) 심야 조명 | 등주 가까운 보도와 상점 하단까지 빛이 이어지도록 한다. | 움직이는 차체의 국소광, 구역별 반사와 대기 효과 |

[#22](https://github.com/SaehwanPark/redline-fare/issues/22)의 거리 충돌은 주행 문제로 먼저 처리한다. 줄기와 등주 위치를 렌더러와 물리가 공용 도시 데이터에서 읽도록 한다. [#27](https://github.com/SaehwanPark/redline-fare/issues/27)에서 수관을 바꿔도 충돌 위치는 움직이지 않아야 한다. 보행자 AI와 파손 물리는 별도 기능 검토 대상이다.

## 네 장면에서 확인한 차이

아래 사진은 **Phase 4의 WebGPU 검증 화면**이다. 출시판과 HUD가 다르다. 순정 FF Compact, Comfort, 시드 20261219, 기본 추적 카메라, 1280×720, DPR 1, DRS 100%에서 촬영했다. [좌표·방향·틱과 당시 빌드](phase-4.md#촬영-조건)는 기존 기록을 따른다. 외부 화면은 원본 링크로만 제공한다.

| 브로드 스트리트 · 12:30 | I-676 · 18:00 |
|---|---|
| ![브로드 교차로의 점포와 시청](images/phase-4/broad-070.webp) | ![합류 구간의 차량과 강변](images/phase-4/merge-071.webp) |
| [Forza 시가지](https://cdn.mos.cms.futurecdn.net/QovSbUZPzdwRRuaSq5BfSd-1200-80.jpg)에서 반사가 지붕과 펜더 굴곡을 드러낸다. [Motor Town 교차로](https://steamcommunity.com/sharedfiles/filedetails/?id=3858623127)는 차양·실외기·계단이 건물의 깊이를 만든다. 우리 화면은 시청 축을 유지하며 가까운 모서리와 점포 경계를 더 살릴 수 있다. | [Forza 인접 차량](https://cdn.mos.cms.futurecdn.net/AjQn4FwYqnKrmqJbPtnvQm-1200-80.jpg)은 유리·타이어·차체가 구분된다. [Motor Town 교량](https://steamcommunity.com/sharedfiles/filedetails/?id=3858490214)은 기둥과 난간이 진행 방향을 보여 준다. 우리 화면에서는 NPC 옆면과 강 건너 윤곽이 단순하다. |
| **파크웨이 · 18:00** | **올드 시티 · 01:00** |
| ![파크웨이 역광과 수관](images/phase-4/parkway-070.webp) | ![올드 시티 픽업 표식과 조명](images/phase-4/old-city-070.webp) |
| [Forza 역광](https://i0.wp.com/bgeek.eu/wp-content/uploads/2021/11/04_11_2021_13_55_17__8kwFb.jpg?ssl=1)과 [Motor Town 해안](https://steamcommunity.com/sharedfiles/filedetails/?id=3859183991)은 거리에 따라 명암을 나눈다. 우리 화면의 금빛 노면과 푸른 그늘은 유지하고 수관 사이 빈틈, 관목, 공원 경계로 거리감을 더한다. | [Forza 야경](https://cdn.mos.cms.futurecdn.net/HThmkS2YejMUSLtFJ4C8WZ-1200-80.jpg)에서는 문과 벽까지 빛이 이어진다. [Motor Town 야경](https://steamcommunity.com/sharedfiles/filedetails/?id=3857422851)은 인물과 차량이 광원 안에서 구분된다. 우리 화면은 빛이 차도에 집중된다. 연석과 승객 표식을 보존하며 점포로 이어지는 밝기 변화를 비교한다. |

설산·해안·젖은 교량·레이스 화면은 날씨와 시점, 차량 크기가 다르다. 빛과 형태가 어떻게 읽히는지만 참고한다. 게임 간 가독성이나 매력의 우열은 미판정이다. [필라델피아 실경 네 장](project-proposal.md#53-실제-필라델피아-거리에서-살릴-단서)에서 시청 방향, 합류 차선, 가로수 간격, 마켓 스트리트의 좁은 점포 폭을 확인한다.

[Taxi Life](https://store.steampowered.com/app/1351240/Taxi_Life_A_City_Driving_Simulator/)는 보행자 눈높이의 거리 밀도, [Slow Roads](https://slowroads.io/)는 Three.js 원경과 대기, [Art of Rally](https://www.artofrally.com/)는 형태와 색의 생략 기준으로 참고한다. [기획서 §8](project-proposal.md#8-핵심-벤치마크-레퍼런스)의 Driver: San Francisco는 압축 도시, Midnight Club: LA는 밤낮의 대비, Burnout Paradise는 랜드마크를 통한 길 찾기의 참고작이다. 이들은 위 여덟 장의 직접 비교 대상에 포함하지 않았다.

## 모델과 도시 데이터의 근거

v1.0.0에서 [차체 생성기](../src/renderer/vehicle-coachwork.ts)와 [휠 배치](../src/renderer/vehicle-rig.ts)를 조사했다. 기본 FF의 삼각형 11,818개 중 휠 네 개가 7,680개(65%), 트림 2,144개, 등화 1,308개, 도장면 664개(5.6%), 유리 22개다. 번호판과 접촉 그림자는 제외했다. 바퀴 지오메트리는 하나를 네 번 그린다. 이 수치는 화면에 보이는 픽셀 비율이나 GPU 시간 비율을 뜻하지 않는다.

[도시 데이터](../src/data/philly-city.ts)의 일반 건물 블록 197개 중 80개는 긴 변이 80m 이상이다. 긴 변의 중앙값은 67.08m, 최댓값은 86m다. 실제 점포 폭과는 다르다. [외벽](../src/renderer/facades.ts)은 네 벽면 위에 셰이더로 창과 벽돌을 표현한다. [거리 배치](../src/renderer/street-layout.ts)는 가로수 1,735개, 등주 1,362개, 벤치 615개, 깃발 422개다. 반복되는 모델 하나를 개선하면 여러 구역에서 효과를 볼 수 있다.

<details>
<summary>v1.0.0에서 수치 다시 계산하기 (저장소 루트, npm 의존성 설치 후)</summary>

```sh
node_modules/.bin/tsx <<'EOF'
import { buildCoachwork, buildWheel } from './src/renderer/vehicle-coachwork.ts'
import { VEHICLE_PRESETS } from './src/shared/presets.ts'
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from './src/data/philly-city.ts'
import { streetLayout } from './src/renderer/street-layout.ts'
const triangles = g => (g.index ?? g.attributes.position).count / 3
const wheels = 4 * triangles(buildWheel())
for (const preset of Object.values(VEHICLE_PRESETS)) {
  const parts = Object.entries(buildCoachwork(preset)).map(([k, v]) => [k, triangles(v.build())])
  console.log(preset.id, Object.fromEntries(parts), wheels, parts.reduce((n, [, t]) => n + t, wheels))
}
const lengths = graph.buildings.map(b => 2 * Math.max(b.halfWidthX, b.halfLengthZ)).sort((a,b) => a-b)
console.log(lengths.length, lengths[98], lengths.filter(x => x >= 80).length, lengths.at(-1))
for (const [key, items] of Object.entries(streetLayout(graph, layout))) console.log(key, items.length)
EOF
```

</details>

## 제작 도구와 도입 기준

렌더링은 Three.js WebGPURenderer와 WebGL2 폴백을 유지한다. 현재 [하늘·환경 반사](../src/renderer/city-sky.ts), [노면 거칠기](../src/renderer/textures.ts), [가로등 빛](../src/renderer/light-pools.ts)이 이미 있다. 먼저 차체 법선과 주변 환경의 반사 형태를 다듬고 플레이어 도장에만 [Clearcoat](https://threejs.org/docs/pages/MeshPhysicalMaterial.html)를 시험한다. 차 한 대의 반사 품질과 픽셀 연산 비용을 함께 본다.

| 선택지 | 적합한 작업 | 판단 기준 |
|---|---|---|
| Three.js와 TypeScript | 단면 보간, 반복 건축 모듈, 노면, 식생, 시간대별 재질 | 두 시안에 우선 사용한다. 기본 추적 시점에서 원하는 실루엣과 반사가 나오면 유지한다. |
| [Blender 백그라운드 실행](https://docs.blender.org/manual/nl/4.5/advanced/command_line/arguments.html)과 Python | 복잡한 펜더, 건축 장식, UV 전개와 요철 베이킹 | 차종마다 곡면 예외 코드가 늘거나 접합부 반사가 끊기면 같은 차량 한 대로 수정 시간, 재생성, 화면 품질과 전송량을 비교한다. |
| [Blender MCP](https://github.com/ahujasid/mcp-for-blender) | 에이전트가 열린 장면을 여러 방향에서 관찰하고 편집 | Blender가 필요하고 Python 실행 권한과 세션 상태를 관리해야 한다. 변경을 스크립트로 재현할 수 있을 때만 검토한다. |
| [Chisel](https://github.com/EYamanS/chisel) | 기본 입체의 합집합·차집합으로 표지판과 거리 소품 제작 | 기존 생성기와 역할이 겹친다. 복잡한 자동차 곡면을 만드는 효율은 미검증이다. |

외부 도구는 문서로 조사했으며 설치·성능 비교는 하지 않았다. 도입해도 제작 단계에만 둔다. 현재 [압축·등록 절차](technological-considerations.md#4-공개-에셋-파이프라인-및-라이선스-관리)는 준비되어 있지만 출시판의 차량과 건물은 실행 중 생성한다. [GLB 내보내기](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html)를 선택하면 미터 단위·축·바퀴 피벗을 정규화하고 Meshopt·KTX2 압축과 [런타임 로딩](https://threejs.org/docs/pages/GLTFLoader.html)을 검증한다. 외부 에셋은 출처와 재배포 조건을 확인하고 매니페스트에 등록한다.

## 차기 시안 비교 방법

브로드 한 블록과 기본 FF 한 대를 고정한다. 출시판과 즉시 개선을 마친 기준 화면을 구분해 보관하고, 후자의 같은 입력으로 아래 두 시안을 주간과 야간에 촬영한다.

- **실사풍 우선안**은 실제 비례, 펜더 곡면, 유리와 도장의 다른 반사 폭, 벽돌과 노면의 요철, 창틀의 깊이를 강조한다. 전 구역을 사진 수준으로 정밀하게 만드는 방식은 소품과 식생까지 같은 밀도로 제작할 비용이 크다.
- **데포르메 대안**은 차체와 펜더를 더 둥글게 보이게 하고 램프와 휠을 강조한다. 건물 폭과 간판 모양을 과장하고 구역별 색 수를 제한한다. 물리 치수와 보이는 경계를 맞추고, 사실적인 노면만 따로 튀지 않게 재질도 함께 조정한다.

차명과 지명을 가렸을 때의 차종·구역 구분, 제동 지점·회전 출구·픽업 위치 가림, 야간 등화와 노면의 분리를 기록한다. [같은 속도에서 다른 거리와 같은 거리에서 다른 속도](phase-4.md)를 각각 비교해 카메라나 물리 변경이 미술 효과에 섞이지 않도록 한다. 주관적 선호는 [선택 평가](human-playtest.md)로 남긴다.

[출시 검증](validation-1.0.0.md)에서 네 장면은 순서대로 69·63·66·64드로우, M3 Max의 3분 시험 최대는 73회였다. 첫 전송 2.11MB, 정적 파일 8.41MB, ZIP 4.08MB였다. 이 수치만으로 내장 GPU의 여유를 추정할 수 없다. 향후 각 시안은 Chrome 두 경로에서 빌드·시드·카메라·해상도·DRS와 함께 최대 100드로우, p95 17ms·p99 33.4ms, 첫 전송 20MB·정적 파일 20MiB·ZIP 50MB 이내인지 대조한다.
