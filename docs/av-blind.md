# 63B · 차량과 음량을 가린 판정

[63A 원본](av-baseline.md) · [제작표](av-production.md) · [V와 S](av-direction.md#identity) · [차별 정답과 동의어](../dev/av/blind/key.json)

## 먼저 고정한 조건

1. 1.84.1의 같은 7개 입력·차량·틱 구간에서 3초씩의 추적 화면과 게임음을 따로 낸다. 주행의 음원은 사건 재현용이다. 단독 음색 판정에는 공통 직선, 같은 입력·시점의 18대만 사용한다. 키는 공개 문제 폴더 밖에 둔다. 후보 ID는 저장 ID로, 자유 응답은 정답표의 완전한 이름·별칭 또는 모름으로 판정한다. 공백과 대소문자만 무시한다. 세대가 다른 911 세 대는 각각 별개다.
2. 설계 한쪽에서는 회색 전경과 실루엣의 상대 위치를 동시에 보여 참조 거리의 원인을 찾는다. 윤곽 정보가 작아지면 탈락한다. 다른 쪽은 별도 시점의 단독 화면에서 자유 응답부터 고정한다. 선택지나 다른 채널의 정답이 먼저 보이면 탈락한다. 구현은 재질을 차단한 원본 재렌더와, 래스터에서 차체를 잘라 가리는 방법을 별도로 출력한다. 수정은 누출과 오염을 실제로 주입해서 판정한다.
3. 같은 표본에서 익명·역순으로 주체 경계와 시선 순서 두 축을 대조한다. 우마무스메 PC 접전과 FH6 후방 추적의 중앙 주체와 주변 가림을 본다. 남쪽 추월, 내리막 변속과 번호판이 있는 연습을 우선한다. 오르막은 보류한다. 정지 공개 화면의 시각으로 변속 응답 시간을 추정하지 않는다.
4. 파일명, 자막, 번호판 픽셀, 중복, 음량만 높인 후보와 바꿔 단 음원을 반례로 쓴다. 원본 대조는 운반 중 바뀐 내용을 검출하는 데만 쓴다. 식별기는 매체만 받고 별도의 실차 표준에서 후보를 고른다. 독립 자유 인식기가 없으면 자유 응답은 미측정이다. 혼동표의 행은 실제 차, 열은 추정 차와 모름이다. 이번 통과 범위는 도구이며 차량별 10개 판정은 [해당 제작 단계](av-slices.md#phase-66)에서 수행한다.

## 통합 전 재검토 조건

어두운 후면과 가려지는 상대차를 동시에 읽어야 한다. 원근을 남긴 전체 화폭과 후면·브레이크 주변을 중심으로 잘라낸 확대 영상을 따로 만든다. 상대차의 위치를 잃거나 원래의 사건이 사라지면 제외한다. 남쪽 525틱, 내리막 781틱, 연습 387틱, 보류 오르막 2294틱에 대응하는 프레임을 사용한다. 오르막은 지형 조망 사진 외에 FH6 숲 추적 화면으로도 확인한다. 음향은 변속과 추월 주변의 같은 50ms 구간을 비교한다.

## 표본과 절차

Chrome 159.0.8154.113, WebGPU, macOS arm64. 소스 `a6af6ff`에서 `6525591`까지 제품의 `src`는 같다. 원본 ZIP·입력·렌더러·사건은 [63A](av-baseline.md#1841-고정-주행)와 같다. 무채색 정지 화면은 6m 폭의 직교 투영을 1200×600으로 렌더했다. 정면·후면은 사선으로, 측면은 휠 중심 높이 근처에서 수평으로 본다. 회색 도장과 무문자 재질로 바꾼 뒤 알파에서 검은 실루엣도 따로 얻는다.

- [뒤 3/4](data/av/63b/examples/a61fe76b86c12403adc2f460a4535ef6.png) · [정측면](data/av/63b/examples/e1700845b30b9541e00a46c7210fc9ea.png) · [실루엣](data/av/63b/examples/77d8a52d21fa99abe449f2e38db4c602.png)
- [연습의 실제 무음 주행](data/av/63b/examples/bcb51323f17e7529e5aceea226b41f94.mp4) · [같은 사건의 게임음](data/av/63b/examples/22370d465bbb8ec240c59d5544fce081.wav) · 직선의 [한 음원](data/av/63b/examples/756d011f574ce920ec3f9d464db513c5.wav)과 [다른 음원](data/av/63b/examples/f5492e9db92dac3e4c4cf6ff883546f2.wav)
- [실행 기록](data/av/63b/proof.json.gz)에 18대 직선의 원본 해시와 입력·계측 해시, 장면별 180프레임 묶음·입력·틱과 50ms RMS·피크가 있다. 18대×4장, 18대 단독 음원, 7개 영상과 7개 사건 음원으로 104개다. 동영상은 각 3초 60fps, 정지 화면은 독립 이미지다. 각 장면은 63A의 끝 3초라서 387틱 변속과 525틱 추월, 781·2294틱 판정을 포함한다. 전체 22,680틱·카메라 1,680개·사건이 일치했다. 7개 음원의 2,688,000개 PCM 값 중 113개만 1단위 달랐다. 문제에는 63A 원음을 썼다.
- 전용 직선의 3초 입력은 같은 시드 731, Sport, 0→45→100→0→100%다. 연습의 변속은 121틱부터 2.217초 지점, 남쪽 추월은 421틱부터 0.867초 지점이다. 사건별 시간 기준을 유지하고 한 파일 전체에 일정한 게인 하나만 적용했다. 48kHz 스테레오 원음은 25개에서 −27.54~−16.69 LUFS였다. 보정 뒤 독립 [FFmpeg EBU R128](data/av/63b/ebur128.json)으로 모두 −23.0 LUFS, 최대 4배 보간 피크 0.542 미만이다. 음악·UI음은 단독 입력에 연결되지 않는다.
- 출력 순서와 128비트 파일 토큰은 매번 따로 섞는다. 실제 판정 프로세스에는 무기명 픽셀과 순서를 섞은 치수 배열만 표준 입력으로 전달한다. 원본 등록부와 [응답](data/av/63b/locked.json.gz)은 서로 다른 [영수증](data/av/63b/receipts.json)으로 고정한다. 파일명, 부가 자막, 이미지 태그, 번호판에 글자 삽입, 사진 및 같은 모델 중복, 두 엔진 바꿔치기, 1.45배 증폭, 무음, 조기 채점·답안 덮어쓰기·응답 변경·정답 변경 등 [13건](data/av/63b/faults.json)을 별도 복사본에서 모두 거부했다. 증폭 전후 파형은 반올림 오차 범위에서 같은 원본으로 판정하고 서로 다른 두 엔진은 통과시켰다. 원본 복구 후 혼동표도 같다.
- 등록부의 출처는 통제된 렌더와 캡처다. 번호판은 해당 캔버스에 쓰는 동작을 가로채며 이후의 변조는 파일 대조로 막는다. 임의의 외부 영상에서 글자를 읽거나 제작자 권한을 가진 공격자를 막는 기능까지 보장하지 않는다. 번호판 재질·텍스처 생성법이 바뀌면 이 경계를 다시 검사해야 한다.

## 익명·역순 화면 대조

[공개 PC 스틸과 좌표](av-baseline.md#실제-화면에서-볼-두-축), [주소 원문](../dev/av/references.json). [우마무스메](https://store.steampowered.com/app/3224770/)의 접전 U0과 측면 U1, [FH6](https://store.steampowered.com/app/2483190/)의 시가지 F2, 숲 F3, 심야 F5, 후면 F6을 Chrome에서 각 후보와 함께 열었다. 600×338 계열의 캡션 없는 공개 스틸로 중앙 주체와 상대의 분리, 주체에서 다음 단서로 넘어가는 시선 순서만 비교했다. 오르막의 초기 지형 F9는 배경 단서만 대조하고 주체 판정에 F3를 썼다. 외부 스틸에서 사건 시간을 추정하지 않았다.

| 단계와 후보별 원본 해시 | 남쪽·내리막·연습·보류 오르막의 채택 위치 / 역순 | 채택 이유와 반례 |
| --- | --- | --- |
| [설계](data/av/63b/design.json) | YYXX / XXYY | 개별 제시. 흑백 윤곽을 아래에 붙이면 유리와 윙의 대응은 쉽지만 검정 덩어리가 첫 시선을 끌고 다른 문제의 단서를 미리 보인다. 단독 표본은 한 번에 한 주체를 읽는다. |
| [구현](data/av/63b/implementation.json) | XXXY / YYYX | 원본 텍스처 단계에서 문자 차단. 고정 사각형 x677–763, y564–746은 번호판이 없는 프로토타입에서도 디퓨저와 차선을 가린다. 오르막 상단 안내도 남았다. |
| [통합](data/av/63b/integration.json) | YYYY / XXXX | 1440×786 전체 화폭. x430–1010 확대로 연습의 후면은 더 크지만 525틱 왼쪽 상대가 잘리고 오르막 출구의 건물과 다음 곡선 관계를 잃었다. |

설계에서는 단일 차체의 앞뒤 끝과 바퀴를 모두 분리해 읽을 수 있어 접전 U0의 겹친 후속 주자보다 윤곽 구분이 우세했다. 구현·통합에서는 남쪽 525틱의 두 차 사이 간격과 두 후면의 바깥 경계가 모두 이어진다. U0의 두 주자는 앞뒤로 겹친다. 이 범위에서 주체 분리는 우세, 주체 다음에 상대·진행 방향으로 시선을 보내는 순서는 동등으로 판정했다. F2·F5·F6의 차체와 갓길, F3의 숲 사이 출구처럼 주체에 글자나 마스크가 겹치지 않고 진행로가 끊어지지 않아 해당 두 축은 동등이다. 심야 무채색에서는 햇빛 반사·색 차이와 차체의 세부 순정 고증을 판정하지 않았다. 자동 제작 도구에 관한 AI 검토다.

## 독립 진단 결과와 참조

[치수 입력](../dev/av/blind/standards.json)은 게임 메시나 태그를 읽지 않는다. 전장·전고 mm만 사용했다. [Civic](https://www.honda.co.jp/factbook/auto/CIVIC/19920700/cv20-044.html), [Accord](https://www.goo-net.com/catalog/HONDA/ACCORD/10016622/), [Silvia](https://www.goo-net.com/catalog/NISSAN/SILVIA/1502035/), [Supra](https://www.toyota.co.jp/jpn/company/history/75years/vehicle_lineage/car/id60006850/index.html), [Golf R](https://www.goo-net.com/catalog/VOLKSWAGEN/GOLF_R/10087109/), [WRX STI](https://ucar.subaru.jp/php/catalog/grade.php?baitai=iphone&cat_id=10092472), [Targa 4S](https://porschecarshistory.com/wp-content/old/brochures2/82/2014%20991-targa.pdf#page=51), [964 RS](https://www.ultimatecarpage.com/spec/7014/Porsche-911-Carrera-RS.html), [일본차 5대](haruna-cars.md), [Legends 5대](legends-reference.md)의 공개 제원을 사용했다.

[측면과 실루엣 혼동표](data/av/63b/matrix.csv)에서 각각 7/18 정답, 9/18 오답, 2/18 모름이었다. 둘 다 외곽만 쓰므로 독립 36회로 합치지 않는다. 1px에 5mm, 거리의 전장·전고 단위는 100·50mm다. 거리가 4를 넘거나 2위와 차이가 0.1 미만이면 모름이다. 역순에서 일치했다. 일반 쿠페는 R32, R32는 Accord, NSX는 Supra로 추정됐다. 이 결과에는 도장·창·차축·등화나 순정 음색 검색이 들어 있지 않다. [전체 표](data/av/63b/confusion.json.gz)의 그 외 채널은 일괄 기권으로 남겼고 [자유 응답](data/av/63b/free.json)은 미측정이다. 66 이후의 차별 V·S는 새 표본과 별도 순정 기준으로 다시 판정한다.

## 재현

보관한 결과의 검산은 `python3 dev/av/blind/audit.py`다. 전체를 다시 만들 때는 [63A의 ZIP 준비](av-baseline.md#재검사와-복구) 후 아래 순서를 쓴다. 원본 소스는 `6525591`이다. 새 회차는 새 폴더를 사용한다. 무작위 순서·토큰과 장비별 인코더 출력은 달라질 수 있다.

```sh
export DRIVE_CANDIDATE=artifacts/av/base
DRIVE_VIEWS_DIR=artifacts/av/63b/texture node --import tsx dev/av/capture.ts --anonymous
node --import tsx dev/av/blind/take.ts
av_blind_python() {
  uv run --isolated --no-project --python 3.13 --with-requirements dev/av/blind/requirements.txt python -B "$@"
}
av_blind_python dev/av/blind/proposals.py
run_dir=$(mktemp -d)
av_blind_python dev/av/blind/session.py "$run_dir"
av_blind_python dev/av/blind/faults.py "$run_dir"
python3 dev/av/blind/audit.py "$run_dir"
```
