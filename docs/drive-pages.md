# 운전하자운전의 새 공개 주소

**[Chrome에서 게임 열기](https://saehwanpark.github.io/drive-lets-drive/)** · [자유 연습 바로 가기](https://saehwanpark.github.io/drive-lets-drive/?center=practice&subject=free&skip=1) · [소스와 이슈](https://github.com/SaehwanPark/drive-lets-drive)

이전 주소를 즐겨찾기에 저장했다면 새 링크로 바꾸세요. 같은 Chrome 프로필에서 열고 브라우저 저장 공간은 그대로 두세요. **백업**에서 진행과 트로피를 내려받을 수 있습니다. 개인 고스트와 대회 기록은 이 파일에 포함되지 않습니다. 개발자는 [원격 주소 바꾸기](drive-rename.md)에서 기존 작업 폴더를 유지하는 방법을 확인할 수 있습니다.

## 전환 전 복구 시험

[전환 순서](drive.md#rename)에 따라 1.84.0의 게임 소스 `2742c6e`를 포함한 `c729ffc`를 배포 대상으로 삼았다. Node 22.24.0에서 만든 ZIP의 SHA-256은 `a42ae1bc549cde1b241091e6717313c8549dea5d37c4f275afa759c04be107a4`다. [두 하위 경로 검사](data/drive/61d/local.json.gz)에서 첫 응답과 88개 파일을 확인했다.

1. [정상 배포 파일](drive-rename.md#전환-전-공개-상태)을 다시 풀어 84개 파일을 대조했다. 로컬 HTTP 서버에서 한 번에 한 경로만 서비스하고 등록되지 않은 경로는 HTTP 404로 응답했다.
2. 격리한 Chrome 159의 WebGPU와 WebGL2에서 시드 71, 800×500, [공개 1.67.1 저장](data/drive/61a/saves.json.gz)으로 접속했다. 새 경로로 옮긴 뒤 10달러 원본과 사본을 대조하고 사본 잔액만 117달러로 바꿨다.
3. 새 경로에 404를 주고 이전 경로와 배포 파일을 복원했다. [두 결과](data/drive/61d/recovery.json) 모두 첫 메뉴가 200으로 다시 열렸다. 이전 버전은 10달러 원본을 읽었고 새 키의 117달러는 보존됐다. 117달러로 계속하려면 [이전 버전에 맞는 백업](drive-rename.md#61b--1830의-저장-및-패키지-전환)을 가져온다. 이 절차도 [두 버전의 실제 가져오기](data/drive/61b/rollback.json)로 확인했다.
