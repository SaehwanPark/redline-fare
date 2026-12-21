# 노면과 서킷 환경 · 1.28.0

[Phase 14 통과 조건](artwork.md#phase-14) · [PR #119](https://github.com/SaehwanPark/redline-fare/pull/119) · [물리 3 기준](art-rails.md) · [10장면과 도심 성능](metrics/1.28.0-art.json.gz) · [북쪽 성능](metrics/1.28.0-circuit-performance.json.gz) · [144조건 완주](metrics/1.28.0-art-laps.json.gz) · [노면·숲과 연속 틱](metrics/1.28.0-landscape.json.gz)

구현 [739b7f1](https://github.com/SaehwanPark/redline-fare/commit/739b7f16873e3d6fb3ed4dcad46fbbd96ebf62fc), Chrome 159.0.8154.108, Apple M3 Max, WebGPU·WebGL2. 서킷에서 1.27.1과 1.28.0 모두 물리 3, 시드 71을 사용했다. 첫 전송량 2,192,994바이트, 정적 파일 10.13MiB, ZIP 5,055,345바이트, SHA-256 `13f3a017f3529f62337708ce510d8134271e9fa7bf512f25685283027dc42392`. `npm run verify`에서 52개 파일의 221건과 모듈 경계·배포 분리 검사를 통과했다.

[![Wippermann의 이름판과 150m 제동판을 양쪽에 설치한 주행 화면](images/art/1.28.0/wippermann.webp)](images/art/1.28.0/north-rise-webgpu.jpg)

## #104 · 타이어가 밟는 면과 운전자가 보는 선

도로의 3차원 정점을 공유해도 두 단면 사이의 경계를 직선으로 그리면 코너에서 노면 판정과 달라진다. 가장 큰 차이가 GP 아레나에서 13cm를 넘었다. [차량의 위치 계산](../src/shared/circuit/track.ts)과 같은 방법으로 앞뒤 선분을 비교하고 가장 가까운 위치에서 폭과 경사를 구한다. [셰이더](../src/renderer/circuit-projection.ts)에 선분 양끝과 앞뒤 한 점씩을 전달한다. 큰 월드 좌표를 직접 빼면서 생기는 오차를 줄이기 위해 위치와 투영 거리의 차이는 공통 끝점을 기준으로 계산한다. 삼각망과 노면 태그, 접지력과 랩 판정은 [1.27.1](art-rails.md) 그대로다.

[보이는 재질](../src/renderer/circuit-asphalt.ts)에는 아스팔트 골재와 패치, 지워진 페인트와 잔디 깎인 방향, 제동 구간 고무 흔적을 겹쳤다. 흰선은 주행 가능 폭 안쪽에만 그린다. 연석 판 길이 1.55m와 카루셀 콘크리트 줄눈 2.25m를 기준으로 출발선에서 반복이 맞도록 한 바퀴의 개수를 반올림한다. 마모와 고무는 시각 정보다. 주기적인 소리와 선의 절대 위상까지 맞춘 것은 아니다.

### 양쪽 Chrome 결과

[부동소수점 렌더 타깃](../dev/art/road-mask.ts)에 실제 재질에 쓰는 경계 거리와 연석·콘크리트 플래그를 기록했다. 각 구간 양쪽 안팎 경계에 2·10·25·50·75·90·98% 지점을 찍고, [실제 차체 주행](../dev/art/track-crossings.ts)에서 접지한 바퀴의 위치도 추가했다. 표의 표본 수는 **렌더러 하나당** 합계다. 기존 값은 이전 직선 보간 경계에서 같은 위치를 물리식에 넣은 차이다. 새 값은 같은 표본에서 GPU 계산과 물리 계산 간 거리 차이다. 수치는 화면 전체의 안티앨리어싱 폭과 구별한다.

| 코스 | 경계·접지 표본 | 기존 경계 mm | 변경 후 최대 mm | 바퀴별 접지 높이 최대 오차 mm | 통과 수 / 바퀴·틱 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GP | 30,100 | 131.641 | 0.00231 | 0.00388 | 8 / 1,232 |
| 북쪽 | 120,486 | 48.339 | 0.00202 | 0.05919 | 12 / 1,724 |
| 남쪽 | 34,818 | 21.999 | 0.00276 | 0.00815 | 8 / 1,036 |

시드 71, 순정 FF Sport, 전방 10m/s와 횡방향 7.3m/s로 GP 57·1,279번, 북쪽 5,715·4,975·3,748번, 남쪽 1,937·2,316번 표본에서 좌우, 안→밖과 밖→안을 재생했다. 양쪽에서 28회씩 바깥 앞뒤 바퀴가 아스팔트 또는 콘크리트와 잔디를 오갔다. 연석이 있는 지점에서 연석을 순서대로 밟았다. 표면 불일치 0건이다. 실제 게임 음향을 48kHz 스테레오로 합성하고 모든 전환에서 해당 틱에 변경된 주파수와 좌우 패닝, 무음 여부를 확인했다. 오디오 기기의 지연은 측정 범위 밖이다.

## #105 · 맞닿는 방호벽과 뒤쪽 시설

| 대상 | 배치 근거와 접촉 범위 | 검사 |
| --- | --- | --- |
| 세 코스의 연속 벽 | [공용 단면 4~5](../src/shared/circuit/ribbon.ts)와 같은 삼각형을 [접촉면](../src/physics/circuit-terrain.ts)과 [보이는 면](../src/renderer/circuit-barrier.ts)에 쓴다. | 벽은 고정 충돌체다. 도장·볼트·나뭇결은 안쪽으로 돌출하지 않는다. |
| GP·북쪽의 철망과 반사판 | [옆 구간과 연결한 실제 벽 방향](../src/renderer/circuit-fence.ts)으로 상단을 꺾고 반사판을 붙인다. | 방호벽 뒤 장식이다. 런오프가 맞닿는 GP 아레나 193~209번 우측은 벽을 유지하고 추가 펜스와 뒤쪽 사면을 생략한다. |
| 계측선·표지와 관중석 | [표지](../src/renderer/circuit-signs.ts), [피트](../src/renderer/circuit-paddock.ts)와 [관객](../src/renderer/circuit-stands.ts)을 단면 위 또는 벽 바깥에 둔다. | 얇은 페인트와 상공 구조물이다. 표지 뒷면에는 지지대를 그려 반대편에서 숫자가 거꾸로 보이던 문제를 고쳤다. |
| 1968년 남쪽 | [기록과 복원 범위](circuit-sources.md)에 따라 긴 코스와 구간 순서를 채택했다. [목조 피트·천막·개방형 관람석·볏짚과 교량](../src/renderer/circuit-historic.ts), 목책 모양과 색은 창작이다. | 주행면과 맞닿는 연속 목책만 고정 충돌체다. 나머지는 벽 뒤나 충분한 높이에 있다. |
| 수목·바위·사면 | [바닥과 절토](../src/renderer/circuit-relief.ts), [배치](../src/renderer/circuit-grove.ts)를 도로 표본에서 파생한다. | 주행 가능 구역 밖이다. 방호벽을 넘어 접근할 수 있는 길이나 별도 충돌체는 없다. |

[주행 공간 검사](../dev/art/track-clearance.ts)는 도로와 갓길 바닥에서 높이 0.07~2.30m 사이를 실제 삼각형별로 자른다. 바깥 방호벽의 Float32 경계에서만 2mm 여유를 둔다. GP 206,068개, 북쪽 177,248개, 남쪽 269,178개 시설물 삼각형에서 침범 0건이다. GP의 9cm 돌출판을 없앴고, 가드레일의 방향과 도로 방향이 크게 다른 곳은 반사판이 도로 위로 넘어오지 않게 했다.

### 접촉면과 실제 충격

[물리 3을 분리한 PR #120](https://github.com/SaehwanPark/redline-fare/pull/120)에서 이음매에 걸리는 문제를 해결했다. 이번 PR의 기준은 그 뒤의 1.27.1이다. 8차종 일반 충돌 1,056조건과 직선 스침 3,456조건은 [기준 기록](art-rails.md)과 최초 접촉 틱·충격량·이후 속도와 자세·바퀴별 상태까지 같았다. 두 압축 파일 모두 바이트가 일치했다.

[전체 벽의 거리 검사](../dev/art/rail-surface.ts)에서 세 코스의 10,509개 이음매마다 양쪽을 높이 18·61·101cm에서 검사했다. 200m 격자가 바뀌는 217곳에서는 양옆 1.2cm, 36cm 지점에도 표본을 두었다. 반지름 6cm인 구를 도로 쪽에서 벽까지 1cm 또는 벽 안쪽 4mm에 맞춘 뒤 가장 가까운 삼각형까지 거리를 실측했다. 오목한 코너에서는 옆 삼각형이 먼저 닿을 수 있다. 예상 거리를 한쪽 면의 법선만으로 정한 초기 검사에서 GP 11건과 북쪽 65건을 잘못 분류해 양쪽 실제 삼각형을 모두 대조했다.

| 코스 | 이음매 / 격자 경계 | 거리 표본 | 벽 쪽 접촉점 오차 mm | 간격 오차 mm |
| --- | ---: | ---: | ---: | ---: |
| GP | 1,601 / 32 | 20,748 | 0.169 | 0.208 |
| 북쪽 | 6,495 / 136 | 84,468 | 0.724 | 0.873 |
| 남쪽 | 2,413 / 49 | 31,308 | 0.315 | 0.336 |

[위치별 해시와 최댓값](metrics/1.28.0-rail-surface.json.gz)에 136,524개 표본의 최대 오차와 부호 판정을 남겼다. 각 코스의 서로 다른 곡률을 검사한 정적 시험이다. 실제 차량으로 이음매마다 동적 충돌을 재현했다는 뜻은 아니다.


### 보조 표지의 높이와 설치 방향

첫 시안에서 Wippermann 이름판이 150m 표지와 겹쳤다. GP S2 섹터판도 같은 문제가 있었다. [제동 표지 배치](../src/renderer/circuit-boards.ts)는 기존 GP 33개, 북쪽 93개, 남쪽 24개의 위치·방향과 거리 순서를 유지한다. 보조 표지의 같은 쪽 여유가 55m 미만이고 반대편이 더 넓으면 반대로 옮긴다. 옮긴 뒤에도 38m 미만이면 4.92m까지 높인다. 섹터 입구는 양쪽 중 48m 미만인 쪽만 5.14m로 높인다. 여기서 거리는 **진행 방향을 따라 잰 간격**이다.

| 접근 지점과 위에서부터의 순서 | WebGPU | WebGL2 |
| --- | --- | --- |
| GP Schumacher S, Schikane, S2, S3 | [전후](images/art/1.28.0/boards-1-webgpu.jpg) | [전후](images/art/1.28.0/boards-1-webgl2.jpg) |
| 북쪽 Adenauer Forst, Kallenhard, Karussell, Wippermann | [전후](images/art/1.28.0/boards-2-webgpu.jpg) | [전후](images/art/1.28.0/boards-2-webgl2.jpg) |
| 북쪽 7, 8, 12, 13km | [전후](images/art/1.28.0/boards-3-webgpu.jpg) | [전후](images/art/1.28.0/boards-3-webgl2.jpg) |
| 북쪽 S2, S3, 남쪽 Südkehre, Müllenbach | [전후](images/art/1.28.0/boards-4-webgpu.jpg) | [전후](images/art/1.28.0/boards-4-webgl2.jpg) |

원본을 확대한 결과 Wippermann은 왼쪽, 150은 오른쪽에 보였다. GP S2와 북쪽 S3는 150보다 위에 놓였다. 7·8·13km는 오른쪽, 12km는 오른쪽 초소 지붕 위로 숫자가 보였다. 이름판 8개와 거리판 4개의 방향, 12km 한 곳과 섹터판 4개의 높이가 달라졌다. 32쌍에서 상태와 입력이 같고 최대 67드로우였다. 각 접근의 한 장면으로 모든 프레임의 글자 판독을 판정할 수는 없다.

### 피트와 계곡의 추가 장면

| 전후 관찰 | WebGPU | WebGL2 |
| --- | --- | --- |
| GP 피트의 긴 검은 띠를 번호판과 창틀로 나누고 맞은편 지붕에 지지대를 세웠다. | [전후](images/art/1.28.0/gp-box-webgpu.jpg) | [전후](images/art/1.28.0/gp-box-webgl2.jpg) |
| 북쪽 직선의 울타리 뒤로 관목·둔덕과 먼 수관이 구분된다. | [전후](images/art/1.28.0/north-meadow-webgpu.jpg) | [전후](images/art/1.28.0/north-meadow-webgl2.jpg) |
| 북쪽 Wippermann의 코너 이름과 150이 분리된다. | [전후](images/art/1.28.0/north-rise-webgpu.jpg) | [전후](images/art/1.28.0/north-rise-webgl2.jpg) |
| 남쪽 직선에 번호가 있는 천막과 목제 관람석이 나란히 이어진다. | [전후](images/art/1.28.0/south-stand-webgpu.jpg) | [전후](images/art/1.28.0/south-stand-webgl2.jpg) |
| 볏짚의 묶음과 끈이 목책 위로 보인다. 달리는 차가 닿을 수 있는 면은 목책이다. | [전후](images/art/1.28.0/south-bales-webgpu.jpg) | [전후](images/art/1.28.0/south-bales-webgl2.jpg) |
| 남쪽 교량의 양끝을 석축과 계곡 사면에 연결했다. | [전후](images/art/1.28.0/south-bridge-webgpu.jpg) | [전후](images/art/1.28.0/south-bridge-webgl2.jpg) |

### 차체 앞에서 본 타이어와 경계

[이전 단계의 바퀴별 기록](art-vehicles.md)을 재생한 24쌍에서 차체 위치와 바퀴 상태가 같다. 확대 화면에서는 제동 구간의 고무 흔적, 연석의 흰 페인트와 잔디, 콘크리트 이음매가 타이어와 만나는 곳을 비교했다. 이륙 시에는 바닥과 타이어가 떨어지고 뒤집힌 제동 숫자가 사라진다.

| 프레임 | WebGPU | WebGL2 |
| --- | --- | --- |
| 제동 18·47·114 | [전후](images/art/1.28.0/front-brake-webgpu.jpg) | [전후](images/art/1.28.0/front-brake-webgl2.jpg) |
| 연석 49·80·151 | [전후](images/art/1.28.0/front-kerb-webgpu.jpg) | [전후](images/art/1.28.0/front-kerb-webgl2.jpg) |
| 뱅크 10·62·120 | [전후](images/art/1.28.0/front-bank-webgpu.jpg) | [전후](images/art/1.28.0/front-bank-webgl2.jpg) |
| 정상 22·70·101 | [전후](images/art/1.28.0/front-crest-webgpu.jpg) | [전후](images/art/1.28.0/front-crest-webgl2.jpg) |

## #106 · 계곡과 수관의 연결

[계곡](../src/renderer/circuit-relief.ts)은 가까운 도로의 높이를 32m 격자에서 주변으로 퍼뜨리고, 코스 주변 160m 안을 8m 간격으로 세분했다. [사면](../src/renderer/circuit-cut.ts)은 방호벽 뒤 배수 턱에서 계곡 안으로 내려간다. 남쪽 교량 세 곳은 석축 뒤에서 경사면을 이어 붙였다. [숲](../src/renderer/circuit-grove.ts)은 사면 방향과 군집에 따라 침엽수·활엽수·관목·고사리와 바위를 섞는다. 가까운 가지와 수관을 나누고 지면 위에는 나무 중심과 너비를 사용한 차광 지도를 얹었다. 시야 밖에 있는 나무를 지울 때 그늘이 바뀌지 않는다.

| 코스 | 지형 / 사면 삼각형 | 가장 가까운 지형 외곽 m | 수목·관목·바위·풀 개수 | 방호벽과 최소 간격 m | 최대 교체 위치 m / 개체 |
| --- | ---: | ---: | ---: | ---: | ---: |
| GP | 50,326 / 19,110 | 826.411 | 14,713 | 2.753 | 1,538.87 / 3,287 |
| 북쪽 | 264,120 / 77,940 | 816.135 | 124,072 | 2.640 | 16,995.69 / 22,838 |
| 남쪽 | 91,280 / 35,196 | 821.307 | 43,309 | 2.660 | 5,326.84 / 14,758 |

[지형과 수목 검사](../dev/art/forest.ts)에서 연결되지 않은 계곡 모서리는 전부 외곽이었다. 사면은 열린 띠이므로 모서리 검사를 제외하고 차로 침범을 검사했다. 537,972개 지형·사면 삼각형 중 주행 공간 침범은 없었다. 식생과 바위는 종류별 실제 정점의 최대 수평 반지름에 배치 크기를 곱한 원통을 사용했다. 벽과의 거리는 입체 교차로의 높이 차이까지 무시한 보수적인 하한이다.

### 주행 중 화면 전환

표면 삼각형 순서를 바꿀 때 같은 곳에서도 멀티샘플 경계 픽셀이 달라졌다. [정점과 인스턴스 순서](../src/renderer/circuit-regions.ts)를 유지하며 지형은 160m 격자 반경 6칸, 식생은 80m 격자 반경 9칸으로 묶음 단위의 표시만 바꾼다. 식생은 528~680m에서 옅어지고 뿌리가 수평으로 696m보다 멀면 모든 정점을 뿌리에 모은다. 주행 중에는 정점·색·행렬 버퍼를 재작성하지 않는다. 전체 묶음을 유지하므로 표시 삼각형과 메모리 비용이 증가한다.

[연속 틱 검사](../dev/art/transitions.ts)는 양방향으로 관성 주행하는 차량을 120Hz에서 7틱씩 기록한다. 전환 틱에서 차체와 시점을 그대로 둔 채 직전 묶음, 현재 묶음을 다시 적용한다. 같은 상태를 반복했을 때도 바뀌는 값과 묶음만 바꿨을 때 차이를 구분한다. 최대 교체 지점은 노선 표본에서 경계를 지나는 축의 이동이 1.68m 이상인 구간 중 표시 상태가 바뀌는 개체 합계로 골랐다. 카메라의 미세 진동 초기 위상을 각 경우에 고정한 뒤 이전 버전도 다시 측정했다.

| 시험 | 초기 속도 km/h | WebGPU | WebGL2 |
| --- | ---: | --- | --- |
| GP 아레나 | 61.2 | [전후](images/art/1.28.0/cells-arena-webgpu.jpg) | [전후](images/art/1.28.0/cells-arena-webgl2.jpg) |
| GP 헤어핀 | 86.4 | [전후](images/art/1.28.0/cells-hairpin-webgpu.jpg) | [전후](images/art/1.28.0/cells-hairpin-webgl2.jpg) |
| 북쪽 고속 | 154.8 | [전후](images/art/1.28.0/cells-fast-webgpu.jpg) | [전후](images/art/1.28.0/cells-fast-webgl2.jpg) |
| 북쪽 뱅크 | 50.4 | [전후](images/art/1.28.0/cells-bank-webgpu.jpg) | [전후](images/art/1.28.0/cells-bank-webgl2.jpg) |
| 남쪽 정상 | 82.8 | [전후](images/art/1.28.0/cells-crest-webgpu.jpg) | [전후](images/art/1.28.0/cells-crest-webgl2.jpg) |
| GP 최대 교체 | 82.8 | [전후](images/art/1.28.0/gp-peak-webgpu.jpg) | [전후](images/art/1.28.0/gp-peak-webgl2.jpg) |
| 북쪽 최대 교체 | 154.8 | [전후](images/art/1.28.0/north-peak-webgpu.jpg) | [전후](images/art/1.28.0/north-peak-webgl2.jpg) |
| 남쪽 최대 교체 | 86.4 | [전후](images/art/1.28.0/south-peak-webgpu.jpg) | [전후](images/art/1.28.0/south-peak-webgl2.jpg) |

각 2열은 왼쪽 1.27.1과 오른쪽 1.28.0이다. 앞 다섯 곳은 위에서부터 식생 정방향·역방향, 지형 및 시설 정방향·역방향이다. 최대 교체 세 곳은 식생 양방향이다.

- 양쪽 Chrome에서 52건 × 7틱, 364프레임의 입력·바퀴·차체와 카메라가 이전 버전과 일치했다. 충돌은 없었고 최대 68드로우였다.
- 각 전환 틱에 같은 장면에서 묶음을 변경했을 때 1.27.1은 52건 중 38건, 합계 63,105픽셀, 한 화면 최대 12,463픽셀, 채널 최대 198단계가 달라졌다. 1.28.0은 2건, 합계 3픽셀, 한 화면 최대 2픽셀, 채널 최대 1단계다. WebGPU 역방향 GP 헤어핀의 (592, 265)에서 파랑 1, 북쪽 고속의 (623, 277)과 (623, 278)에서 초록 1 차이다. 현재 묶음을 재적용했을 때 양쪽 버전 모두 0픽셀 차이였다. 허용폭은 화면당 128픽셀 이내이며 채널당 한 단계다.
- 제동 표지·정상 너머 안내·고스트를 [같은 깊이 검사의 단색으로 표시](../dev/art/field-mask.ts)하고 인스턴스 식생과 바위를 켜고 끈 결과를 비교했다. [WebGPU](images/art/1.28.0/protected-webgpu.jpg)와 [WebGL2](images/art/1.28.0/protected-webgl2.jpg)의 42프레임 모두 가린 픽셀 0개다. 해당 영역의 표지 면적은 991~1,179에서 1,007~1,200픽셀로 늘었다. 안내 55~173과 고스트 684~719픽셀은 같은 프레임끼리 일치했다. 이 값은 대상의 화면상 면적이다. 표지의 명암과 내용은 별도 원본에서 확인했다.

## #107 · 통합 주행

[장면별 관찰 목표](art-reference.md)와 같은 운전 단서를 대조했다.

| 장면 | WebGPU | WebGL2 | 목표와 관찰 | 거리 m | 대비 |
| --- | --- | --- | --- | ---: | ---: |
| C1 | [비교](images/art/1.28.0/broad-webgpu.jpg) | [비교](images/art/1.28.0/broad-webgl2.jpg) | 시청과 신호·횡단보도 유지. 양쪽 모두 도심 원본과 RGB 일치 | 48.65 | 148.1 |
| C2 | [비교](images/art/1.28.0/merge-webgpu.jpg) | [비교](images/art/1.28.0/merge-webgl2.jpg) | 합류 도색과 옆 차의 윤곽 유지. RGB 일치 | 50.00 | 164.4 |
| C3 | [비교](images/art/1.28.0/parkway-webgpu.jpg) | [비교](images/art/1.28.0/parkway-webgl2.jpg) | 역광의 차선과 후미등 유지. RGB 일치 | 49.81 | 100.6 |
| C4 | [비교](images/art/1.28.0/old-city-webgpu.jpg) | [비교](images/art/1.28.0/old-city-webgl2.jpg) | 승차 안내와 연석 유지. RGB 일치 | 38.98 | 198.9 |
| S1 | [비교](images/art/1.28.0/S1-webgpu.jpg) | [비교](images/art/1.28.0/S1-webgl2.jpg) | 차고 번호·경사진 창·관람석 지지대를 분리했다. 계측선과 피트 끝이 남는다 | 115.24 | 204.3 |
| S2 | [비교](images/art/1.28.0/S2-webgpu.jpg) | [비교](images/art/1.28.0/S2-webgl2.jpg) | 제동 흔적이 실제 코너를 따라 휜다. 왼쪽 100 표지와 우측 출구가 보인다 | 115.58 | 212.1→198.2 / 212.1→198.9 |
| S3 | [비교](images/art/1.28.0/S3-webgpu.jpg) | [비교](images/art/1.28.0/S3-webgl2.jpg) | 원뿔 수관이 이어지던 양쪽에 사면과 관목이 드러난다. 정상 위 진행 방향 유지 | 115.39 | 185.4→172.9 / 185.4→172.8 |
| S4 | [비교](images/art/1.28.0/S4-webgpu.jpg) | [비교](images/art/1.28.0/S4-webgl2.jpg) | 콘크리트의 판 경계와 앞서 회전한 바퀴 자국을 구분한다. 안쪽 잔디와 출구 유지 | 57.29 | 119.2→116.7 / 118.9→116.6 |
| S5 | [비교](images/art/1.28.0/S5-webgpu.jpg) | [비교](images/art/1.28.0/S5-webgl2.jpg) | 좌우 흰선과 고스트 뒤 안내가 보인다. 전조등 밖 수관은 어두워졌다 | 115.01 | 129.6→138.6 / 129.6→138.4 |
| S6 | [비교](images/art/1.28.0/S6-webgpu.jpg) | [비교](images/art/1.28.0/S6-webgl2.jpg) | 목책에 결·고정구와 간격이 나타난다. 오르막 정상 너머 산이 보이고 도로 폭과 안내가 남는다 | 115.79 | 196.5→184.2 / 196.5→184.0 |

표의 링크는 왼쪽 1.27.1, 오른쪽 1.28.0이다. 기본 1280×720, DPR 1, DRS 100%, 한국어 HUD로 측정했다. 거리는 [해당 장면의 주행 단서](art-baseline.md)가 보인 가장 먼 표본이다. 대비는 지정 영역에서 밝은 쪽과 어두운 쪽의 명도 차이다. 두 렌더러가 다르면 WebGPU, WebGL2 순서다. 도심 8장과 서킷 12장 모두 입력·차체·카메라·궤적이 일치했다. 각 단서의 새 가림은 없고 영역 대비와 포화율은 [사전 허용폭](artwork.md#criteria) 안이다. 카루셀의 초기 WebGPU 시안은 마모와 잔디색이 겹쳐 대비가 119.2에서 102.5까지 떨어졌다. 잔디와 흙의 색을 다시 구분하고 동일 구간에서 확인했다.

### 120Hz 주행과 실제 저장 파일

- [144개 완주 기록](metrics/1.28.0-art-laps.json.gz)은 세 코스에 순정과 전 부품 2단계, 8차종, 세 모드를 조합했다. 7,326,806틱의 아날로그 입력을 저장했다. 재생과 재주행 모두 보정·리셋 없이 유효 랩을 얻었다. 1.27.1과 원본 입력 해시, 랩, 섹터, 구간별 계측과 판정이 모두 일치했다.
- [화면·재접속·연습 원자료](metrics/1.28.0-circuit-checks.json.gz)의 연습 24구간 × 8차종에서 시드 71, Sport로 2회씩 주행했다. 재시작 시 속도와 조향은 0, 첫 틱은 네 바퀴 모두 접지 상태였다. 192쌍의 진입·최저·탈출 속도, 틱과 시간이 같았고 [1.25.0의 동일 검사](metrics/1.25.0-circuit-runs.json.gz)와 일치했다.
- 개발용 검사 화면 800×500에서 세 코스의 복구 무효 랩 뒤에 정상 랩을 기록했다. 재접속, 고스트 끄기와 복귀, 연습과 타임 어택 복귀, 저장 손상과 용량 초과 시 개인 최고 보존을 양쪽에서 확인했다. 남쪽은 경사 충돌과 복구 지점까지 대조했다. 카루셀·연석의 접촉음은 좌우 채널을 각각 검사했다.
- 아래는 **ZIP의 게임 코드**로 별도 재생한 결과다. 40Hz 입력을 120Hz 물리에 전달했다. 각 코스에서 [기존 패드 입력](metrics/1.25.0-inputs)과 바이트가 같았다. 물리 버전별 기록 키를 확인하고 실제 로컬 저장 기록과 IndexedDB 고스트를 헤드리스 재생 결과와 바이트까지 대조했다. 세 조작 장치 전체 조합과 30분 주행은 최종 후보의 #114에서 다룬다.

| 코스 / 차종 | 랩 s | 섹터 s | 고스트 바이트 | 재생 프레임 | 최대 드로우 |
| --- | ---: | --- | ---: | ---: | ---: |
| GP / Civic Hatch | 221.832 | 74.069 · 73.614 · 74.149 | 31,108 | 9,287 | 67 |
| 북쪽 / 911 Heritage | 765.501 | 260.865 · 270.740 · 233.896 | 107,226 | 31,070 | 76 |
| 남쪽 / Schuylkill AWD | 280.166 | 92.217 · 102.200 · 85.749 | 39,270 | 11,563 | 85 |

### 메모리와 비용

컨트롤러 전용 첫 방문, 키와 마우스, 가속 버튼을 누른 채 복귀하는 동작을 확인했다. 코스·차종 24쌍을 두 차례씩 열고 나왔다. 각 종료 후 캔버스가 사라지고 영업·설정 저장이 유지된다. 강제 GC 뒤 24→48회차의 힙은 WebGPU 26,047,548→26,402,804바이트, WebGL2 26,189,092→26,502,648바이트였다. 리스너 수는 각각 48개, 46개로 변하지 않았다. 이 횟수로 장기간의 누수 여부를 확정할 수는 없다.

[북쪽 패드 입력을 재생하는 계측기](../dev/circuit/memory.ts)에서 소스맵이 있는 임시 빌드의 JS가 원본과 바이트 단위로 같은지 확인했다. 처음 1,000프레임을 제외한 3,920프레임을 CDP에서 4,096바이트 간격으로 표집했다. 수치는 회수된 객체까지 포함한 **재생 프레임당 추정 할당 바이트**다. 표집 오차가 있다.

| 경로 | 게임 렌더러 전→후 | Three.js 전→후 | 전체 전→후 |
| --- | ---: | ---: | ---: |
| WebGPU | 720→660 | 24,431→30,218 | 61,456→67,461 |
| WebGL2 | 641→667 | 37,697→49,392 | 74,752→86,485 |

새 구역 갱신·식생·지형 모듈에는 할당 표본이 잡히지 않았다. 전체는 늘었다. Three.js 속성·유니폼 갱신과 그리기 순서 계산 비용을 포함한다. [별도 도심 측정](../dev/browser/allocations.ts)도 다시 실행했다. 두 경로에서 도심 첫 운송 정산까지 저장값이 일치했다. 표집 결과만으로 전체 무할당을 주장하지 않는다.

### 실시간 180초씩

| 구간 | 경로 | 프레임 | p95 / p99 / 최대 ms | 최대 콜 / 삼각형 | 힙 MiB | DRS % |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 도심 1280×720 | WebGPU | 10,801 | 16.7 / 16.8 / 16.8 | 86 / 514,639 | 94.21 | 100 |
| 도심 1280×720 | WebGL2 | 10,801 | 16.7 / 16.8 / 16.8 | 86 / 514,639 | 94.20 | 100 |
| 북쪽 1440×900 낮 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 126.42 | 100 |
| 북쪽 1440×900 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 126.50 | 100 |
| 북쪽 1440×900 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 130.97 | 100 |
| 북쪽 1440×900 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 64 / 1,165,121 | 128.79 | 100 |
| 북쪽 1920×1080 낮 | WebGPU | 10,799 | 16.8 / 16.8 / 16.8 | 65 / 1,166,305 | 123.51 | 100 |
| 북쪽 1920×1080 심야 | WebGPU | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,305 | 127.23 | 100 |
| 북쪽 1920×1080 낮 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,305 | 129.40 | 100 |
| 북쪽 1920×1080 심야 | WebGL2 | 10,799 | 16.7 / 16.8 / 16.8 | 65 / 1,166,305 | 131.46 | 100 |

10조건 107,994프레임 모두 DRS 100%에서 실측했다. 북쪽 최대 드로우는 1.27.1의 37회에서 65회로 늘었다. 프레임 간격은 p95 17ms·p99 33.4ms 이내였으며 최악의 프레임도 16.8ms였다. GPU 자체의 실행 시간이나 저사양 장치에서의 여유를 나타내는 수치는 아니다. 타이틀 캐시를 비운 첫 요청 9개에는 라디오가 없었다. [에셋 고지](../ASSETS_LICENSE.md) 62건과 지도·고지 다운로드도 확인했다. 배포 ZIP 안의 32개 파일은 다시 만든 프로덕션 빌드와 모두 일치했다.

#104~#107의 필수 검사를 통과해 다음 단계의 서킷 화면으로 1.28.0을 선택했다. 물리·충돌은 계속 [1.27.1](art-rails.md)을 기준으로 비교한다. 재질과 안내에 대한 기록은 같은 입력의 화면 관찰이다. 사람의 주행 평가는 실시하지 않았다.

<a id="replay"></a>

## 재현

기존 압축 기록은 Node로 다시 검사할 수 있다.

```sh
node scripts/art-review.mjs 1.28.0
node scripts/art-landscape.mjs 1.28.0
node scripts/art-laps.mjs 1.28.0
node scripts/art-circuit-checks.mjs 1.28.0
```

원본 재생은 Chrome과 FFmpeg를 설치한 한 장치에서 진행한다. [1.27.1 원본](art-rails.md#replay)을 `base`로 지정한다. 새로 만든 두 체크아웃에서 각각 `npm ci`, `npm run package:release`를 먼저 실행하고 위의 ZIP 해시와 대조한다. 반드시 같은 구현 커밋에서 한 번의 계측을 마친다. 이전 체크아웃에는 1.28.0의 `dev/art/`에서 `circuit.ts`, `mounts.ts`, `transitions.ts`, `cell-probe.ts`, `field-mask.ts`와 `dev/circuit/film-probe.ts`를 같은 경로로 복사한다. 1.28.0 구현과 비교용 1.27.1 체크아웃의 `dev/art/rail-distance.ts`, `dev/art/rail-surface.ts`, `dev/circuit/memory.ts`, `dev/browser/allocations.ts`도 동일하게 맞춘다. 마지막 두 파일과 아카이브 검사는 근거를 추가한 브랜치의 파일을 쓴다. `wheel`에는 [1.27.0의 `art:wheels` 결과](art-vehicles.md#replay)를 지정한다. 아래 경로는 모두 절대 경로다.

```sh
# 1.27.1
REDLINE_ALLOCATIONS_DIR="$base/allocations" npm run test:browser:allocations -- --circuit
REDLINE_VIEWS_DIR="$base" node --import tsx dev/art/rail-surface.ts
REDLINE_VIEWS_DIR="$base/sites" npm run art:circuit -- --sites
REDLINE_VIEWS_DIR="$base/boards" npm run art:circuit -- --boards
REDLINE_VIEWS_DIR="$base/front" REDLINE_WHEEL_RUN="$wheel" npm run art:fleet -- --mounts --front
REDLINE_VIEWS_DIR="$base/transitions" node --import tsx dev/art/transitions.ts --baseline

# 1.28.0
run="$PWD/artifacts/art/p14"
export REDLINE_VIEWS_DIR="$run"
npm run verify
npm run art:forest
npm run art:pavement
REDLINE_COMPARE_DIR="$base" npm run art:rail-surface
REDLINE_COMPARE_DIR="$base" npm run art:skims -- --stress
npm run art:contacts
REDLINE_VIEWS_DIR="$run/front" REDLINE_COMPARE_DIR="$base/front" REDLINE_WHEEL_RUN="$wheel" npm run art:fleet -- --mounts --front
REDLINE_VIEWS_DIR="$run/sites" npm run art:circuit -- --sites
REDLINE_VIEWS_DIR="$run/boards" npm run art:circuit -- --boards
REDLINE_VIEWS_DIR="$run/transitions" REDLINE_COMPARE_DIR="$base/transitions" npm run art:transitions
npm run art:city
npm run art:circuit
npm run art:compare -- "$base" "$run"
npm run art:gate -- "$base" "$run" --preflight
```

`--baseline`은 이전 화면의 전환 차이를 기록할 때만 쓴다. 두 버전의 입력·차체·시점과 전환 전후 픽셀을 비교할 때는 이 옵션을 빼야 한다. `--switches`로 최대 교체 지점만 따로 재생할 수 있다.

```sh
mkdir -p "$run/site"
unzip -q artifacts/redline-fare-1.28.0.zip -d "$run/site"
export REDLINE_BUILD_DIR="$run/site"
npm run test:browser:cold
REDLINE_CREDITS_DIR="$run/credits" npm run test:browser:credits
REDLINE_ALLOCATIONS_DIR="$run/allocations" npm run test:browser:allocations -- --circuit
npm run test:browser:circuit-controls -- --repeat
for t in gp north south; do
  npm run test:circuit -- --track="$t" --all --diagnose --record --repeat --out="$run/laps/$t"
  npm run test:browser:circuit -- --track="$t" --storage
  npm run test:browser:circuit-production -- --track="$t" --out="$run/production/$t"
done
npm run test:circuit:practice -- --all
REDLINE_VIEWS_DIR="$run/budget" npm run test:browser:budget
REDLINE_VIEWS_DIR="$run/1440" npm run test:browser:circuit-budget
REDLINE_VIEWS_DIR="$run/1920" npm run test:browser:circuit-budget -- --1080p
npm run art:gate -- "$base" "$run" --collect
npm run art:package -- "$base" "$run"
node scripts/art-laps.mjs 1.28.0 "$run"
node scripts/art-landscape.mjs "$base" "$run"
node scripts/art-circuit-checks.mjs 1.28.0 "$run" "$base"
```
