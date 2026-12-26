# 운전하자운전의 새 공개 주소

**[Chrome에서 게임 열기](https://saehwanpark.github.io/drive-lets-drive/)** · [자유 연습 바로 가기](https://saehwanpark.github.io/drive-lets-drive/?center=practice&subject=free&skip=1) · [소스와 이슈](https://github.com/SaehwanPark/drive-lets-drive)

이전 주소를 즐겨찾기에 저장했다면 새 링크로 바꾸세요. 같은 Chrome 프로필에서 열고 브라우저 저장 공간은 그대로 두세요. **백업**에서 진행과 트로피를 내려받을 수 있습니다. 개인 고스트와 대회 기록은 이 파일에 포함되지 않습니다. 개발자는 [원격 주소 바꾸기](drive-rename.md)에서 기존 작업 폴더를 유지하는 방법을 확인할 수 있습니다.

[1.84.1 통합 후보](drive-candidate.md#comparison)와 대조한 공개본은 **1.84.0**이다. 크레딧에서 버전을 확인할 수 있다. 두 빌드는 같은 저장 형식과 주행 코드를 사용한다.

## 전환 전 복구 시험

[전환 순서](drive.md#rename)에 따라 1.84.0의 게임 소스 `2742c6e`를 포함한 `c729ffc`를 배포 대상으로 삼았다. Node 22.24.0에서 만든 ZIP의 SHA-256은 `a42ae1bc549cde1b241091e6717313c8549dea5d37c4f275afa759c04be107a4`다. [두 하위 경로 검사](data/drive/61d/local.json.gz)에서 첫 응답과 88개 파일을 확인했다.

1. [정상 배포 파일](drive-rename.md#전환-전-공개-상태)을 다시 풀어 84개 파일을 대조했다. 로컬 HTTP 서버에서 한 번에 한 경로만 서비스하고 등록되지 않은 경로는 HTTP 404로 응답했다.
2. 격리한 Chrome 159의 WebGPU와 WebGL2에서 시드 71, 800×500, [공개 1.67.1 저장](data/drive/61a/saves.json.gz)으로 접속했다. 새 경로로 옮긴 뒤 10달러 원본과 사본을 대조하고 사본 잔액만 117달러로 바꿨다.
3. 새 경로에 404를 주고 이전 경로와 배포 파일을 복원했다. [두 결과](data/drive/61d/recovery.json) 모두 첫 메뉴가 200으로 다시 열렸다. 이전 버전은 10달러 원본을 읽었고 새 키의 117달러는 보존됐다. 117달러로 계속하려면 [이전 버전에 맞는 백업](drive-rename.md#storage)을 가져온다. 이 절차도 [두 버전의 실제 가져오기](data/drive/61b/rollback.json)로 확인했다.

## 2026년 12월 26일의 전환

- **저장소**는 [전환 전후의 객체](data/drive/61d/repository.json.gz)에서 ID `1503198710`, 기본 브랜치 `main`, 태그 `v1.0.0`과 릴리스 `489874295`, 이슈 119개와 PR 128개의 번호·ID·상태가 일치했다. 전환 시점의 문서에 있는 서로 다른 GitHub 주소 239개는 이슈·PR 목록, 커밋과 파일, 실행 이력과 릴리스의 자산 ID에 대조했다. 옛 저장소·#224·#247·릴리스·배포 커밋의 GitHub 웹 주소는 각각 한 번 이동해 200으로 열렸다.
- **원격**은 `git clone --depth=1 git@github.com:SaehwanPark/drive-lets-drive.git`의 새 기본 브랜치와 이전 작업본의 `origin/main`이 모두 `c729ffc`였다. 두 기존 작업 폴더에서 `git fetch origin` 후 기본 브랜치는 `git push --dry-run origin main`, PR 브랜치는 `git push --dry-run origin HEAD`를 확인했다. 저장소의 두 언어 소개와 홈페이지, 게임·기술 관련 주제 9개를 갱신했다. 보호 규칙, 환경 ID, 워크플로 ID와 권한은 유지했다.
- **배포**는 05:49:34~05:51:41 UTC에 [Deploy GitHub Pages](https://github.com/SaehwanPark/drive-lets-drive/actions/runs/51905203747)를 `main`에서 수동으로 한 번 실행했다. [배포 아티팩트](data/drive/61d/deployment.json.gz) `17895571495`는 SHA-256 `cbff2da59de0efb419651df9cf61d5f964d8bca83922812ae9e7352137b2ef46`, 9,626,161바이트다. GitHub가 TAR를 다시 압축한 파일이다. 내부 파일 88개가 1.84.0 ZIP 해제본과 일치했다. [검증](../.github/workflows/verify-pr.yml)과 [배포](../.github/workflows/deploy-pages.yml)는 모두 수동으로 유지한다.
- **Pages**의 [실제 응답](data/drive/61d/live.json.gz)을 루트와 `?seed=71`, `?center=practice&subject=free&skip=1`에서 비교했다. 이전 주소는 전환 전 200에서 이후 404로 바뀌었고 자동 이동은 없었다. 새 주소는 404에서 200으로 바뀌었다. Chrome에서 두 경로의 origin은 `https://saehwanpark.github.io`로 같았다. 새 주소 9개와 루트 포함 89개 응답의 바이트를 대조했다. 전환 후 이름 복구와 재배포는 실행하지 않았다.
- **첫 접속**에서 [새 Chrome 프로필](data/drive/61d/fresh.json.gz)은 1440×900, 양쪽 렌더러에서 트로피 0/90과 네 메뉴를 표시했다. 첫 화면까지 브라우저가 보고한 전송량은 각각 9건, 2,337,041바이트다. [기존 사용자](data/drive/61d/sessions.json.gz)는 1.82.0의 백업과 저장 표본, 시드 71, 한국어와 영어, 800×500·1440×900·1920×1080을 분산했다. 네 메뉴와 자유 연습 직접 링크, 10달러와 911 Heritage·트로피 3개, 개인 GP 고스트 31,094바이트와 AI 고스트, 설정·오류·크레딧을 확인했다. 각 조건의 22개 요청 경로에서 응답 본문 차이와 페이지 오류는 없었다.

### 공개 파일 재검사

1. `c729ffc`에서 Node 22와 pnpm 12.30.1로 `pnpm install --frozen-lockfile`, `pnpm run package:release`를 실행한다. ZIP의 SHA-256이 위 게임 ZIP 값과 같은지 확인한 뒤 별도 폴더에 푼다.
2. `DRIVE_BUILD_DIR`에 해제 폴더, `DRIVE_URL`에 `https://saehwanpark.github.io/drive-lets-drive/`를 지정한다. `pnpm run check:pages`는 루트와 해제본 전부를 대조하고 `artifacts/browser/published.json`을 쓴다.
3. `DRIVE_VIEWS_DIR`을 별도로 정하고 같은 환경에서 `node --import tsx dev/drive/deployment.ts`를 실행한다. 실제 공개 응답과 [1.84.0 검증 당시의 결과](data/drive/61d)를 구분한다. 확인을 위해 다시 배포할 필요는 없다.
