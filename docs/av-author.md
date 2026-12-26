# 64A · Blender 원본과 주행 좌표

[제작표](av-production.md) · [판정](av-direction.md#criteria) · [차량·도로 계측](../dev/av/author/measure.ts)

## 고정 조건

- 기술 검증용 쿠페는 1.84.1과 같은 `fr_coupe` 리그에 맞춘 자체 디자인이다. 실차 모델을 확정하는 71A와 독립이다. 표본은 정지, 제동등 켠 ±35° 전타, 보류한 뒤 사선의 경사 진입이다. 도로는 물리 [직선 시험장](../dev/legends/straight.ts)에서 경사를 켜고 420~428번 9개 단면을 쓴다. 길이 방향 32m에 높이 차 1.389915m, 폭 12m다. 원본·외부 텍스처는 직접 제작하며 배포 파일과 분리한다.
- Blender 5.3.1 `6dba84d904e6`, 단위 m, 로컬 +X 우측, +Y 전방, +Z 위다. GLB를 내보낼 때 게임의 +X 우측, −Z 전방, +Y 위로 한 번 변환한다. 정지 차축·타이어 반경·시점·단면·가동부의 피벗 허용 오차는 1mm다. 물리와 입력은 읽기만 한다.
- 설계 한쪽은 차축과 도로 중심선을 기준으로 접지·조향 궤적을 먼저 그린다. 다른 쪽은 기존 차체의 삼각형에서 바퀴 구멍과 등화 위치를 되찾아 검산한다. 첫 방식은 주변 차체를 모르면, 두 번째는 휠 아치와 차축이 다르면 실패할 수 있다. 구현은 종단 단면을 연결하는 방식과 평면 패널 제어망을 독립 제작한다. 원본의 바퀴·시점과 조명·렌즈는 양쪽에서 같은 크기와 좌표를 요구한다.
- 실제 Chrome에서 우마무스메 PC 접전, FH6 후면과 숲 추적을 나란히 놓는다. 차체와 바퀴의 윤곽 분리, 화면 중심의 제동등에서 진행로 끝까지 이어지는 시선을 판정한다. 시점·재질·조명의 공통 조건을 유지하고 익명 및 좌우 역순으로 비교한다. 배경 음악은 없다.
- 빈 폴더 두 곳에 원본만 복사하고 별도 프로세스로 내보낸다. 내장 GLB의 변환·좌표·면 방향·UV·피벗과 외부 의존 파일의 실제 연결을 확인한다. 좌우 반전과 전방 반전, 텍스처 삭제는 거부한다. 깨끗한 원본으로 복구한 출력도 검사한다.

## 첫 출력 뒤 재제작 조건

기존 메시의 좌우 아치에서 원을 맞추면 네 중심 모두 정지 차축보다 32.6488mm 높아진다. 차축 가이드를 채택했다. 같은 축으로 첫 두 차체를 출력하자 단면형은 반대편 휠과 난간이 아치로 보였고 패널형은 범퍼와 앞뒤 펜더 사이가 열렸다. 이 두 출력은 사용하지 않는다.

재제작에서는 한쪽이 금속 외피의 안쪽에 휠 하우스와 흡음 라이너를 넣고, 다른 쪽이 바닥부터 올라오는 일체형 욕조 모양의 섀시와 독립 펜더로 관통 시선을 막는다. 같은 네 시점, 35° 양방향 전타와 접지 단면에서 비교한다. 아치 뒤 배경 노출, 조향 시 타이어 교차, 측면 여닫이선 단절, 보류 화면에서 등화나 출구 가림을 확인한다.

## 채택 원본과 복원

[차체](../assets/source/pilot/coupe.blend) · [경사로](../assets/source/pilot/grade.blend) · [실측 계약](../assets/source/pilot/contract.json) · [색상 결](../assets/source/pilot/grain.png) · [거칠기](../assets/source/pilot/finish.png) · [해시와 검증값](data/av/64a/batch.json)

- Blender 원본과 같은 폴더에 두 1024×1024 PNG를 둔다. sRGB 색상과 선형 G 채널 거칠기를 구분한다. [생성 코드](../tools/av/finish.py)는 시드 6145로 표면 결을 만든다. 외부 모델이나 참조 게임의 그래픽을 포함하지 않는다. 저장소의 자체 생성물 표기 관례에 따라 [매니페스트](../assets-manifest.json)에 원본 5개를 등록하고 [크레딧](../ASSETS_LICENSE.md)을 생성했다. 정규화 폴더는 이 원본에서 만드는 중간 출력이다.
- 각 바퀴는 `Steer_FL` 등의 조향 기준점과 회전 자식 `Spin_FL`로 나뉜다. 캘리퍼와 접지점은 회전 그룹 밖에 있다. 지붕과 도어, 실내, 운전대와 계기, 전후 렌즈, 좌우 신호 및 윙은 차체 아래에 있다. 운전석·보닛·추적은 각각 `Camera_Eye`, `Camera_Hood`, `Camera_Chase`다. 카메라 기준은 1.84.1의 정지 자세다. 이후 카메라 변경과 혼동하지 않는다.
- 차축 높이는 장착점에서 스프링 자유 길이를 빼고 정지 하중만큼 압축한 값이다. 타이어 반경 0.33m, 축거 2.70m, 반윤거 0.81m다. 시점과 등화·피벗·축 및 반경 39항목 최대 오차 0.0001966mm, 도로 중심·양쪽 경계 등 37항목 최대 오차 0.000044mm였다. [GLB 직접 검사](../tools/av/glb.py)에서 위치·법선 길이·삼각형 방향·UV 면적·인덱스·이미지와 재질 연결을 확인했다. 차량 219노드 95,416삼각형, 도로 65노드 11,584삼각형이다.
- [삼각형 교차 검사](../tools/av/sweep.py)는 앞바퀴 −35°·−18°·0°·18°·35°, 제동 피치 0과 −0.028rad, 네 바퀴 총 40조건이다. 윙 −12°·0°·12°에서 연결 지지대를 제외한 차체와 간섭이 없고 전진 회전 부호와 좌우 조향이 맞았다. 정지·제동 자세의 표본이며 실제 주행의 모든 서스펜션 동작을 포괄하지 않는다.
- Blender 시작 파일·자동 실행을 끄고 각기 다른 작업 폴더와 사용자 설정에서 두 번 출력했다. 양쪽 GLB의 전체 바이트가 일치하고, 생성 코드로 차체와 두 텍스처를 다시 만들어도 같았다. 차량 SHA-256은 `c19d6ed0e7f36d855be1ee0f4b83048b1f7c168e5879f1e7e1400e68181f553a`, 경사로는 `f62e4ef6af2c20e2fead78fdce8de2a59640e8b8202a785e99e0dc9f1c617999`이다. 복사본의 X축 반전, 수직축 180° 회전, 앞왼쪽 조향축 1.2mm 이동, 단위 0.01, 외부 거칠기 파일 제거를 모두 거부했다. 정상 파일로 복구한 결과도 일치했다. Blender 파일 자체는 저장 경로와 시간에 따른 내부 정보가 달라질 수 있다.

## 화면 대조

Chrome WebGPU 1600×1000, 수직 30°, HUD 없는 제작 장면으로 같은 날 같은 차체 축과 카메라에서 열었다. [공개 스틸 설명](av-baseline.md#실제-화면에서-볼-두-축)과 [주소](../dev/av/references.json)의 [우마무스메 PC](https://store.steampowered.com/app/3224770/) U1·U0과 [FH6 PC](https://store.steampowered.com/app/2483190/) F6·F2·F5·F3을 순서대로 각 쌍 옆에 뒀다. 측면, 전면 전타, 후면 제동 전타, 보류 뒤 사선 순서다. [저장한 실제 후보](data/av/64a)는 0·1이 각각 표에서 왼쪽·오른쪽 방법이고 X·Y 위치는 별도 순서표에 있다.

| 비교 방법과 역순 원본 해시 | 정상 / 역순의 선택 | 반례와 근거 |
| --- | --- | --- |
| [설계](data/av/64a/design.json) · [차축](data/av/64a/design/profile-0.jpg) / [아치 추정](data/av/64a/design/profile-1.jpg) | XXYY / YYXX | 외피 곡률만 보면 아치가 자연스럽지만 네 곳 모두 접지 가이드에서 32.6488mm 벗어났다. |
| [구현](data/av/64a/implementation.json) · [단면](data/av/64a/implementation/profile-0.jpg) / [별도 패널](data/av/64a/implementation/front-1.jpg) | 둘 다 탈락 | 측면 앞바퀴 상단으로 난간이 보였다. 패널형은 전면 외측 범퍼에 틈이 남았다. 완성 기준에 포함하지 않았다. |
| [재제작](data/av/64a/correction.json) · [안쪽 라이너](data/av/64a/correction/profile-0.jpg) / [일체형 바닥](data/av/64a/correction/profile-1.jpg) | XYYY / YXXX | 일체형도 뒤의 난간을 막았으나 제동 중 −35°에서 왼쪽 앞 타이어가 펜더 가장자리와 교차했다. 라이너는 접지·경계, [제동등](data/av/64a/correction/brake-0.jpg)과 [경사 출구](data/av/64a/correction/crest-0.jpg)를 동시에 남겼다. |

기술 검토 축에서 두 바퀴와 펜더가 각각 분리되고 보류 시점의 윙 끝과 좌우 렌즈가 가려지지 않는다. U1의 측면 상반신 및 U0의 접전은 동작 부위의 일부가 가장자리와 다른 주자에 가려진다. 접점·윤곽을 동시에 읽는 데에는 우세, 주체에서 진행 방향으로 이어지는 시선 위계는 동등으로 판정했다. F6의 후면, F2의 차축과 뒤 실루엣, F5의 좌우 램프와 F3의 진행 방향처럼 중심 아래 주체에서 위쪽 경계선까지 유지되어 두 정보 축은 동등이다. 스틸로 움직임의 속도, 실차 고증, 배경의 묘사나 구매 의향을 판정하지 않았다. 64B에서 게임 주행과 손상 복구를 확인한다.

## 재현 명령

`python3 tools/av/proof.py`는 보관한 24장과 원본 파일, 두 출력·복구의 일치를 검사한다. `pnpm run assets:source --faults`는 원본 5개를 복사해 검증 후 `assets/normalized/av/pilot`에 GLB와 PNG를 내보낸다. 실행 파일은 `BLENDER`, PATH, macOS 기본 설치 위치 순으로 찾는다. 아래는 따로 보관할 후보와 검토판까지 재생하는 방법이다. 원본 브랜치의 코드 `9161bcd`에 맞춘다.

```sh
d=artifacts/av/64a
node --import tsx dev/av/author/measure.ts "$d"
python3 tools/av/datum.py "$d"
node --import tsx dev/av/author/shoot.ts "$d" design datum recover
for variant in loft panels shell tub
do
  dst="$d/$variant"
  blender -b --factory-startup --python-exit-code 1 -P tools/av/create.py -- "$variant" "$dst"
  blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/av/export.py -- "$dst" "$dst"
done
node --import tsx dev/av/author/shoot.ts "$d" implementation loft panels
node --import tsx dev/av/author/shoot.ts "$d" correction shell tub
```

`tools/av/sweep.py`에 `-- "$d/tub" "$d/tub.json"`을 전달해 반례를 재현한다. `shell`로 바꾸면 40개 표본을 저장한다. `uv run --python 3.13 --with numpy==2.5.5 python tools/av/finish.py "$d/new-maps"`로 원본 텍스처를 별도 폴더에 만든다.
